import {
  type MessageId,
  type MessengerCommand,
  type MessengerDirectory,
  type MessengerError,
  type MessengerHistory,
  type MessengerHistoryInput,
  type MessengerJob,
  type MessengerReceipt,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { forkParked } from "../serverActivation.ts";
import { applyCommand, makeCommandHost } from "./commands.ts";
import { deliver, finish, stopRun } from "./delivery.ts";
import { dispatchable } from "./routing.ts";
import { makeStore, type Store } from "./store.ts";

export class Messenger extends Context.Service<
  Messenger,
  {
    readonly directory: Stream.Stream<MessengerDirectory>;
    readonly history: (
      input: MessengerHistoryInput,
    ) => Stream.Stream<MessengerHistory, MessengerError>;
    readonly command: (input: MessengerCommand) => Effect.Effect<MessengerReceipt, MessengerError>;
  }
>()("t3/messenger/Messenger") {}

const processJob = Effect.fn("Messenger.processJob")(function* (store: Store, job: MessengerJob) {
  const { rooms, bots } = yield* store.current;
  const room = rooms.find((r) => r.id === job.roomId)!;
  const bot = bots.find((b) => b.id === job.botId)!;
  const members = bots.filter(
    (b) =>
      b.projectId === room.projectId &&
      (room.members.some((m) => m.botId === b.id) || job.candidates?.includes(b.id)),
  );
  const context = { job, bot, room, members };
  const answer = yield* deliver(store, context).pipe(
    Effect.retry({ times: 1 }),
    Effect.catch((error) =>
      Effect.logWarning("Messenger delivery failed", error._tag).pipe(
        Effect.as({ text: "", images: [], failure: "dispatch" as const }),
      ),
    ),
  );
  yield* finish(store, context, answer);
});

const supervise = Effect.fn("Messenger.supervise")(function* (store: Store) {
  const scope = yield* Effect.scope;
  const watching = new Set<MessageId>();
  const stopping = new Map<MessageId, MessengerJob["runId"]>();
  const reconcile = Effect.fnUntraced(function* () {
    const state = yield* store.current;
    if (dispatchable(state.jobs, state.bots).length) {
      yield* store.change((draft) =>
        Effect.sync(() => {
          for (const job of dispatchable(draft.jobs, draft.bots))
            draft.putJob({ ...job, status: "starting" });
        }),
      );
    }
    const { rooms, jobs } = yield* store.current;
    for (const id of stopping.keys())
      if (!jobs.some((j) => j.id === id && j.status === "stopping")) stopping.delete(id);
    for (const job of jobs) {
      if (job.status === "queued") continue;
      if (!watching.has(job.id)) {
        watching.add(job.id);
        yield* processJob(store, job).pipe(
          Effect.retry({ times: 2 }),
          Effect.catch(() => Effect.logError("Messenger could not store a reply")),
          Effect.ensuring(Effect.sync(() => watching.delete(job.id))),
          Effect.forkIn(scope),
        );
      }
      if (job.status === "stopping" && job.runId && stopping.get(job.id) !== job.runId) {
        stopping.set(job.id, job.runId);
        const room = rooms.find((r) => r.id === job.roomId)!;
        yield* stopRun(room, job).pipe(
          Effect.retry({ times: 1 }),
          Effect.catch(() =>
            store.change((draft) =>
              Effect.sync(() => {
                const active = draft.jobs.find((j) => j.id === job.id);
                if (active) draft.putJob({ ...active, status: "running" });
              }),
            ),
          ),
          Effect.forkIn(scope),
        );
      }
    }
  });
  yield* Stream.runForEach(store.directory, () => reconcile());
});

const make = Effect.gen(function* () {
  const store = yield* makeStore;
  const host = yield* makeCommandHost;
  yield* forkParked(
    Effect.scoped(supervise(store)).pipe(
      Effect.catch(() => Effect.logError("Messenger queue unavailable")),
    ),
  );
  return Messenger.of({
    directory: store.directory,
    history: store.history,
    command: Effect.fn("Messenger.command")(function* (command: MessengerCommand) {
      return yield* applyCommand(store, command, host);
    }),
  });
});

export const layer = Layer.effect(Messenger, make);
