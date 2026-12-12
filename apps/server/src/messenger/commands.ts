import {
  type ChatImageAttachment,
  isProviderSendTurnSupportedImageMimeType,
  MessageId,
  type MessengerAction,
  type MessengerBot,
  type MessengerCommand,
  MessengerError,
  type MessengerJob,
  type MessengerMember,
  type MessengerProfile,
  type MessengerRoom,
  type ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as Threads from "../orchestration-v2/ThreadManagementService.ts";
import { persistChatAttachments } from "../persistChatAttachments.ts";
import { ProjectStoreV2 } from "../orchestration-v2/ProjectStore.ts";
import { addresses, isReserved, normalizeName } from "@t3tools/shared/messengerMentions";
import { recipients } from "./routing.ts";
import type { Draft, Store } from "./store.ts";

const error = (reason: MessengerError["reason"]) => new MessengerError({ reason });
export const newMember = Effect.fn("Messenger.newMember")(function* (botId: string) {
  return { botId, threadId: ThreadId.make(yield* randomUuidV4), started: false };
});

export const newJob = Effect.fn("Messenger.newJob")(function* (
  room: MessengerRoom,
  originId: MessageId,
  member: MessengerMember,
  mode: MessengerJob["mode"],
  extra?: Pick<MessengerJob, "parentId" | "task" | "candidates" | "after">,
) {
  const job: MessengerJob = {
    id: MessageId.make(yield* randomUuidV4),
    roomId: room.id,
    botId: member.botId,
    threadId: member.threadId,
    mode,
    originId,
    status: "queued",
    createdAt: yield* Clock.currentTimeMillis,
    ...extra,
  };
  return job;
});

const saveRoom = Effect.fn("Messenger.saveRoom")(function* (
  draft: Draft,
  name: string,
  ids: ReadonlyArray<string>,
  leadId: string,
  previous?: MessengerRoom,
) {
  const projectId = draft.bots.find((bot) => bot.id === leadId)?.projectId;
  if (
    !projectId ||
    !ids.includes(leadId) ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !draft.bots.some((bot) => bot.id === id && bot.projectId === projectId)) ||
    (previous && (previous.kind !== "group" || previous.projectId !== projectId))
  ) {
    return yield* error("member");
  }
  if (previous && draft.jobs.some((job) => job.roomId === previous.id)) return yield* error("busy");
  if (!previous && draft.rooms.length >= 256) return yield* error("limit");
  const members = yield* Effect.forEach(ids, (id) => {
    const existing = previous?.members.find((m) => m.botId === id);
    return existing ? Effect.succeed(existing) : newMember(id);
  });
  const room: MessengerRoom = {
    id: previous?.id ?? (yield* randomUuidV4),
    projectId,
    members,
    leadId,
    name,
    kind: ids.length === 1 ? "direct" : "group",
    version: (previous?.version ?? 0) + 1,
    archived: false,
    lastSequence: previous?.lastSequence ?? 0,
    lastAuthorId: previous?.lastAuthorId ?? null,
    updatedAt: previous?.updatedAt ?? (yield* Clock.currentTimeMillis),
    preview: previous?.preview ?? "",
  };
  draft.putRoom(room);
  return { roomId: room.id };
});

const checkProfile = Effect.fn("Messenger.checkProfile")(function* (
  host: CommandHost,
  draft: Draft,
  projectId: ProjectId,
  profile: MessengerProfile,
  botId?: string,
) {
  const name = normalizeName(profile.name);
  if (
    isReserved(name) ||
    draft.bots.some(
      (bot) => bot.id !== botId && bot.projectId === projectId && normalizeName(bot.name) === name,
    )
  )
    return yield* error("name");
  yield* host.validate(projectId, profile);
});

