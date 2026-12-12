import type { ChatAttachment, EnvironmentId } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { derivePendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import * as Option from "effect/Option";
import { useGT } from "gt-react";
import { ArrowUpRightIcon, BotIcon, CircleAlertIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useAssetUrls } from "../../assets/assetUrls";
import { cardStage } from "../../kanban";
import { useEnvironmentThread } from "../../state/threads";
import { buildThreadRouteParams } from "../../threadRoutes";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { ThreadApprovalCard, ChildThreadApprovals } from "../chat/ChildThreadApprovals";
import { BoardQuestions } from "./BoardQuestions";
import { visibleBoardMessage } from "./useBoardActions";

export function ThreadLink({ thread }: { thread: EnvironmentThreadShell }) {
  const gt = useGT();
  return (
    <Link
      to="/$environmentId/$threadId"
      params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
    >
      {thread.source.pendingRuntimeRequest || thread.pendingSubagentRequest
        ? gt`Respond in chat`
        : gt`Open chat`}
      <ArrowUpRightIcon className="size-3.5" />
    </Link>
  );
}

export function BoardConversation({
  thread,
  onAssign,
  children,
}: {
  children?: ReactNode;
  thread: EnvironmentThreadShell;
  onAssign?: (prompt: string, attachments: readonly { name: string; url: string | null }[]) => void;
}) {
  const gt = useGT();
  const detail = useEnvironmentThread(thread.environmentId, thread.id);
  const projection = Option.getOrNull(detail.data);
  const [expanded, setExpanded] = useState(false);
  const messages =
    projection?.messages.filter(
      (message) =>
        (message.role === "assistant" || message.role === "user") &&
        (message.text.trim() || message.attachments.length > 0),
    ) ?? [];
  const last = messages.findLast(
    (message) => message.role === "assistant" && message.runId === thread.source.latestRunId,
  );
  const request = messages.findLast(
    (message) => message.role === "user" && message.runId === thread.source.latestRunId,
  );
  const transfer = onAssign ? imageResources(request?.attachments ?? []) : [];
  const transferUrls = useAssetUrls(thread.environmentId, transfer);
  const plan = projection?.turnItems.findLast(
    (item) => item.type === "proposed_plan" && item.runId === thread.source.latestRunId,
  );
  const proposal = plan?.type === "proposed_plan" && !plan.streaming ? plan.markdown.trim() : "";
  const answer = proposal || (last && !last.streaming ? last.text : "");
  const completed =
    thread.source.status === "completed" &&
    projection?.runs.some(
      (run) => run.id === thread.source.latestRunId && run.status === "completed",
    );
  const stage = cardStage(thread);
  const requests = projection && derivePendingThreadRequests(projection);
  return (
    <div className="space-y-2">
      {messages.length > 2 && (
        <Button size="sm" variant="ghost" onClick={() => setExpanded(!expanded)}>
          {expanded ? gt`Latest exchange` : gt`Earlier messages`}
        </Button>
      )}
      <div className="flex max-h-[36dvh] flex-col gap-3 overflow-auto [overflow-anchor:auto]">
        {messages.slice(expanded ? -24 : -2).map((message) => (
          <div
            key={message.id}
            className={
              message.role === "user"
                ? "ml-6 self-end rounded-2xl rounded-br-md bg-muted px-3 py-2 text-sm"
                : "flex gap-2 text-sm"
            }
          >
            {message.role === "assistant" && (
              <BotIcon className="mt-0.5 size-4 shrink-0 text-info" />
            )}
            <div dir="auto" className="min-w-0 wrap-anywhere">
              {message.role === "assistant" ? (
                <ChatMarkdown
                  text={message.text}
                  cwd={thread.worktreePath ?? undefined}
                  threadRef={scopeThreadRef(thread.environmentId, thread.id)}
                  environmentId={thread.environmentId}
                  isStreaming={message.streaming}
                  parseRawHtml={false}
                />
              ) : (
                <span className="whitespace-pre-wrap">{visibleBoardMessage(message.text)}</span>
              )}
              {message.attachments.length > 0 && (
                <StoredImages
                  environmentId={thread.environmentId}
                  attachments={message.attachments}
                />
              )}
            </div>
          </div>
        ))}
        {proposal && proposal !== last?.text && (
          <div className="rounded-lg bg-muted/50 p-3 text-sm wrap-anywhere">
            <ChatMarkdown
              text={proposal}
              cwd={thread.worktreePath ?? undefined}
              threadRef={scopeThreadRef(thread.environmentId, thread.id)}
              environmentId={thread.environmentId}
              parseRawHtml={false}
            />
          </div>
        )}
        {!projection && (
          <p className="text-xs text-muted-foreground">
            {Option.isSome(detail.error)
              ? gt`Could not load the conversation.`
              : gt`Loading conversation…`}
          </p>
        )}
      </div>
      {stage === "running" && (
        <p
          className="text-xs text-muted-foreground"
          role="status"
        >{gt`Working in the background`}</p>
      )}
      {stage === "attention" && (
        <div className="flex items-start gap-2 rounded-lg bg-warning-surface p-3 text-sm">
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="min-w-0 flex-1 space-y-2 wrap-anywhere">
            {requests?.userInputs.map((input) =>
              input.responseCapability !== "not_resumable" &&
              !thread.source.pendingRuntimeRequest?.userOnly ? (
                <BoardQuestions key={input.requestId} thread={thread} request={input} />
              ) : (
                <div key={input.requestId}>
                  {input.questions.map((question) => (
                    <p key={question.id}>{question.question}</p>
                  ))}
                </div>
              ),
            )}
            {requests?.approvals.map((approval) => (
              <ThreadApprovalCard
                key={approval.requestId}
                entry={{
                  thread: scopeThreadRef(thread.environmentId, thread.id),
                  title: thread.title,
                  approval,
                }}
              />
            ))}
            {thread.pendingSubagentRequest === "approval" && (
              <ChildThreadApprovals threadRef={scopeThreadRef(thread.environmentId, thread.id)} />
            )}
            {thread.source.pendingRuntimeRequest || thread.pendingSubagentRequest
              ? !requests ||
                thread.source.pendingRuntimeRequest?.userOnly ||
                (requests.approvals.length === 0 &&
                  requests.userInputs.length === 0 &&
                  thread.pendingSubagentRequest !== "approval") ||
                requests.userInputs.some((item) => item.responseCapability === "not_resumable")
                ? gt`Open the conversation to answer the pending request.`
                : null
              : thread.source.hasActionableProposedPlan
                ? gt`A plan is ready for your decision.`
                : thread.source.kanbanHasResult === false
                  ? gt`No result was returned. Check the conversation or send a follow-up.`
                  : thread.source.lastError ||
                    gt`Execution stopped. Review the latest update before continuing.`}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ThreadLink thread={thread} />
        {onAssign &&
          answer &&
          completed &&
          (thread.source.kanbanHasResult !== false || proposal) &&
          !thread.source.pendingRuntimeRequest && (
            <Button
              variant="outline"
              size="sm"
              disabled={transfer.some((_, i) => !transferUrls[i])}
              onClick={() =>
                onAssign(
                  [request && visibleBoardMessage(request.text), answer]
                    .filter(Boolean)
                    .join("\n\n"),
                  transfer.map((resource, i) => ({
                    name: resource.fileName,
                    url: transferUrls[i] ?? null,
                  })),
                )
              }
            >{gt`Turn into a task`}</Button>
          )}
      </div>
      {completed && children}
    </div>
  );
}

function imageResources(attachments: readonly ChatAttachment[]) {
  return attachments.flatMap((image) =>
    image.type === "image"
      ? [
          {
            _tag: "attachment" as const,
            attachmentId: image.id,
            fileName: image.name,
            mimeType: image.mimeType,
          },
        ]
      : [],
  );
}

export function StoredImages({
  environmentId,
  attachments,
}: {
  environmentId: EnvironmentId;
  attachments: readonly ChatAttachment[];
}) {
  const resources = imageResources(attachments);
  const urls = useAssetUrls(environmentId, resources);
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap gap-2 py-1">
      {resources.map((image, index) => {
        const url = urls[index];
        const active = expanded === image.attachmentId;
        return url ? (
          <button
            type="button"
            key={image.attachmentId}
            aria-expanded={active}
            className="max-w-full overflow-hidden rounded-lg border"
            onClick={() => setExpanded(active ? null : image.attachmentId)}
          >
            <img
              src={url}
              alt={image.fileName}
              className={
                active ? "max-h-[45dvh] max-w-full object-contain" : "size-16 object-cover"
              }
            />
          </button>
        ) : (
          <span key={image.attachmentId} className="text-xs text-muted-foreground">
            {image.fileName}
          </span>
        );
      })}
    </div>
  );
}
