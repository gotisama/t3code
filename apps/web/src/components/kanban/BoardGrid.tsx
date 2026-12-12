import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import * as Option from "effect/Option";
import { useGT } from "gt-react";
import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleHelpIcon,
  CirclePlayIcon,
  ClipboardCheckIcon,
  FolderIcon,
  GitBranchIcon,
} from "lucide-react";
import { useState } from "react";

import { cardStage, boardStages, type BoardStage, type BoardItem } from "../../kanban";
import { cn } from "../../lib/utils";
import { useEnvironmentThread } from "../../state/threads";
import { Button } from "../ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { BoardConversation, StoredImages } from "./BoardConversation";
import { useBoardImages, useBoardModel } from "./BoardFields";
import { useBoardAccess, type BoardActions } from "./useBoardActions";

export const cardKey = (thread: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

function useColumns() {
  const gt = useGT();
  return {
    todo: {
      label: gt`To do`,
      icon: CircleDashedIcon,
      tone: "text-muted-foreground",
      empty: gt`No tasks waiting`,
    },
    running: {
      label: gt`In progress`,
      icon: CirclePlayIcon,
      tone: "text-info",
      empty: gt`No active tasks`,
    },
    attention: {
      label: gt`Follow-up needed`,
      icon: CircleHelpIcon,
      tone: "text-warning",
      empty: gt`No decisions needed`,
    },
    review: {
      label: gt`Awaiting acceptance`,
      icon: ClipboardCheckIcon,
      tone: "text-primary",
      empty: gt`Nothing to review`,
    },
    done: {
      label: gt`Reviewed and accepted`,
      icon: CircleCheckIcon,
      tone: "text-success",
      empty: gt`No accepted tasks`,
    },
  };
}

export function BoardGrid({
  items,
  focus,
  onOpen,
}: {
  items: readonly BoardItem[];
  focus: boolean;
  onOpen: (key: string) => void;
}) {
  const gt = useGT();
  const columns = useColumns();
  const [tab, setTab] = useState<BoardStage | null>(null);
  const groups: Record<BoardStage, BoardItem[]> = {
    todo: [],
    running: [],
    attention: [],
    review: [],
    done: [],
  };
  for (const item of items) groups[cardStage(item.thread)].push(item);
  const stages = focus ? (["attention", "review"] as const) : boardStages;
  const selected =
    stages.find((id) => id === tab) ?? stages.find((id) => groups[id].length) ?? stages[0];
  return (
    <div className="min-h-0 flex-1">
      <div className="flex gap-1 overflow-x-auto pb-2 @3xl:hidden">
        {stages.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={selected === id}
            onClick={() => setTab(id)}
            className={cn(
              "shrink-0 rounded-md px-2.5 py-2 text-xs font-medium",
              selected === id
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-accent",
            )}
          >
            {columns[id].label} <span className="tabular-nums">{groups[id].length}</span>
          </button>
        ))}
      </div>
      <div className={cn("grid gap-3", focus ? "@3xl:grid-cols-2" : "@3xl:grid-cols-5")}>
        {stages.map((id) => {
          const { label, icon: Icon, tone, empty } = columns[id];
          const cards = groups[id];
          return (
            <section
              key={id}
              aria-label={label}
              className={cn(
                "min-h-52 min-w-0 rounded-xl bg-muted/45 p-2",
                selected !== id && "hidden @3xl:block",
              )}
            >
              <h2 className="mb-2 flex items-center gap-2 px-1 py-1.5 text-xs font-semibold">
                <Icon className={cn("size-4 shrink-0", tone)} />
                {label}
                <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
                  {cards.length}
                </span>
              </h2>
              {!cards.length && (
                <p className="rounded-lg border border-dashed border-border/75 px-1 py-6 text-center text-xs text-muted-foreground">
                  {empty}
                </p>
              )}
              <div className="flex flex-col gap-2">
                {cards.map(({ thread, project }) => {
                  const snippet =
                    thread.source.lastError ||
                    (thread.source.pendingRuntimeRequest
                      ? thread.source.pendingRuntimeRequest.kind !== "user_input"
                        ? gt`Needs approval`
                        : gt`Needs your input`
                      : null) ||
                    (thread.source.kanbanHasResult === false
                      ? gt`No result was returned. Check the conversation or send a follow-up.`
                      : null) ||
                    (thread.source.latestVisibleMessage?.role === "assistant"
                      ? thread.source.latestVisibleMessage.text
                      : null);
                  return (
                    <button
                      key={cardKey(thread)}
                      type="button"
                      onClick={() => onOpen(cardKey(thread))}
                      className="group flex w-full min-w-0 flex-col gap-2 rounded-lg border border-border/70 bg-background p-3 text-left shadow-xs transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className="line-clamp-3 text-sm leading-5 font-medium wrap-anywhere">
                        {thread.title}
                      </span>
                      {snippet && (
                        <span className="line-clamp-3 text-xs leading-5 wrap-anywhere text-muted-foreground">
                          {snippet}
                        </span>
                      )}
                      <span className="flex w-full min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        {thread.worktreePath ? (
                          <GitBranchIcon className="size-3.5 shrink-0" />
                        ) : (
                          <FolderIcon className="size-3.5 shrink-0" />
                        )}
                        <span className="truncate">{project?.title ?? thread.projectId}</span>
                      </span>
                      <span className="max-w-full self-start truncate rounded bg-muted px-1.5 py-0.5 text-2xs text-secondary-label">
                        {thread.modelSelection.model}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function TaskSheet({
  item,
  actions,
  close,
}: {
  item: BoardItem;
  actions: BoardActions;
  close: () => void;
}) {
  const gt = useGT();
  const { thread, project } = item;
  const stage = cardStage(thread);
  const column = useColumns()[stage];
  const { allowed, problem } = useBoardAccess(thread.environmentId);
  const [feedback, setFeedback] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const images = useBoardImages(actions.busy);
  const blocked = actions.busy || !allowed || !project || images.loading;
  const canReply =
    stage === "review" ||
    (stage === "attention" &&
      !thread.source.pendingRuntimeRequest &&
      !thread.pendingSubagentRequest &&
      !thread.source.activeRunId &&
      !thread.source.hasActionableProposedPlan);
  async function change(action: "accept" | "reopen" | "remove") {
    if (await actions.change(thread, action)) {
      if (action === "accept") toastManager.add({ type: "success", title: gt`Task accepted` });
      close();
    }
  }
  async function send() {
    const text = feedback.trim();
    if (text && (await actions.send(thread, text, images.images))) close();
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !actions.busy) close();
      }}
    >
      <SheetPopup>
        <SheetHeader>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium">
            <column.icon className={cn("size-4", column.tone)} />
            {column.label}
          </div>
          <SheetTitle>
            <span className="line-clamp-3 wrap-anywhere">{thread.title}</span>
          </SheetTitle>
          <SheetDescription>
            {project?.title} · {thread.modelSelection.model}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-5 pb-5">
          <div className="rounded-lg bg-muted/60 p-3 text-xs wrap-anywhere text-secondary-label">
            {thread.worktreePath ?? project?.workspaceRoot ?? gt`Project unavailable`}
          </div>
          {stage === "todo" ? (
            project && (
              <DraftDispatch project={project} thread={thread} actions={actions} close={close} />
            )
          ) : (
            <BoardConversation thread={thread}>
              {stage === "review" && !reviewing && (
                <div className="grid gap-2 rounded-xl border border-info/20 bg-info/5 p-3">
                  <p className="text-xs text-secondary-label">{gt`Accepting records your decision. It does not merge or push code.`}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={blocked} onClick={() => void change("accept")}>
                      <ClipboardCheckIcon />
                      {gt`Accept result`}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={blocked}
                      onClick={() => setReviewing(true)}
                    >{gt`Send back for changes`}</Button>
                  </div>
                </div>
              )}
            </BoardConversation>
          )}
          {canReply && (reviewing || stage === "attention") && (
            <div className="grid gap-2">
              <Textarea
                placeholder={gt`What should change?`}
                aria-label={gt`Feedback`}
                value={feedback}
                disabled={blocked}
                onChange={(event) => setFeedback(event.target.value)}
              />
              {images.thumbnails}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {images.attachButton}
                {reviewing && (
                  <Button variant="ghost" onClick={() => setReviewing(false)}>{gt`Cancel`}</Button>
                )}
                <Button
                  disabled={blocked || !feedback.trim()}
                  onClick={() => void send()}
                >{gt`Continue in this task`}</Button>
              </div>
            </div>
          )}
          {stage === "done" && (
            <Button
              variant="outline"
              disabled={blocked}
              onClick={() => void change("reopen")}
            >{gt`Reopen task`}</Button>
          )}
          {!allowed && <p className="text-xs text-muted-foreground">{problem}</p>}
          <div className="mt-auto border-t pt-3">
            <Button
              variant="ghost"
              size="sm"
              disabled={!allowed || actions.busy}
              onClick={() => void change("remove")}
            >{gt`Move back to sidebar`}</Button>
          </div>
        </div>
      </SheetPopup>
    </Sheet>
  );
}

function DraftDispatch({
  project,
  thread,
  actions,
  close,
}: {
  project: EnvironmentProject;
  thread: EnvironmentThreadShell;
  actions: BoardActions;
  close: () => void;
}) {
  const gt = useGT();
  const { model, allowed, picker } = useBoardModel(project, thread);
  const [worktree, setWorktree] = useState(project.defaultThreadEnvMode === "worktree");
  const detail = useEnvironmentThread(thread.environmentId, thread.id);
  const projection = Option.getOrNull(detail.data);
  const images = useBoardImages(actions.busy);
  if (!projection)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {Option.isSome(detail.error)
          ? gt`Could not load the conversation.`
          : gt`Loading conversation…`}
      </p>
    );
  const brief = projection.thread.kanbanBrief;
  const text = brief?.text ?? thread.title;
  const attached = brief?.attachments ?? [];
  return (
    <>
      <div className="whitespace-pre-wrap text-sm wrap-anywhere">{text}</div>
      {attached.length > 0 && (
        <StoredImages environmentId={thread.environmentId} attachments={attached} />
      )}
      {images.thumbnails}
      <div className="flex flex-wrap items-center gap-2">
        {images.attachButton}
        <div className="min-w-0 max-w-full">{picker}</div>
        {!thread.worktreePath && (
          <Label>
            <Switch
              checked={worktree}
              onCheckedChange={setWorktree}
              disabled={!allowed || actions.busy}
            />
            <GitBranchIcon className="size-3.5" />
            {gt`Worktree`}
          </Label>
        )}
        <Button
          className="ml-auto"
          disabled={!model || !allowed || actions.busy || images.loading}
          onClick={async () => {
            if (
              model &&
              (await actions.send(thread, text, [...attached, ...images.images], model, {
                project,
                worktree,
              }))
            )
              close();
          }}
        >{gt`Dispatch task`}</Button>
      </div>
    </>
  );
}