export const makeCommandHost = Effect.gen(function* () {
  const projects = yield* ProjectStoreV2;
  const threads = yield* Threads.ThreadManagementService;
  const environment =
    yield* Effect.context<Effect.Services<ReturnType<typeof persistChatAttachments>>>();
  const validate = Effect.fn("Messenger.validate")(function* (
    projectId: ProjectId,
    profile: MessengerProfile,
  ) {
    const project = yield* projects
      .get(projectId)
      .pipe(Effect.mapError(() => error("unavailable")));
    if (Option.isNone(project) || project.value.archivedAt) return yield* error("notFound");
    const enabled = yield* threads.isProviderInstanceEnabledForProject({
      projectId,
      instanceId: profile.modelSelection.instanceId,
    });
    if (!enabled) return yield* error("unavailable");
  });

  const saveImages = (input: Parameters<typeof persistChatAttachments>[0]) =>
    persistChatAttachments(input).pipe(
      Effect.provide(environment),
      Effect.mapError(() => error("image")),
    );
  return { validate, saveImages };
});
type CommandHost = Effect.Success<typeof makeCommandHost>;

const send = Effect.fn("Messenger.send")(function* (
  host: CommandHost,
  store: Store,
  draft: Draft,
  room: MessengerRoom,
  action: Extract<MessengerAction, { type: "send" }>,
) {
  if (room.archived || action.version !== room.version) return yield* error("stale");
  const text = action.text.trim();
  if (!text && !action.images.length) return yield* error("invalid");
  const reply = action.replyTo ? yield* store.get(room.id, action.replyTo) : undefined;
  if (action.replyTo && !reply) return yield* error("notFound");
  const route = recipients(room, draft.bots, text, reply);
  if (!route) return yield* error("mention");
  if (action.ordered && (route.ids.length < 2 || addresses(text).some(isReserved)))
    return yield* error("mention");
  // An explicit, per-message invitation never changes DM membership. The helper gets
  // a fresh thread with this one message, no quote, no previous exchanges and no other DM.
  const invited = action.consultants ?? [];
  if (action.coordinate && !invited.length) return yield* error("member");
  if (
    invited.length &&
    (room.kind !== "direct" ||
      reply ||
      new Set(invited.map((peer) => peer.botId)).size !== invited.length)
  )
    return yield* error("member");
  for (const peer of invited) {
    const bot = draft.bots.find((b) => b.id === peer.botId);
    if (!bot || bot.projectId !== room.projectId || bot.id === room.leadId)
      return yield* error("member");
    if (bot.version !== peer.version) return yield* error("stale");
  }
  if (draft.jobs.length + (invited.length || route.ids.length) > 100) return yield* error("limit");
  const id = MessageId.make(yield* randomUuidV4);
  if (action.coordinate) {
    // Plan on a fresh lane so a handoff cannot quote the contact's private transcript.
    draft.jobs.push(
      yield* newJob(room, id, yield* newMember(room.leadId), "lead", {
        candidates: invited.map((peer) => peer.botId),
      }),
    );
  } else if (invited.length) {
    for (const peer of invited) {
      draft.jobs.push(yield* newJob(room, id, yield* newMember(peer.botId), "consult"));
    }
  } else {
    for (const [index, botId] of route.ids.entries()) {
      const member = room.members.find((m) => m.botId === botId);
      if (!member) return yield* error("member");
      draft.jobs.push(
        yield* newJob(
          room,
          id,
          member,
          route.collaborate ? "lead" : "direct",
          action.ordered && index > 0 ? { after: route.ids.slice(0, index) } : undefined,
        ),
      );
    }
  }
  if (action.images.some((image) => !isProviderSendTurnSupportedImageMimeType(image.mimeType))) {
    return yield* error("image");
  }
  const images: ReadonlyArray<ChatImageAttachment> =
    action.images.length === 0
      ? []
      : yield* host.saveImages({
          threadId: room.members.find((m) => m.botId === route.ids[0])!.threadId,
          messageId: id,
          attachments: action.images,
        });
  draft.append({
    id,
    roomId: room.id,
    kind: "user",
    originId: id,
    text,
    images,
    assignments: [],
    ...(action.ordered ? { ordered: true } : {}),
    createdAt: yield* Clock.currentTimeMillis,
    authorId: null,
    authorName: "",
    recipients: action.coordinate
      ? route.ids
      : [...route.ids, ...invited.map((peer) => peer.botId)],
    replyTo: reply?.id ?? null,
    ...(reply
      ? {
          topicId: reply.topicId ?? reply.originId,
          quote: { name: reply.authorName, text: reply.text.slice(0, 220) },
        }
      : {}),
  });
});

