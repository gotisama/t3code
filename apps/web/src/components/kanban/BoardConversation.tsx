import { Link } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { derivePendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import * as Option from "effect/Option";
import { useGT } from "gt-react";
import { ArrowUpRightIcon, CircleAlertIcon, FileTextIcon } from "lucide-react";
import { type ReactNode } from "react";

import { StoredImages } from "../chat/StoredImages";
export { StoredImages } from "../chat/StoredImages";
import { cardStage } from "../../kanban";
import { useEnvironmentThread } from "../../state/threads";
import { buildThreadRouteParams } from "../../threadRoutes";
import ChatMarkdown from "../ChatMarkdown";
import { MessageCopyButton } from "../chat/MessageCopyButton";
import { shouldPreserveAssistantLineBreaks } from "@t3tools/shared/assistantInsights";
import { MESSAGE_HEADING_LEVEL } from "../chat/TimelineRowParts";
import * as DateTime from "effect/DateTime";
import { ThreadApprovalCard, ChildThreadApprovals } from "../chat/ChildThreadApprovals";
import { ThreadQuestions } from "../chat/ThreadQuestions";

export function ThreadLink({ thread }: { thread: EnvironmentThreadShell }) {
  const gt = useGT();
  return (
    <Link
      to="/$environmentId/$threadId"
      params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium phone:min-h-11 phone:text-sm text-muted-foreground hover:text-foreground hover:underline"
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
  children,
  context,
}: {
  context: ReactNode;
  children?: ReactNode;
  thread: EnvironmentThreadShell;
}) {
  const gt = useGT();
  const detail = useEnvironmentThread(thread.environmentId, thread.id);
  const projection = Option.getOrNull(detail.data);
  const messages =
    projection?.messages.filter(
      (m) =>
        (m.role === "assistant" || m.role === "user") &&
        (m.text.trim() || m.attachments.length > 0),
    ) ?? [];
  const runId = thread.source.latestRunId;
  const run = projection?.runs.find((item) => item.id === runId);
  const stage = cardStage(thread);
  const finalItem = projection?.turnItems.findLast(
    (item) =>
      item.type === "assistant_message" &&
      item.runId === runId &&
      !item.streaming &&
      item.delivery !== "async" &&
      (!item.phase || item.phase === "final_answer"),
  );
  const last =
    finalItem?.type === "assistant_message"
      ? messages.find(
          (m) => m.id === finalItem.messageId && m.runId === runId && m.role === "assistant",
        )
      : messages.findLast((m) => m.role === "assistant" && m.runId === runId);
  const plan = projection?.turnItems.findLast(
    (item) => item.type === "proposed_plan" && item.runId === runId,
  );
  const proposal = plan?.type === "proposed_plan" && !plan.streaming ? plan.markdown.trim() : "";
  const completed =
    thread.source.status === "completed" &&
    run?.status === "completed" &&
    !!last &&
    !last.streaming &&
    thread.source.kanbanHasResult !== false;
  const requests = projection && derivePendingThreadRequests(projection);
  const history = messages.filter((m) => m !== last);
  const checkpoints =
    projection?.checkpoints.filter(
      (check) =>
        check.runId === runId &&
        check.status === "ready" &&
        !check.conversationOnly &&
        !!(check.filesTotal?.count ?? check.files.length),
    ) ?? [];
  const commands =
    projection?.turnItems.filter(
      (item) => item.type === "command_execution" && item.runId === runId,
    ) ?? [];
  const started = run?.startedAt;
  const finished = run?.completedAt;
  const seconds =
    started && finished
      ? Math.max(
          0,
          Math.round((DateTime.toEpochMillis(finished) - DateTime.toEpochMillis(started)) / 1000),
        )
      : null;
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const cwd = thread.worktreePath ?? undefined;
  function body(message: (typeof messages)[number]) {
    return (
      <div dir="auto" className="min-w-0 text-sm wrap-anywhere phone:text-mobile-body">
        {message.role === "assistant" ? (
          <ChatMarkdown
            className="phone:text-mobile-body"
            text={message.text}
            cwd={cwd}
            threadRef={threadRef}
            environmentId={thread.environmentId}
            isStreaming={message.streaming}
            lineBreaks={shouldPreserveAssistantLineBreaks(message.text)}
            headingLevelOffset={MESSAGE_HEADING_LEVEL}
            parseRawHtml={false}
            previewMarkdownFences
          />
        ) : (
          <p className="leading-relaxed whitespace-pre-wrap">{message.text}</p>
        )}
        {message.attachments.length > 0 && (
          <StoredImages environmentId={thread.environmentId} attachments={message.attachments} />
        )}
      </div>
    );
  }
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-6 pb-6 *:shrink-0 phone:px-4">
        {!projection && (
          <p className="text-sm text-muted-foreground" role="status">
            {Option.isSome(detail.error)
              ? gt`Could not load the conversation.`
              : gt`Loading conversation…`}
          </p>
        )}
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
                  <ThreadQuestions key={input.requestId} thread={thread} request={input} />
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
        {last && (
          <section aria-label={gt`Latest exchange`} className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground phone:text-mobile-label">
              <h3 className="font-medium phone:text-base phone:text-foreground">
                {completed ? gt`Result` : gt`Latest update`}
              </h3>
              {seconds !== null && (
                <span className="tabular-nums">{gt`${{ seconds }}s elapsed`}</span>
              )}
              {last.text && (
                <MessageCopyButton text={last.text} variant="ghost" size="icon-xs-touch" />
              )}
            </div>
            {body(last)}
          </section>
        )}
        {proposal && proposal !== last?.text && (
          <ChatMarkdown
            className="phone:text-mobile-body"
            text={proposal}
            cwd={cwd}
            threadRef={threadRef}
            environmentId={thread.environmentId}
            parseRawHtml={false}
          />
        )}
        {checkpoints.map((check) => (
          <details key={check.id} className="border-t pt-3 text-sm">
            <summary className="cursor-pointer font-medium phone:py-2 phone:text-base">
              {gt`Changed files`} · {check.filesTotal?.count ?? check.files.length}
            </summary>
            <ul className="mt-2 grid gap-2 text-xs">
              {check.files.map((file) => (
                <li key={file.path} className="flex min-w-0 items-start gap-2">
                  <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 font-mono wrap-anywhere">{file.path}</span>
                  <span className="text-success">+{file.additions}</span>
                  <span className="text-destructive">−{file.deletions}</span>
                </li>
              ))}
              {check.filesTotal && check.filesTotal.count > check.files.length && (
                <li>
                  <ThreadLink thread={thread} />
                </li>
              )}
            </ul>
          </details>
        ))}
        {commands.length > 0 && (
          <details className="border-t pt-3 text-sm">
            <summary className="cursor-pointer font-medium phone:py-2 phone:text-base">
              {gt`Commands`} · {commands.length}
            </summary>
            <ul className="mt-2 grid gap-2 text-xs">
              {commands.slice(-10).map(
                (item) =>
                  item.type === "command_execution" && (
                    <li key={item.id} className="flex min-w-0 items-start gap-2">
                      <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere text-muted-foreground">
                        {item.title}
                      </span>
                      {item.exitCode !== undefined && (
                        <span
                          className={item.exitCode === 0 ? "text-success" : "text-destructive"}
                        >{gt`Exit ${{ code: item.exitCode }}`}</span>
                      )}
                    </li>
                  ),
              )}
            </ul>
          </details>
        )}
        {!!history.length && (
          <details className="border-t pt-3 text-sm">
            <summary className="cursor-pointer py-1 font-medium phone:py-2 phone:text-base">
              {history.length === 1 && history[0]?.role === "user"
                ? gt`Task description`
                : gt`Earlier messages`}
            </summary>
            <div className="mt-3 grid min-w-0 gap-4">
              {history.slice(-24).map((message) => (
                <div
                  key={message.id}
                  className={
                    message.role === "user"
                      ? "ml-auto min-w-0 max-w-[80%] rounded-2xl bg-message p-3 text-message-foreground"
                      : "relative min-w-0 px-1 py-0.5"
                  }
                >
                  {body(message)}
                </div>
              ))}
            </div>
          </details>
        )}
        <ThreadLink thread={thread} />
        {context}
      </div>
      {completed && children}
    </>
  );
}
