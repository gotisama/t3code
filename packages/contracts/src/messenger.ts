import * as Schema from "effect/Schema";

import {
  CommandId,
  MessageId,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  RunId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { ChatImageAttachment, UploadChatImageAttachment } from "./chatAttachment.ts";
import { ModelSelection } from "./modelSelection.ts";

const Key = TrimmedNonEmptyString.check(Schema.isMaxLength(128));
const Alias = TrimmedNonEmptyString.check(
  Schema.isMaxLength(32),
  Schema.isPattern(/^[\p{L}\p{N}_-]+$/u),
);
const GroupName = TrimmedNonEmptyString.check(Schema.isMaxLength(64));
const GroupMembers = Schema.Array(Key).check(Schema.isMinLength(2), Schema.isMaxLength(6));

export const MessengerProfile = Schema.Struct({
  name: Alias,
  role: TrimmedNonEmptyString.check(Schema.isMaxLength(1200)),
  modelSelection: ModelSelection,
  concurrency: PositiveInt.check(Schema.isLessThanOrEqualTo(5)),
  avatar: NonNegativeInt.check(Schema.isLessThan(8)),
});
export type MessengerProfile = typeof MessengerProfile.Type;

export const MessengerBot = Schema.Struct({
  ...MessengerProfile.fields,
  id: Key,
  projectId: ProjectId,
  version: PositiveInt,
});
export type MessengerBot = typeof MessengerBot.Type;

export const MessengerMember = Schema.Struct({
  botId: Key,
  threadId: ThreadId,
  started: Schema.Boolean,
});
export type MessengerMember = typeof MessengerMember.Type;

export const MessengerRoom = Schema.Struct({
  id: Key,
  projectId: ProjectId,
  kind: Schema.Literals(["direct", "group"]),
  name: Schema.String,
  members: Schema.Array(MessengerMember),
  leadId: Key,
  version: PositiveInt,
  archived: Schema.Boolean,
  lastSequence: NonNegativeInt,
  updatedAt: NonNegativeInt,
  preview: Schema.String,
  lastAuthorId: Schema.NullOr(Key),
});
export type MessengerRoom = typeof MessengerRoom.Type;

export const MessengerAssignment = Schema.Struct({
  botId: Key,
  task: TrimmedNonEmptyString.check(Schema.isMaxLength(2400)),
  after: Schema.optionalKey(Schema.Array(Key)),
});
export type MessengerAssignment = typeof MessengerAssignment.Type;

export const MessengerFailure = Schema.Literals([
  "stopped",
  "failed",
  "noAnswer",
  "dispatch",
  "handoff",
  "interrupted",
  "dependency",
]);
export type MessengerFailure = typeof MessengerFailure.Type;

export const MessengerMessage = Schema.Struct({
  id: MessageId,
  roomId: Key,
  sequence: PositiveInt,
  createdAt: NonNegativeInt,
  kind: Schema.Literals(["user", "reply", "handoff", "summary", "failure"]),
  authorId: Schema.NullOr(Key),
  authorName: Schema.String,
  originId: MessageId,
  topicId: Schema.optionalKey(MessageId),
  threadId: Schema.optionalKey(ThreadId),
  ordered: Schema.optionalKey(Schema.Boolean),
  replyTo: Schema.NullOr(MessageId),
  quote: Schema.optionalKey(Schema.Struct({ name: Schema.String, text: Schema.String })),
  recipients: Schema.Array(Key),
  assignments: Schema.Array(MessengerAssignment),
  text: Schema.String,
  images: Schema.Array(ChatImageAttachment),
  failure: Schema.optionalKey(MessengerFailure),
});
export type MessengerMessage = typeof MessengerMessage.Type;

// Only the server allocates jobs and backing threads. Clients address members by profile id.
export const MessengerJob = Schema.Struct({
  id: MessageId,
  originId: MessageId,
  roomId: Key,
  botId: Key,
  threadId: ThreadId,
  mode: Schema.Literals(["direct", "lead", "consult", "summary"]),
  status: Schema.Literals(["queued", "starting", "running", "stopping"]),
  runId: Schema.optionalKey(RunId),
  createdAt: NonNegativeInt,
  parentId: Schema.optionalKey(MessageId),
  task: Schema.optionalKey(Schema.String),
  candidates: Schema.optionalKey(Schema.Array(Key)),
  // Earlier contributors in this batch only, never arbitrary threads or other rooms.
  after: Schema.optionalKey(Schema.Array(Key)),
});
export type MessengerJob = typeof MessengerJob.Type;

// Recent activity is an index into the conversation, never a separate task or board card.
export const MessengerActivity = Schema.Struct({
  originId: MessageId,
  topicId: Schema.optionalKey(MessageId),
  roomId: Key,
  text: Schema.String,
  updatedAt: NonNegativeInt,
  participants: Schema.Array(Key),
  failure: Schema.optionalKey(MessengerFailure),
});
export type MessengerActivity = typeof MessengerActivity.Type;

export const MessengerDirectory = Schema.Struct({
  bots: Schema.Array(MessengerBot),
  rooms: Schema.Array(MessengerRoom),
  jobs: Schema.Array(MessengerJob),
  activity: Schema.optionalKey(Schema.Array(MessengerActivity)),
  sequence: NonNegativeInt,
});
export type MessengerDirectory = typeof MessengerDirectory.Type;

export const MessengerHistoryInput = Schema.Struct({
  roomId: Key,
  before: Schema.optionalKey(PositiveInt),
  topicId: Schema.optionalKey(MessageId),
});
export type MessengerHistoryInput = typeof MessengerHistoryInput.Type;
export const MessengerHistory = Schema.Struct({
  messages: Schema.Array(MessengerMessage),
  hasEarlier: Schema.Boolean,
});
export type MessengerHistory = typeof MessengerHistory.Type;

const GroupDetails = {
  name: GroupName,
  members: GroupMembers,
  leadId: Key,
};

const MessageContent = {
  ordered: Schema.optionalKey(Schema.Boolean),
  text: Schema.String.check(Schema.isMaxLength(60_000)),
  images: Schema.Array(UploadChatImageAttachment).check(Schema.isMaxLength(6)),
};

export const MessengerAction = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("add"),
    projectId: ProjectId,
    profiles: Schema.Array(MessengerProfile).check(Schema.isMinLength(1), Schema.isMaxLength(6)),
    groupName: Schema.optionalKey(GroupName),
    opening: Schema.optionalKey(Schema.Struct(MessageContent)),
  }),
  Schema.Struct({
    type: Schema.Literal("edit"),
    botId: Key,
    version: PositiveInt,
    profile: MessengerProfile,
  }),
  Schema.Struct({ type: Schema.Literal("group"), ...GroupDetails }),
  Schema.Struct({
    type: Schema.Literal("members"),
    roomId: Key,
    version: PositiveInt,
    ...GroupDetails,
  }),
  Schema.Struct({ type: Schema.Literal("archive"), roomId: Key, archived: Schema.Boolean }),
  Schema.Struct({
    type: Schema.Literal("send"),
    roomId: Key,
    version: PositiveInt,
    ...MessageContent,
    replyTo: Schema.optionalKey(MessageId),
    coordinate: Schema.optionalKey(Schema.Boolean),
    consultants: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({
          botId: Key,
          version: PositiveInt,
        }),
      ).check(Schema.isMinLength(1), Schema.isMaxLength(5)),
    ),
  }),
  Schema.Struct({ type: Schema.Literal("stop"), roomId: Key, originId: MessageId }),
]);
export type MessengerAction = typeof MessengerAction.Type;

export const MessengerCommand = Schema.Struct({ commandId: CommandId, action: MessengerAction });
export type MessengerCommand = typeof MessengerCommand.Type;
export const MessengerReceipt = Schema.Struct({ roomId: Key });
export type MessengerReceipt = typeof MessengerReceipt.Type;

export class MessengerError extends Schema.TaggedError<MessengerError>()("MessengerError", {
  reason: Schema.Literals([
    "notFound",
    "stale",
    "invalid",
    "name",
    "member",
    "mention",
    "busy",
    "unavailable",
    "storage",
    "limit",
    "image",
    "stop",
  ]),
}) {}
