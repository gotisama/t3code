import {
  type CommandId,
  type MessageId,
  type MessengerActivity,
  type MessengerBot,
  MessengerDirectory,
  MessengerError,
  type MessengerHistoryInput,
  type MessengerJob,
  MessengerMessage,
  type MessengerReceipt,
  type MessengerRoom,
} from "@t3tools/contracts";
import * as KeyedLock from "@t3tools/shared/KeyedLock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

const decodeDirectory = Schema.decodeUnknownEffect(Schema.fromJsonString(MessengerDirectory));
const encodeDirectory = Schema.encodeUnknownEffect(Schema.fromJsonString(MessengerDirectory));
const decodeMessage = Schema.decodeUnknownEffect(Schema.fromJsonString(MessengerMessage));
const encodeMessage = Schema.encodeUnknownEffect(Schema.fromJsonString(MessengerMessage));
const storageError = () => new MessengerError({ reason: "storage" });
const pageSize = 40;

export class Draft {
  bots: MessengerBot[];
  rooms: MessengerRoom[];
  jobs: MessengerJob[];
  activity: MessengerActivity[];
  sequence: number;
  readonly posts: MessengerMessage[] = [];

  constructor(previous: MessengerDirectory) {
    this.bots = [...previous.bots];
    this.rooms = [...previous.rooms];
    this.jobs = [...previous.jobs];
    this.activity = [...(previous.activity ?? [])];
    this.sequence = previous.sequence;
  }

  putRoom(room: MessengerRoom) {
    this.rooms = [...this.rooms.filter((r) => r.id !== room.id), room];
  }

  putJob(job: MessengerJob) {
    this.jobs = this.jobs.map((j) => (j.id === job.id ? job : j));
  }

  append(post: Omit<MessengerMessage, "sequence">) {
    const room = this.rooms.find((r) => r.id === post.roomId);
    if (!room) throw new Error("Cannot append a message without a room");
    const entry = this.activity.find((a) => a.originId === post.originId);
    const topicId = post.topicId ?? entry?.topicId;
    const message = { ...post, ...(topicId ? { topicId } : {}), sequence: ++this.sequence };
    this.posts.push(message);
    if (entry || message.kind === "user") {
      const failure = message.failure ?? entry?.failure;
      this.activity = [
        {
          originId: message.originId,
          ...(topicId ? { topicId } : {}),
          roomId: room.id,
          updatedAt: message.createdAt,
          text: entry?.text ?? message.text.replace(/\s+/g, " ").slice(0, 140),
          participants: [...new Set([...(entry?.participants ?? []), ...message.recipients])],
          ...(failure ? { failure } : {}),
        },
        ...this.activity.filter((a) => a.originId !== message.originId),
      ];
    }
    this.putRoom({
      ...room,
      lastSequence: message.sequence,
      updatedAt: message.createdAt,
      preview: message.text.replace(/\s+/g, " ").slice(0, 160),
      lastAuthorId: message.authorId,
    });
    return message;
  }

  directory(): MessengerDirectory {
    // Keep every open request, even under load. Older conversations remain in the indexed log.
    const active = new Set(this.jobs.map((j) => j.originId));
    const projects = new Map(this.rooms.map((r) => [r.id, r.projectId]));
    const seen = new Map<string, number>();
    let total = 0;
    const activity = this.activity.filter((item) => {
      if (active.has(item.originId)) return true;
      const project = projects.get(item.roomId);
      if (!project || total >= 96) return false;
      const count = seen.get(project) ?? 0;
      if (count >= 20) return false;
      seen.set(project, count + 1);
      total++;
      return true;
    });
    return {
      rooms: this.rooms,
      jobs: this.jobs,
      bots: this.bots,
      sequence: this.sequence,
      activity,
    };
  }
}

