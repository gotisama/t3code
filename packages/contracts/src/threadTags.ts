import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

export const MESSENGER_THREAD_TAG = "t3-messenger";
export const KANBAN_THREAD_TAG = "t3-kanban";
export const KANBAN_CONTROLLER_TAG = "t3-kanban-controller";

export const KanbanRole = Schema.Literals(["task", "controller"]);
export type KanbanRole = typeof KanbanRole.Type;

export function isKanbanTag(tag: string): boolean {
  return tag === KANBAN_THREAD_TAG || tag === KANBAN_CONTROLLER_TAG;
}

/** Tags match by exact spelling and case after trimming. */
export const ThreadTag = TrimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.makeFilter((value) =>
    /[\p{Cc}]/u.test(value) ? "A thread tag must be a single line of text." : true,
  ),
);
export type ThreadTag = typeof ThreadTag.Type;

/** Tags read back from storage or a peer. Lenient so a later tag rule never fails a whole thread. */
export const StoredThreadTags = Schema.Array(Schema.String).pipe(
  Schema.catchDecoding(() => Effect.succeedSome([])),
);