const stop = Effect.fn("Messenger.stop")(function* (
  draft: Draft,
  room: MessengerRoom,
  originId: MessageId,
) {
  const affected = draft.jobs.filter((job) => job.roomId === room.id && job.originId === originId);
  if (affected.length === 0) return yield* error("stale");
  for (const job of affected) {
    if (job.status !== "queued") {
      draft.putJob({ ...job, status: "stopping" });
      continue;
    }
    draft.jobs = draft.jobs.filter((j) => j.id !== job.id);
    draft.append({
      id: job.id,
      roomId: room.id,
      originId,
      authorId: job.botId,
      authorName: draft.bots.find((b) => b.id === job.botId)!.name,
      createdAt: yield* Clock.currentTimeMillis,
      kind: "failure",
      failure: "stopped",
      text: "",
      recipients: [],
      images: [],
      assignments: [],
      replyTo: originId,
    });
  }
});

export const applyCommand = Effect.fn("Messenger.applyCommand")(function* (
  store: Store,
  command: MessengerCommand,
  host: CommandHost,
) {
  const action = command.action;
  const accept = store.accept(
    command.commandId,
    Effect.fnUntraced(function* (draft) {
      switch (action.type) {
        case "add": {
          if (draft.bots.length + action.profiles.length > 96) return yield* error("limit");
          if (action.groupName && action.profiles.length < 2) return yield* error("member");
          const ids: string[] = [];
          let first: string | undefined;
          for (const profile of action.profiles) {
            yield* checkProfile(host, draft, action.projectId, profile);
            const bot: MessengerBot = {
              ...profile,
              id: yield* randomUuidV4,
              projectId: action.projectId,
              version: 1,
            };
            draft.bots.push(bot);
            ids.push(bot.id);
            const direct = yield* saveRoom(draft, bot.name, [bot.id], bot.id);
            first ??= direct.roomId;
          }
          const receipt = action.groupName
            ? yield* saveRoom(draft, action.groupName, ids, ids[0]!)
            : { roomId: first! };
          if (action.opening) {
            const room = draft.rooms.find((r) => r.id === receipt.roomId)!;
            yield* send(host, store, draft, room, {
              type: "send",
              roomId: room.id,
              version: room.version,
              ...action.opening,
            });
          }
          return receipt;
        }
        case "edit": {
          const bot = draft.bots.find((b) => b.id === action.botId);
          if (!bot) return yield* error("notFound");
          if (action.version !== bot.version) return yield* error("stale");
          if (
            draft.jobs.some(
              (j) =>
                j.botId === bot.id ||
                j.candidates?.includes(bot.id) ||
                draft.rooms.find((r) => r.id === j.roomId)?.members.some((m) => m.botId === bot.id),
            )
          ) {
            return yield* error("busy");
          }
          yield* checkProfile(host, draft, bot.projectId, action.profile, bot.id);
          draft.bots = draft.bots.map((b) =>
            b.id === bot.id ? { ...b, ...action.profile, version: b.version + 1 } : b,
          );
          draft.rooms = draft.rooms.map((room) =>
            room.members.some((m) => m.botId === bot.id)
              ? {
                  ...room,
                  version: room.version + 1,
                  name: room.kind === "direct" ? action.profile.name : room.name,
                }
              : room,
          );
          return {
            roomId: draft.rooms.find((r) => r.kind === "direct" && r.leadId === bot.id)!.id,
          };
        }
        case "group":
          return yield* saveRoom(draft, action.name, action.members, action.leadId);
        default: {
          const room = draft.rooms.find((r) => r.id === action.roomId);
          if (!room) return yield* error("notFound");
          switch (action.type) {
            case "members":
              if (action.version !== room.version) return yield* error("stale");
              return yield* saveRoom(draft, action.name, action.members, action.leadId, room);
            case "archive":
              if (draft.jobs.some((j) => j.roomId === room.id)) return yield* error("busy");
              draft.putRoom({ ...room, archived: action.archived, version: room.version + 1 });
              break;
            case "send":
              yield* send(host, store, draft, room, action);
              break;
            case "stop":
              yield* stop(draft, room, action.originId);
              break;
          }
          return { roomId: room.id };
        }
      }
    }),
  );
  return yield* action.type === "stop" ? store.withAdmission(action.originId, accept) : accept;
});