export const makeStore = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // Fork-owned, versioned tables. Do not claim an upstream migration id when merging T3 releases.
  yield* sql`CREATE TABLE IF NOT EXISTS t3_messenger_directory_v1 (
    singleton INTEGER PRIMARY KEY CHECK(singleton = 1), body TEXT NOT NULL)`;
  yield* sql`CREATE TABLE IF NOT EXISTS t3_messenger_posts_v1 (
    sequence INTEGER PRIMARY KEY, room TEXT NOT NULL, id TEXT UNIQUE NOT NULL,
    origin TEXT NOT NULL, body TEXT NOT NULL)`;
  yield* sql`CREATE INDEX IF NOT EXISTS t3_messenger_room_v1 ON t3_messenger_posts_v1(room, sequence)`;
  yield* sql`CREATE INDEX IF NOT EXISTS t3_messenger_origin_v1 ON t3_messenger_posts_v1(origin)`;
  // A topic can contain many user turns. Keep their execution batches separate for
  // cancellation, idempotent summaries and addressing.
  yield* sql`CREATE TABLE IF NOT EXISTS t3_messenger_topics_v1 (
    origin TEXT PRIMARY KEY, topic TEXT NOT NULL)`;
  yield* sql`CREATE INDEX IF NOT EXISTS t3_messenger_topic_v1 ON t3_messenger_topics_v1(topic)`;
  yield* sql`CREATE TABLE IF NOT EXISTS t3_messenger_receipts_v1 (
    command TEXT PRIMARY KEY, room TEXT NOT NULL)`;
  const [row] = yield* sql<{
    body: string;
  }>`SELECT body FROM t3_messenger_directory_v1 WHERE singleton=1`;
  const initial: MessengerDirectory = row
    ? yield* decodeDirectory(row.body)
    : { bots: [], rooms: [], jobs: [], sequence: 0 };
  const current = yield* SubscriptionRef.make(initial);
  const lock = yield* Semaphore.make(1);
  const admission = yield* KeyedLock.make<MessageId>();

  const get = Effect.fn("MessengerStore.get")(function* (room: string, id: MessageId) {
    const [found] = yield* sql<{ body: string }>`SELECT body FROM t3_messenger_posts_v1
      WHERE room=${room} AND id=${id}`;
    return found ? yield* decodeMessage(found.body) : undefined;
  }, Effect.mapError(storageError));

  const recent = Effect.fn("MessengerStore.recent")(function* (
    room: string,
    before: number,
    count: number,
  ) {
    const rows = yield* sql<{ body: string }>`SELECT body FROM t3_messenger_posts_v1
      WHERE room=${room} AND sequence<${before} ORDER BY sequence DESC LIMIT ${count}`;
    return yield* Effect.forEach(rows, (r) => decodeMessage(r.body));
  }, Effect.mapError(storageError));

  const directory = SubscriptionRef.changes(current);
  const results = Effect.fn("MessengerStore.results")(function* (room: string, origin: MessageId) {
    const rows = yield* sql<{ body: string }>`SELECT body FROM t3_messenger_posts_v1
      WHERE room=${room} AND origin=${origin} AND id!=${origin} ORDER BY sequence`;
    return yield* Effect.forEach(rows, (r) => decodeMessage(r.body));
  }, Effect.mapError(storageError));
  const topic = Effect.fn("MessengerStore.topic")(function* (
    room: string,
    root: MessageId,
    cursor: number,
    limit = pageSize + 1,
  ) {
    const rows = yield* sql<{ body: string }>`SELECT body FROM t3_messenger_posts_v1
      WHERE room=${room} AND sequence<${cursor}
      AND origin IN (SELECT ${root} UNION ALL SELECT origin FROM t3_messenger_topics_v1 WHERE topic=${root})
      ORDER BY sequence DESC LIMIT ${limit}`;
    return yield* Effect.forEach(rows, (r) => decodeMessage(r.body));
  }, Effect.mapError(storageError));
  const history = ({ roomId, before, topicId }: MessengerHistoryInput) =>
    directory.pipe(
      Stream.map(
        (state) => before ?? (state.rooms.find((r) => r.id === roomId)?.lastSequence ?? 0) + 1,
      ),
      Stream.changes,
      Stream.mapEffect((cursor) =>
        topicId ? topic(roomId, topicId, cursor) : recent(roomId, cursor, pageSize + 1),
      ),
      Stream.map((rows) => ({
        messages: rows.slice(0, pageSize).reverse(),
        hasEarlier: rows.length > pageSize,
      })),
    );

  // All accepted posts, queue changes and the command receipt commit together. Never hold
  // SQLite's write lock while preparing images, waiting on a provider, or publishing a stream.
  const commit = Effect.fn("MessengerStore.commit")(
    function* (draft: Draft, receipt?: { commandId: CommandId; roomId: string }) {
      const next = draft.directory();
      const body = yield* encodeDirectory(next);
      const posts = yield* Effect.forEach(draft.posts, (post) =>
        encodeMessage(post).pipe(Effect.map((json) => ({ post, json }))),
      );
      yield* sql.withTransaction(
        Effect.gen(function* () {
          for (const { post, json } of posts) {
            if (post.kind === "user" && post.topicId)
              yield* sql`INSERT INTO t3_messenger_topics_v1(origin,topic) VALUES (${post.originId},${post.topicId})`;
            yield* sql`INSERT INTO t3_messenger_posts_v1 (sequence,room,id,origin,body)
          VALUES (${post.sequence},${post.roomId},${post.id},${post.originId},${json})`;
          }
          yield* sql`INSERT OR REPLACE INTO t3_messenger_directory_v1 (singleton,body) VALUES (1,${body})`;
          if (receipt)
            yield* sql`INSERT INTO t3_messenger_receipts_v1 (command,room) VALUES (${receipt.commandId},${receipt.roomId})`;
        }),
      );
      yield* SubscriptionRef.set(current, next);
    },
    Effect.mapError(storageError),
    Effect.uninterruptible,
  );

  const change = <A, E, R>(f: (draft: Draft) => Effect.Effect<A, E, R>) =>
    lock.withPermits(1)(
      Effect.gen(function* () {
        const draft = new Draft(yield* SubscriptionRef.get(current));
        const result = yield* f(draft);
        yield* commit(draft);
        return result;
      }),
    );

  const accept = <E, R>(
    commandId: CommandId,
    f: (draft: Draft) => Effect.Effect<MessengerReceipt, E, R>,
  ) =>
    lock.withPermits(1)(
      Effect.gen(function* () {
        const [accepted] = yield* sql<{ room: string }>`SELECT room FROM t3_messenger_receipts_v1
        WHERE command=${commandId}`.pipe(Effect.mapError(storageError));
        if (accepted) return { roomId: accepted.room };
        const draft = new Draft(yield* SubscriptionRef.get(current));
        const receipt = yield* f(draft);
        yield* commit(draft, { commandId, roomId: receipt.roomId });
        return receipt;
      }),
    );

  return {
    directory,
    history,
    current: SubscriptionRef.get(current),
    // Serialize only the hand-off to T3 with a stop of the same request, never the model run.
    withAdmission: admission.withLock,
    accept,
    change,
    get,
    recent,
    topic,
    results,
  };
});

export type Store = Effect.Success<typeof makeStore>;
