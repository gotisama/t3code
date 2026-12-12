import {
  type ChatImageAttachment,
  CommandId,
  MESSENGER_THREAD_TAG,
  MessageId,
  type MessengerBot,
  MessengerError,
  type MessengerFailure,
  type MessengerJob,
  type MessengerRoom,
  type RunId,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { ProjectStoreV2 } from "../orchestration-v2/ProjectStore.ts";

import * as Launch from "../orchestration-v2/ThreadLaunchService.ts";
import * as Threads from "../orchestration-v2/ThreadManagementService.ts";
import { newJob, newMember } from "./commands.ts";
import { makePrompt, parseAnswer, predecessorReplies } from "./routing.ts";
import type { Store } from "./store.ts";

type Context = {
  room: MessengerRoom;
  bot: MessengerBot;
  job: MessengerJob;
  members: ReadonlyArray<MessengerBot>;
};

type Answer = {
  text: string;
  images: ReadonlyArray<ChatImageAttachment>;
  failure?: MessengerFailure;
};
const failed = (failure: MessengerFailure): Answer => ({ text: "", images: [], failure });

const dispatch = Effect.fn("Messenger.dispatch")(function* (store: Store, context: Context) {
  const launches = yield* Launch.ThreadLaunchService;
  const threads = yield* Threads.ThreadManagementService;
  const { job, room, bot } = context;
  const member = room.members.find((m) => m.botId === bot.id);
  const privateGuest =
    room.kind === "direct" &&
    ((job.mode === "consult" && !member) ||
      (job.mode === "lead" && job.candidates?.length && member?.threadId !== job.threadId));
  const threadId = job.threadId;
  if (!privateGuest && member?.threadId !== threadId)
    return yield* new MessengerError({ reason: "member" });
  const commandId = CommandId.make(`messenger:${job.id}`);
  const results =
    job.mode === "summary" || job.after?.length ? yield* store.results(room.id, job.originId) : [];
  const inputs = predecessorReplies(job, results);
  if (!inputs) return null;
  const shell = yield* threads.getThreadShell(threadId);
  if (shell) {
    if (
      shell.projectId !== room.projectId ||
      !shell.tags?.includes(MESSENGER_THREAD_TAG) ||
      shell.deletedAt ||
      shell.archivedAt ||
      shell.runtimeMode !== "approval-required"
    ) {
      return yield* new MessengerError({ reason: "unavailable" });
    }
    // A server can stop after T3 accepted a message but before our run id was committed.
    const { messages } = yield* threads.getThreadRecords(threadId, ["messages"], {
      messageIds: [job.id],
    });
    const existing = messages.find((m) => m.id === job.id);
    if (existing?.runId) return existing.runId;
  } else if (!privateGuest && member?.started) {
    return yield* new MessengerError({ reason: "notFound" });
  }
  if (job.status === "stopping") return undefined;
  const origin = yield* store.get(room.id, job.originId);
  if (!origin) return yield* new MessengerError({ reason: "notFound" });
  const recent =
    room.kind !== "group"
      ? []
      : origin.topicId
        ? (yield* store.topic(room.id, origin.topicId, origin.sequence, 10)).reverse()
        : (yield* store.recent(room.id, origin.sequence, 10)).reverse();
  const reply =
    !privateGuest && origin.replyTo ? yield* store.get(room.id, origin.replyTo) : undefined;
  const projects = yield* ProjectStoreV2;
  const project = yield* projects.get(room.projectId);
  if (Option.isNone(project) || project.value.archivedAt || room.projectId !== bot.projectId)
    return yield* new MessengerError({ reason: "unavailable" });
  const { jobs } = yield* store.current;
  const text = makePrompt({
    ...context,
    origin,
    recent,
    results: job.after?.length ? inputs : results,
    reply,
    jobs,
  });
  const current = jobs.find((j) => j.id === job.id);
  if (!current || current.status === "stopping") return undefined;
  const message = { messageId: job.id, text, attachments: origin.images };
  const base = {
    commandId,
    threadId,
    projectId: room.projectId,
    modelSelection: bot.modelSelection,
    createdBy:
      job.mode === "consult" || job.mode === "summary" ? ("agent" as const) : ("user" as const),
    creationSource: "server" as const,
  };
  if (shell) {
    const sent = yield* threads.sendToThread({ ...base, ...message, mode: "queue" });
    return sent.run.id;
  }
  const result = yield* launches.launch({
    ...base,
    title: (room.kind === "direct" ? bot.name : `${room.name} · ${bot.name}`).slice(0, 100),
    titleRenamed: true,
    initialTag: MESSENGER_THREAD_TAG,
    workspaceStrategy: { type: "root" },
    runtimeMode: "approval-required",
    interactionMode: "default",
    initialMessage: message,
  });
  const run = result.projection.runs.find((r) => r.userMessageId === job.id);
  if (!run) return yield* new MessengerError({ reason: "unavailable" });
  return run.id;
});

// A question that survived a provider restart is answered by a new T3 message. It is
// not a restartContinuationOfRunId. Only follow the answer to this run's exact request.
const unanswered = Effect.fn("Messenger.unanswered")(function* (job: MessengerJob, runId: RunId) {
  const threads = yield* Threads.ThreadManagementService;
  const { turnItems } = yield* threads.getThreadRecords(job.threadId, ["turnItems"], {
    turnItemRunId: runId,
    turnItemTypes: ["user_input_request"],
  });
  const ids = turnItems.flatMap((item) =>
    item.type === "user_input_request" && item.runId === runId ? [item.requestId] : [],
  );
  if (!ids.length) return {};
  const { runtimeRequests, messages } = yield* threads.getThreadRecords(
    job.threadId,
    ["runtimeRequests", "messages"],
    {
      runtimeRequestStatuses: ["pending"],
      messageIds: ids.map((id) => MessageId.make(`async-answer:${id}`)),
    },
  );
  const question = runtimeRequests.find(
    (request) =>
      ids.includes(request.id) &&
      request.kind === "user_input" &&
      request.responseCapability.type === "message" &&
      request.status === "pending",
  );
  const next = messages.findLast(
    (message) =>
      message.runId &&
      message.runId !== runId &&
      ids.some((id) => message.id === `async-answer:${id}`),
  );
  return { question, next: next?.runId ?? undefined };
});

const wait = Effect.fn("Messenger.wait")(function* (
  store: Store,
  { job, room }: Context,
  runId: RunId,
) {
  const threads = yield* Threads.ThreadManagementService;
  const input = {
    projectId: room.projectId,
    threadId: job.threadId,
    runId,
    timeoutMs: 120_000,
    untilDelegatedWorkSettled: true,
  };
  // T3 subscribes to the run's events (including restart continuations). A wait timeout
  // only renews that subscription; it must never trigger a second send.
  let result = yield* threads.waitForThread(input);
  while (result.timedOut) result = yield* threads.waitForThread(input);
  let run = result.resultRun ?? result.run;
  const visited = new Set<RunId>();
  while (run && !visited.has(run.id)) {
    const afterSequence = yield* threads.getThreadEventSequence(job.threadId);
    const { question, next } = yield* unanswered(job, run.id);
    if (question) {
      const active = (yield* store.current).jobs.find((j) => j.id === job.id);
      if (active?.status === "stopping") {
        yield* dismiss(job, run.id);
        return failed("stopped");
      }
      yield* threads.streamStoredEventsFrom({ threadId: job.threadId, afterSequence }).pipe(
        Stream.filter(
          ({ event }) =>
            event.type === "thread.deleted" ||
            (event.type === "runtime-request.updated" && event.payload.id === question.id),
        ),
        Stream.runHead,
      );
      continue;
    }
    if (!next || visited.has(next)) break;
    visited.add(run.id);
    yield* store.change((draft) =>
      Effect.sync(() => {
        const active = draft.jobs.find((j) => j.id === job.id);
        if (active) draft.putJob({ ...active, runId: next });
      }),
    );
    const resumed = { ...input, runId: next };
    result = yield* threads.waitForThread(resumed);
    while (result.timedOut) result = yield* threads.waitForThread(resumed);
    run = result.resultRun ?? result.run;
  }
  if (!run || run.status !== "completed")
    return failed(run?.status === "failed" ? "failed" : "interrupted");
  const { turnItems, messages } = yield* threads.getThreadRecords(
    job.threadId,
    ["turnItems", "messages"],
    {
      turnItemRunId: run.id,
      messageRunIds: [run.id],
    },
  );
  const items = turnItems.filter(
    (item) =>
      item.type === "assistant_message" &&
      !item.streaming &&
      item.phase !== "commentary" &&
      item.phase !== "partial_answer" &&
      item.delivery !== "async" &&
      item.runId === run.id,
  );
  const last = items.at(-1);
  if (!last || last.type !== "assistant_message") return failed("noAnswer");
  const body = messages.find(
    (m) => m.id === last.messageId && m.role === "assistant" && !m.streaming,
  );
  const text = (last.text || body?.text || "").trim();
  const images = (last.attachments ?? body?.attachments ?? []).filter(
    (a): a is ChatImageAttachment => a.type === "image",
  );
  if (!text && images.length === 0) return failed("noAnswer");
  return { text, images } satisfies Answer;
});

const admit = Effect.fn("Messenger.admit")(function* (store: Store, context: Context) {
  const { job } = context;
  const current = (yield* store.current).jobs.find((j) => j.id === job.id);
  if (!current || current.runId) return current?.runId;
  const runId = yield* dispatch(store, { ...context, job: current });
  if (runId) {
    yield* store.change((draft) =>
      Effect.sync(() => {
        const active = draft.jobs.find((j) => j.id === job.id);
        if (!active) return;
        const room = draft.rooms.find((r) => r.id === job.roomId)!;
        draft.putRoom({
          ...room,
          members: room.members.map((m) =>
            m.threadId === job.threadId ? { ...m, started: true } : m,
          ),
        });
        draft.putJob({
          ...active,
          runId,
          status: active.status === "stopping" ? "stopping" : "running",
        });
      }),
    );
  }
  return runId;
});

export const deliver = Effect.fn("Messenger.deliver")(function* (store: Store, context: Context) {
  const runId = yield* store.withAdmission(context.job.originId, admit(store, context));
  if (runId === null) return failed("dependency");
  if (!runId) return failed("stopped");
  return yield* wait(store, context, runId);
});

export const finish = Effect.fn("Messenger.finish")(function* (
  store: Store,
  context: Context,
  answer: Answer,
) {
  const { job, bot, members, room } = context;
  yield* store.change(
    Effect.fnUntraced(function* (draft) {
      const current = draft.jobs.find((j) => j.id === job.id);
      if (!current) return;
      draft.jobs = draft.jobs.filter((j) => j.id !== job.id);
      const parsed = parseAnswer(answer.text, job, members);
      const failure =
        current.status === "stopping"
          ? "stopped"
          : (answer.failure ??
            (parsed.invalid || draft.jobs.length + parsed.assignments.length > 100
              ? "handoff"
              : undefined));
      if (!failure && job.candidates && !parsed.assignments.length) {
        const owner = room.members.find((member) => member.botId === room.leadId)!;
        draft.jobs.unshift(yield* newJob(room, job.originId, owner, "direct"));
        return;
      }
      const assignments = failure ? [] : parsed.assignments;
      const kind = failure
        ? "failure"
        : assignments.length
          ? "handoff"
          : job.mode === "summary"
            ? "summary"
            : "reply";
      const origin = yield* store.get(room.id, job.originId);
      draft.append({
        id: job.id,
        roomId: room.id,
        originId: job.originId,
        createdAt: yield* Clock.currentTimeMillis,
        kind,
        authorId: bot.id,
        authorName: bot.name,
        ...(current.runId ? { threadId: current.threadId } : {}),
        recipients: assignments.map((a) => a.botId),
        text: failure === "stopped" ? "" : parsed.text,
        images: failure ? [] : answer.images,
        replyTo: job.parentId ?? job.originId,
        ...(origin ? { quote: { name: origin.authorName, text: origin.text.slice(0, 220) } } : {}),
        assignments,
        ...(failure ? { failure } : {}),
      });
      if (failure === "stopped") return;
      for (const { botId, task, after } of assignments) {
        const member =
          room.kind === "direct"
            ? yield* newMember(botId)
            : room.members.find((m) => m.botId === botId)!;
        draft.jobs.push(
          yield* newJob(room, job.originId, member, "consult", {
            parentId: job.id,
            task,
            ...(after ? { after } : {}),
          }),
        );
      }
      // Scheduling the one closing response in this transaction makes simultaneous final
      // replies and recovery from a crash indistinguishable from sequential delivery.
      if (job.mode === "consult" && !draft.jobs.some((j) => j.originId === job.originId)) {
        const lead = room.members.find((m) => m.botId === room.leadId)!;
        draft.jobs.unshift(yield* newJob(room, job.originId, lead, "summary"));
      }
    }),
  );
});

const dismiss = Effect.fn("Messenger.dismiss")(function* (job: MessengerJob, runId: RunId) {
  const threads = yield* Threads.ThreadManagementService;
  const { question } = yield* unanswered(job, runId);
  if (question)
    yield* threads.dispatch({
      type: "thread.user-input.dismiss",
      threadId: job.threadId,
      requestId: question.id,
      commandId: CommandId.make(`messenger-dismiss:${job.id}:${question.id}`),
    });
});

export const stopRun = Effect.fn("Messenger.stopRun")(function* (
  room: MessengerRoom,
  job: MessengerJob,
) {
  if (!job.runId) return;
  const threads = yield* Threads.ThreadManagementService;
  const stopped = yield* threads.interruptThread({
    threadId: job.threadId,
    projectId: room.projectId,
    runId: job.runId,
    followRestart: true,
    commandId: CommandId.make(`messenger-stop:${job.id}:${job.runId}`),
  });
  if (stopped.type === "already_terminal") yield* dismiss(job, stopped.run.id);
});
