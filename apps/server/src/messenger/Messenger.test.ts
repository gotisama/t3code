import { assert, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  type MessengerAction,
  type MessengerBot,
  type MessengerJob,
  type MessengerMessage,
  type MessengerRoom,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import * as Sqlite from "../persistence/Sqlite.ts";
import { applyCommand } from "./commands.ts";
import { finish } from "./delivery.ts";
import {
  dispatchable,
  makePrompt,
  parseAnswer,
  predecessorReplies,
  recipients,
} from "./routing.ts";
import { makeStore, type Store } from "./store.ts";

const projectId = ProjectId.make("project");
const bots: MessengerBot[] = ["Ana", "Ann", "Ann_2", "小米"].map((name, i) => ({
  name,
  role: "helper",
  id: String(i),
  avatar: i,
  version: 1,
  projectId,
  modelSelection: { model: "test", instanceId: ProviderInstanceId.make("test") },
  concurrency: 1,
}));
const room: MessengerRoom = {
  id: "group",
  kind: "group",
  name: "Group",
  projectId,
  leadId: "0",
  version: 1,
  archived: false,
  lastAuthorId: null,
  preview: "",
  lastSequence: 0,
  updatedAt: 0,
  members: bots.map((b) => ({
    botId: b.id,
    threadId: ThreadId.make("thread-" + b.id),
    started: false,
  })),
};
const job: MessengerJob = {
  id: MessageId.make("lead"),
  roomId: room.id,
  originId: MessageId.make("origin"),
  mode: "lead",
  botId: "0",
  threadId: room.members[0]!.threadId,
  createdAt: 0,
  status: "queued",
};
const reply: MessengerMessage = {
  roomId: room.id,
  authorId: "1",
  authorName: "Ann",
  id: job.id,
  originId: job.originId,
  replyTo: job.originId,
  sequence: 1,
  text: "prior",
  createdAt: 0,
  images: [],
  recipients: [],
  assignments: [],
  kind: "reply",
};
const handoff =
  'Working together.\n<t3-handoff>[{"to":"Ann","task":"verify"},{"to":"小米","task":"audit"}]</t3-handoff>';

it("addresses one or several exact names, everyone and quoted replies in the right order", () => {
  assert.deepEqual(recipients(room, bots, "What changed?", undefined), {
    ids: ["0"],
    collaborate: true,
  });
  assert.deepEqual(recipients(room, bots, "What changed?", reply), {
    ids: ["1"],
    collaborate: false,
  });
  assert.deepEqual(recipients(room, bots, "＠小米，@Ann_2 @小米", reply), {
    ids: ["3", "2"],
    collaborate: false,
  });
  assert.deepEqual(recipients(room, bots, "@everyone", reply)?.ids, ["0", "1", "2", "3"]);
  assert.isUndefined(recipients(room, bots, "@Ann @missing", undefined));
  assert.isUndefined(recipients(room, bots, "hello", { ...reply, authorId: "ex-member" }));
  assert.deepEqual(recipients({ ...room, kind: "direct" }, bots, "@everyone", undefined)?.ids, [
    "0",
  ]);
});

it("does not dispatch pasted code, email, paths, quotes or links", () => {
  const text = [
    "`@Ann` user@work.com /lib/@Ann c:\\work\\@Ann [@Ann](https://test/@Ann)",
    "```tsx",
    "@Ann",
    "```",
    "> @Ann",
    '“quoted @everyone and @Ann” "avoid @Ann" 「转述 @所有人」 『摘录 @全体成员』',
    "~~~",
    "@Ann",
    "~~~",
    "\\@Ann",
    "@小米",
  ].join("\n");
  assert.deepEqual(recipients(room, bots, text, undefined)?.ids, ["3"]);
});

it("only accepts one complete handoff from the lead to distinct members", () => {
  assert.deepEqual(
    parseAnswer(handoff, job, bots).assignments.map((a) => a.botId),
    ["1", "3"],
  );
  for (const text of [
    handoff.replace("Ann", "Ana"),
    handoff.replace("Ann", "Unknown"),
    handoff.replace("Ann", "小米"),
    handoff.replace("verify", " "),
    "```\n" + handoff,
    handoff + handoff,
  ]) {
    assert.isTrue(parseAnswer(text, job, bots).invalid);
  }
  for (const text of ["Please @Ann", "```\n" + handoff + "\n```", handoff + " example"]) {
    assert.lengthOf(parseAnswer(text, job, bots).assignments, 0);
  }
  for (const mode of ["direct", "summary", "consult"] as const) {
    assert.lengthOf(parseAnswer(handoff, { ...job, mode }, bots).assignments, 0);
  }
});

it("limits simultaneous work by profile across rooms, and serializes the same thread", () => {
  const other = { ...job, id: MessageId.make("other"), threadId: ThreadId.make("other") };
  const second = { ...job, botId: "1", threadId: ThreadId.make("next") };
  const jobs = [{ ...job, status: "running" as const }, other, job, second];
  assert.deepEqual(dispatchable(jobs, bots), [second]);
  assert.deepEqual(
    dispatchable(
      jobs,
      bots.map((b) => ({ ...b, concurrency: 2 })),
    ),
    [other, second],
  );
});

it("does not inject group history or the group roster into a direct message", () => {
  const text = makePrompt({
    job: { ...job, mode: "direct" },
    bot: bots[0]!,
    members: bots,
    room: { ...room, kind: "direct" },
    origin: { ...reply, text: "my request" },
    reply: undefined,
    recent: [reply],
    results: [],
  });
  assert.include(text, "my request");
  assert.notInclude(text, "小米");
  assert.notInclude(text, "prior");
});

const command = (store: Store, id: string, action: MessengerAction) =>
  applyCommand(
    store,
    { commandId: CommandId.make(id), action },
    {
      validate: () => Effect.die("Unexpected project access"),
      saveImages: () => Effect.die("Unexpected image upload"),
    },
  );
const fixture = Effect.gen(function* () {
  const store = yield* makeStore;
  yield* store.change((draft) =>
    Effect.sync(() => {
      draft.bots.push(...bots);
      draft.rooms.push(room);
    }),
  );
  return store;
});
const send = {
  type: "send",
  roomId: room.id,
  version: 1,
  text: "Check my work",
  images: [],
} as const;

it.effect(
  "replays the original receipt exactly once across concurrent submissions and reopen",
  () =>
    Effect.gen(function* () {
      const store = yield* fixture;
      yield* Effect.all([command(store, "1", send), command(store, "1", send)], {
        concurrency: "unbounded",
      });
      const reopened = yield* makeStore;
      yield* command(reopened, "1", send);
      const state = yield* reopened.current;
      assert.lengthOf(state.jobs, 1);
      assert.equal(state.sequence, 1);
      const post = yield* reopened.get(room.id, state.jobs[0]!.originId);
      assert.equal(post?.text, send.text);
      assert.isUndefined(yield* reopened.get("somewhere-else", post!.id));
      const failure = yield* Effect.flip(
        command(reopened, "other", { ...send, replyTo: MessageId.make("foreign") }),
      );
      assert.equal(failure.reason, "notFound");
    }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect("disallows cross-project membership, stale addressing, and edits during work", () =>
  Effect.gen(function* () {
    const store = yield* fixture;
    yield* store.change((draft) =>
      Effect.sync(() => {
        draft.bots.push({ ...bots[0]!, id: "foreign", projectId: ProjectId.make("elsewhere") });
      }),
    );
    const edit = {
      type: "members",
      roomId: room.id,
      name: room.name,
      version: room.version,
      leadId: "0",
      members: ["0", "1"],
    } as const;
    const denied = yield* Effect.flip(command(store, "1", { ...edit, members: ["0", "foreign"] }));
    assert.equal(denied.reason, "member");
    yield* command(store, "2", edit);
    assert.equal((yield* Effect.flip(command(store, "3", send))).reason, "stale");
    yield* command(store, "4", { ...send, version: 2, text: "@Ann" });
    assert.equal((yield* Effect.flip(command(store, "5", { ...edit, version: 2 }))).reason, "busy");
    const originId = (yield* store.current).jobs[0]!.originId;
    yield* command(store, "6", { type: "stop", roomId: room.id, originId });
    assert.lengthOf((yield* store.current).jobs, 0);
    assert.equal((yield* store.results(room.id, originId))[0]?.failure, "stopped");
  }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect(
  "collects two concurrent results exactly once and closes in the originating conversation",
  () =>
    Effect.gen(function* () {
      const store = yield* fixture;
      yield* command(store, "start", send);
      const complete = (active: MessengerJob, text: string) =>
        finish(
          store,
          {
            job: active,
            bot: bots.find((b) => b.id === active.botId)!,
            room,
            members: bots,
          },
          { text, images: [] },
        );
      const lead = (yield* store.current).jobs[0]!;
      yield* complete(lead, handoff);
      const children = (yield* store.current).jobs;
      assert.lengthOf(children, 2);
      yield* Effect.forEach(children, (j) => complete(j, j.task!), { concurrency: "unbounded" });
      yield* complete(children[1]!, "duplicate");
      const remaining = (yield* store.current).jobs;
      assert.lengthOf(remaining, 1);
      assert.equal(remaining[0]?.mode, "summary");
      yield* complete(remaining[0]!, "All checked.");
      const state = yield* store.current;
      assert.lengthOf(state.jobs, 0);
      const page = yield* Stream.runCollect(
        store.history({ roomId: room.id }).pipe(Stream.take(1)),
      );
      assert.deepEqual(
        page[0]?.messages.map((m) => m.kind),
        ["user", "handoff", "reply", "reply", "summary"],
      );
      assert.isTrue(page[0]!.messages.every((m) => m.originId === lead.originId));
      assert.deepEqual(state.activity?.[0]?.participants, ["0", "1", "3"]);
    }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect("keeps follow-ups on one topic and stops only their own run", () =>
  Effect.gen(function* () {
    const store = yield* fixture;
    yield* command(store, "root", { ...send, text: "@Ann review this" });
    const first = (yield* store.current).jobs[0]!;
    yield* finish(
      store,
      { room, job: first, bot: bots[1]!, members: bots },
      { text: "looks OK", images: [] },
    );
    yield* command(store, "unrelated", send);
    yield* command(store, "quote", { ...send, replyTo: first.id, text: "Any edge cases?" });
    const second = (yield* store.current).jobs.at(-1)!;
    assert.equal(second.botId, "1");
    yield* command(store, "follow", { ...send, replyTo: second.originId, text: "Continue" });
    const third = (yield* store.current).jobs.at(-1)!;
    assert.equal(third.botId, "1");
    yield* command(store, "stop", { type: "stop", roomId: room.id, originId: second.originId });
    const reopened = yield* makeStore;
    const page = yield* Stream.runCollect(
      reopened.history({ roomId: room.id, topicId: first.originId }).pipe(Stream.take(1)),
    );
    assert.deepEqual(
      page[0]?.messages.map((m) => m.id),
      [first.originId, first.id, second.originId, third.originId, second.id],
    );
    assert.equal((yield* reopened.results(room.id, first.originId)).length, 1);
    assert.deepEqual(
      (yield* reopened.current).jobs.map((j) => j.botId),
      ["0", "1"],
    );
  }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect("orders a stop against the same admission without blocking an unrelated send", () =>
  Effect.gen(function* () {
    const store = yield* fixture;
    yield* command(store, "root", send);
    const originId = (yield* store.current).jobs[0]!.originId;
    const entered = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    const acceptance = yield* store
      .withAdmission(
        originId,
        Effect.gen(function* () {
          yield* Deferred.succeed(entered, undefined);
          yield* Deferred.await(release);
          assert.isTrue((yield* store.current).jobs.some((j) => j.originId === originId));
        }),
      )
      .pipe(Effect.forkChild);
    yield* Deferred.await(entered);
    const stopping = yield* command(store, "stop", {
      type: "stop",
      roomId: room.id,
      originId,
    }).pipe(Effect.forkChild({ startImmediately: true }));
    yield* command(store, "other", send);
    assert.lengthOf((yield* store.current).jobs, 2);
    yield* Deferred.succeed(release, undefined);
    yield* Fiber.join(acceptance);
    yield* Fiber.join(stopping);
    assert.lengthOf((yield* store.current).jobs, 1);
    assert.equal((yield* store.results(room.id, originId))[0]?.failure, "stopped");
  }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect(
  "relays only successful earlier contributions, in mention order, including after reopen",
  () =>
    Effect.gen(function* () {
      const base = yield* fixture;
      const names = {
        ...send,
        text: "@小米 look up, @Ann review, @Ana explain",
        ordered: true,
      } as const;
      for (const text of ["@everyone", "@小米 @小米", "direct"]) {
        assert.equal(
          (yield* Effect.flip(command(base, "invalid", { ...names, text }))).reason,
          "mention",
        );
      }
      yield* command(base, "sequential", names);
      const store = yield* makeStore;
      const state = yield* store.current;
      const [first, second, third] = state.jobs;
      assert.deepEqual(
        state.jobs.map((j) => j.botId),
        ["3", "1", "0"],
      );
      assert.deepEqual(dispatchable(state.jobs, bots), [first]);
      assert.deepEqual(third!.after, ["3", "1"]);
      assert.isNull(predecessorReplies(second!, [reply]));
      const origin = (yield* store.get(room.id, first!.originId))!;
      assert.isTrue(origin.ordered);
      const ctx = (item: MessengerJob) => ({
        job: item,
        room,
        bot: bots.find((b) => b.id === item.botId)!,
        members: bots,
      });
      yield* finish(store, ctx(first!), { text: "record from stage one", images: [] });
      assert.deepEqual(dispatchable((yield* store.current).jobs, bots), [second]);
      const inputs = predecessorReplies(second!, yield* store.results(room.id, first!.originId));
      assert.deepEqual(
        inputs?.map((m) => m.text),
        ["record from stage one"],
      );
      assert.include(
        makePrompt({ ...ctx(second!), origin, recent: [], reply: undefined, results: inputs! }),
        "record from stage one",
      );
      yield* finish(store, ctx(second!), { text: "", failure: "failed", images: [] });
      assert.isNull(predecessorReplies(third!, yield* store.results(room.id, origin.id)));
      yield* finish(store, ctx(third!), { text: "", failure: "dependency", images: [] });
      assert.lengthOf((yield* store.current).jobs, 0);
      assert.deepEqual(
        (yield* store.results(room.id, origin.id)).map((m) => m.kind),
        ["reply", "failure", "failure"],
      );
    }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect("accepts acyclic handoffs and waits for every declared predecessor before review", () =>
  Effect.gen(function* () {
    const relay = (after: unknown) =>
      "<t3-handoff>" +
      JSON.stringify([
        { to: "Ann", task: "source" },
        { to: "Ann_2", task: "independent" },
        { to: "小米", task: "review", after },
      ]) +
      "</t3-handoff>";
    for (const after of ["Ann", ["小米"], ["Ann", "Ann"], ["Ana"], ["outsider"], [null]]) {
      assert.isTrue(parseAnswer(relay(after), job, bots).invalid);
    }
    const store = yield* fixture;
    yield* command(store, "assist", send);
    const lead = (yield* store.current).jobs[0]!;
    const done = (j: MessengerJob, text: string) =>
      finish(
        store,
        { job: j, room, bot: bots.find((b) => b.id === j.botId)!, members: bots },
        { text, images: [] },
      );
    yield* done(lead, relay(["Ann_2", "Ann"]));
    const children = (yield* store.current).jobs;
    const [one, two, last] = children;
    assert.deepEqual(dispatchable(children, bots), [one, two]);
    yield* done(one!, "first source");
    assert.deepEqual(dispatchable((yield* store.current).jobs, bots), [two]);
    yield* done(two!, "second source");
    assert.deepEqual(dispatchable((yield* store.current).jobs, bots), [last]);
    const results = yield* store.results(room.id, lead.originId);
    assert.deepEqual(
      predecessorReplies(last!, results)?.map((m) => m.text),
      ["second source", "first source"],
    );
    yield* done(last!, "reviewed");
    assert.deepEqual(
      (yield* store.current).jobs.map((j) => j.mode),
      ["summary"],
    );
  }).pipe(Effect.provide(Sqlite.layerMemory)),
);

const dm: MessengerRoom = { ...room, id: "dm", kind: "direct", members: [room.members[0]!] };
const invite = {
  ...send,
  roomId: dm.id,
  consultants: [
    { botId: "1", version: 1 },
    { botId: "3", version: 1 },
  ],
} as const;

it.effect(
  "plans private work only within the invited roster, then returns to the original contact",
  () =>
    Effect.gen(function* () {
      const store = yield* fixture;
      yield* store.change((draft) => Effect.sync(() => draft.putRoom(dm)));
      const owner = bots[0]!;
      const profile = { ...invite, coordinate: true };
      assert.equal(
        (yield* Effect.flip(command(store, "empty", { ...send, roomId: dm.id, coordinate: true })))
          .reason,
        "member",
      );
      yield* command(store, "one", profile);
      const planner = (yield* store.current).jobs[0]!;
      assert.equal(planner.mode, "lead");
      assert.notEqual(planner.threadId, dm.members[0]?.threadId);
      assert.deepEqual(planner.candidates, ["1", "3"]);
      const origin = (yield* store.get(dm.id, planner.originId))!;
      const context = { room: dm, job: planner, bot: owner, members: bots };
      const prompt = makePrompt({ ...context, origin, reply, recent: [reply], results: [reply] });
      assert.notInclude(prompt, "prior");
      assert.notInclude(prompt, "Ann_2");
      assert.include(prompt, "小米");
      assert.isTrue(parseAnswer(handoff.replace("Ann", "Ann_2"), planner, bots).invalid);
      yield* finish(store, context, { text: handoff, images: [] });
      const workers = (yield* store.current).jobs;
      assert.deepEqual(
        workers.map((j) => j.botId),
        ["1", "3"],
      );
      for (const worker of workers) {
        assert.equal(worker.parentId, planner.id);
        assert.notEqual(worker.threadId, planner.threadId);
        yield* finish(
          store,
          { ...context, job: worker, bot: bots.find((b) => b.id === worker.botId)! },
          { text: "ok", images: [] },
        );
      }
      const closing = (yield* store.current).jobs[0]!;
      assert.equal(closing.mode, "summary");
      assert.equal(closing.threadId, dm.members[0]!.threadId);
      yield* finish(store, { ...context, job: closing }, { text: "done", images: [] });
      yield* command(store, "next", profile);
      const next = (yield* store.current).jobs[0]!;
      assert.notEqual(next.threadId, planner.threadId);
      yield* finish(store, { ...context, job: next }, { text: "<t3-self/>", images: [] });
      const direct = (yield* store.current).jobs[0]!;
      assert.equal(direct.mode, "direct");
      assert.equal(direct.threadId, dm.members[0]!.threadId);
      assert.lengthOf(yield* store.results(dm.id, next.originId), 0);
    }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect(
  "isolates invited DM helpers, never forwards history, and delivers one closing reply",
  () =>
    Effect.gen(function* () {
      const store = yield* fixture;
      yield* store.change((draft) => Effect.sync(() => draft.putRoom(dm)));
      yield* command(store, "invite", invite);
      const jobs = (yield* store.current).jobs;
      assert.deepEqual(
        jobs.map((j) => j.botId),
        ["1", "3"],
      );
      for (const j of jobs) {
        assert.isFalse(room.members.some((m) => m.threadId === j.threadId));
        const bot = bots.find((b) => b.id === j.botId)!;
        const context = { job: j, bot, members: bots, room: dm };
        const prompt = makePrompt({
          ...context,
          origin: (yield* store.get(dm.id, j.originId))!,
          reply,
          recent: [reply],
          results: [reply],
        });
        assert.notInclude(prompt, "prior");
        assert.include(prompt, invite.text);
        yield* finish(store, context, { text: "my answer", images: [] });
      }
      const state = yield* store.current;
      assert.lengthOf(state.jobs, 1);
      assert.equal(state.jobs[0]?.mode, "summary");
      assert.equal(state.jobs[0]?.threadId, dm.members[0]!.threadId);
      assert.equal(state.rooms.find((r) => r.id === dm.id)?.members.length, 1);
      yield* command(store, "second", invite);
      for (const j of (yield* store.current).jobs)
        assert.isFalse(jobs.some((old) => old.threadId === j.threadId));
      const one = yield* Stream.runCollect(
        store.history({ roomId: dm.id, topicId: jobs[0]!.originId }).pipe(Stream.take(1)),
      );
      assert.deepEqual(
        one[0]?.messages.map((m) => m.kind),
        ["user", "reply", "reply"],
      );
      const other = yield* Stream.runCollect(
        store.history({ roomId: room.id, topicId: jobs[0]!.originId }).pipe(Stream.take(1)),
      );
      assert.lengthOf(other[0]!.messages, 0);
    }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect(
  "rejects invitations to another project, self, duplicates, changed profiles and quoted messages",
  () =>
    Effect.gen(function* () {
      const store = yield* fixture;
      yield* store.change((draft) =>
        Effect.sync(() => {
          draft.putRoom(dm);
          draft.bots.push({ ...bots[0]!, id: "other", projectId: ProjectId.make("foreign") });
        }),
      );
      const peer = invite.consultants[0];
      for (const action of [
        { ...invite, roomId: room.id },
        { ...invite, consultants: [{ ...peer, botId: "other" }] },
        { ...invite, consultants: [{ ...peer, botId: dm.leadId }] },
        { ...invite, consultants: [peer, peer] },
      ])
        assert.equal((yield* Effect.flip(command(store, "bad", action))).reason, "member");
      assert.equal(
        (yield* Effect.flip(
          command(store, "bad", { ...invite, consultants: [{ ...peer, version: 2 }] }),
        )).reason,
        "stale",
      );
      assert.lengthOf((yield* store.current).jobs, 0);
      yield* command(store, "normal", { ...send, roomId: dm.id });
      const origin = (yield* store.current).jobs[0]!.originId;
      assert.equal(
        (yield* Effect.flip(command(store, "bad", { ...invite, replyTo: origin }))).reason,
        "member",
      );
      yield* command(store, "good", invite);
      const originId = (yield* store.current).jobs[1]!.originId;
      yield* command(store, "end", { type: "stop", roomId: dm.id, originId });
      const state = yield* store.current;
      assert.equal(state.activity?.[0]?.failure, "stopped");
      assert.deepEqual(
        state.jobs.map((j) => j.originId),
        [origin],
      );
    }).pipe(Effect.provide(Sqlite.layerMemory)),
);

it.effect(
  "retains older active requests and opens individual replies outside the latest page",
  () =>
    Effect.gen(function* () {
      const store = yield* fixture;
      yield* command(store, "first", send);
      const originId = (yield* store.current).jobs[0]!.originId;
      for (let i = 0; i < 45; i++) {
        yield* command(store, "send" + i, send);
        const current = (yield* store.current).jobs.at(-1)!;
        yield* command(store, "stop" + i, {
          type: "stop",
          roomId: room.id,
          originId: current.originId,
        });
      }
      const state = yield* store.current;
      assert.lengthOf(state.activity!, 21);
      assert.equal(state.activity?.at(-1)?.originId, originId);
      const page = yield* Stream.runCollect(
        store.history({ roomId: room.id }).pipe(Stream.take(1)),
      );
      assert.isTrue(page[0]!.hasEarlier);
      assert.lengthOf(page[0]!.messages, 40);
      const one = yield* Stream.runCollect(
        store.history({ roomId: room.id, topicId: originId }).pipe(Stream.take(1)),
      );
      assert.deepEqual(
        one[0]?.messages.map((m) => m.id),
        [originId],
      );
    }).pipe(Effect.provide(Sqlite.layerMemory)),
);
