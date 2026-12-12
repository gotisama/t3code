import { Link } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { derivePendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import type { EnvironmentId, MessengerBot, MessengerJob } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useGT } from "gt-react";
import { CircleAlertIcon, SquareIcon } from "lucide-react";

import { useThreadShell } from "../../state/entities";
import { useEnvironmentThread } from "../../state/threads";
import { buildThreadRouteParams } from "../../threadRoutes";
import { ChildThreadApprovals, ThreadApprovalCard } from "../chat/ChildThreadApprovals";
import { ThreadQuestions } from "../chat/ThreadQuestions";
import { Button } from "../ui/button";
import { Portrait } from "./Portrait";
import type { MessengerActions } from "./state";

export function useJobLabels() {
  const gt = useGT();
  return {
    queued: gt`Queued`,
    starting: gt`Connecting…`,
    running: gt`Working…`,
    stopping: gt`Stopping…`,
    consult: gt`Helping with a request`,
    summary: gt`Gathering replies…`,
    planning: gt`Dividing the work…`,
  };
}

function LiveUpdate({ job, environmentId }: { job: MessengerJob; environmentId: EnvironmentId }) {
  const gt = useGT();
  const ref = scopeThreadRef(environmentId, job.threadId);
  const thread = useThreadShell(ref);
  const detail = useEnvironmentThread(environmentId, job.threadId);
  const projection = Option.getOrNull(detail.data);
  if (!projection || !thread) return null;
  const own = projection.turnItems.filter((item) => item.runId === job.runId);
  const ids = new Set(own.flatMap((item) => ("requestId" in item ? [item.requestId] : [])));
  for (const node of projection.nodes)
    if (node.runId === job.runId && node.runtimeRequestId) ids.add(node.runtimeRequestId);
  const requests = derivePendingThreadRequests({
    turnItems: own,
    runtimeRequests: projection.runtimeRequests.filter((r) => ids.has(r.id)),
  });
  const current = projection.turnItems.findLast(
    (item) =>
      item.runId === job.runId &&
      item.type === "assistant_message" &&
      item.text &&
      item.phase !== "final_answer",
  );
  const text = current?.type === "assistant_message" ? current.text.split("<t3-handoff>")[0] : "";
  const pending = thread.source.pendingRuntimeRequest;
  const privateRequest =
    pending?.userOnly ||
    requests.userInputs.some((input) => input.responseCapability === "not_resumable");
  const needsHelp =
    (!!pending && ids.has(pending.id)) ||
    thread.pendingSubagentRequest ||
    requests.approvals.length + requests.userInputs.length > 0;
  if (!needsHelp)
    return text ? (
      <p className="mt-1 line-clamp-4 text-sm leading-6 whitespace-pre-wrap text-muted-foreground">
        {text}
      </p>
    ) : null;
  // These controls belong only to the signed-in user. Neither questions, credentials nor
  // approval payloads are appended to the room or included in a colleague's prompt.
  return (
    <div className="mt-2 space-y-2 rounded-xl border border-warning/20 bg-warning-surface p-3 text-sm">
      <div className="flex items-center gap-1.5 font-medium">
        <CircleAlertIcon className="size-4 text-warning" />
        {gt`Needs your response`}
      </div>
      {!privateRequest && (
        <>
          {requests.userInputs.map((input) => (
            <ThreadQuestions key={input.requestId} thread={thread} request={input} />
          ))}
          {requests.approvals.map((approval) => (
            <ThreadApprovalCard
              key={approval.requestId}
              entry={{ thread: ref, title: thread.title, approval }}
            />
          ))}
          {thread.pendingSubagentRequest === "approval" && <ChildThreadApprovals threadRef={ref} />}
        </>
      )}
      {(privateRequest || requests.approvals.length + requests.userInputs.length === 0) && (
        <Link
          to="/$environmentId/$threadId"
          params={buildThreadRouteParams(ref)}
          className="font-medium underline underline-offset-2"
        >
          {gt`Respond privately`}
        </Link>
      )}
    </div>
  );
}

export function Activity({
  environmentId,
  bots,
  jobs,
  actions,
}: {
  environmentId: EnvironmentId;
  bots: readonly MessengerBot[];
  jobs: readonly MessengerJob[];
  actions: MessengerActions;
}) {
  const gt = useGT();
  const labels = useJobLabels();
  if (jobs.length === 0) return null;
  const batches = new Map<string, MessengerJob[]>();
  for (const job of jobs) {
    const group = batches.get(job.originId) ?? [];
    group.push(job);
    batches.set(job.originId, group);
  }
  return (
    <div className="space-y-3" aria-live="polite">
      {[...batches].map(([key, batch]) => (
        <div key={key} className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1 space-y-3">
            {batch.map((job) => {
              const bot = bots.find((b) => b.id === job.botId);
              const waiting = (job.after ?? [])
                .filter((id) => batch.some((j) => j.botId === id))
                .map((id) => bots.find((b) => b.id === id)?.name)
                .join(" · ");
              return (
                <div key={job.id} className="flex gap-3">
                  <Portrait index={bot?.avatar ?? 7} className="size-8" />
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{bot?.name}</span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="size-1.5 rounded-full bg-info" />
                        {waiting
                          ? gt`Waiting for ${{ names: waiting }}`
                          : job.status === "running" && job.mode === "summary"
                            ? labels.summary
                            : job.status === "running" && job.candidates
                              ? labels.planning
                              : labels[job.status]}
                      </span>
                    </div>
                    {job.task && (
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{job.task}</p>
                    )}
                    {job.runId && <LiveUpdate job={job} environmentId={environmentId} />}
                  </div>
                </div>
              );
            })}
          </div>
          {actions.canWrite && (
            <Button
              size="sm"
              variant="ghost"
              disabled={actions.busy || batch.every((j) => j.status === "stopping")}
              onClick={() =>
                void actions.submit({
                  type: "stop",
                  roomId: batch[0]!.roomId,
                  originId: batch[0]!.originId,
                })
              }
            >
              <SquareIcon />
              {gt`Stop`}
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
