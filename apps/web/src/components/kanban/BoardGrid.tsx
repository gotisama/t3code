import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import * as Option from "effect/Option";
import { useGT } from "gt-react";
import {
  ArchiveIcon,
  LayersIcon,
  InboxIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleHelpIcon,
  CirclePlayIcon,
  ClipboardCheckIcon,
  PencilLineIcon,
  SaveIcon,
  FolderIcon,
  GitBranchIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { PullRequestCompactFilterMenu } from "../pullRequest/PullRequestCompactFilterMenu";
import {
  PULL_REQUEST_ROW_CLASS,
  PULL_REQUEST_PAGE_ROW_CLASS,
  PullRequestRowLines,
} from "../pullRequest/PullRequestListRow";
import { WorkspaceListGroup } from "../WorkspacePageContainer";
import { RelativeTime } from "../RelativeTime";
import { Separator } from "../ui/separator";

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

export type BoardFilter = BoardStage | "all" | "inbox";
export function BoardGrid({
  items,
  filter,
  onFilter,
  onOpen,
  search,
  projectFilter,
}: {
  items: readonly BoardItem[];
  filter: BoardFilter;
  onFilter: (filter: BoardFilter) => void;
  onOpen: (key: string) => void;
  search: ReactNode;
  projectFilter: ReactNode;
}) {
  const gt = useGT();
  const columns = useColumns();
  const groups: Record<BoardStage, BoardItem[]> = {
    todo: [],
    running: [],
    attention: [],
    review: [],
    done: [],
  };
  for (const item of items) groups[cardStage(item.thread)].push(item);
  const stages = boardStages.filter(
    (id) =>
      filter === "all" ||
      filter === id ||
      (filter === "inbox" && (id === "attention" || id === "review")),
  );
  const count = stages.reduce((n, id) => n + groups[id].length, 0);
  const options = [
    { value: "all" as const, label: `${gt`All tasks`} · ${items.length}`, Icon: LayersIcon },
    {
      value: "inbox" as const,
      label: `${gt`Needs you`} · ${groups.attention.length + groups.review.length}`,
      Icon: InboxIcon,
    },
    ...boardStages.map((id) => ({
      value: id,
      label: `${columns[id].label} · ${groups[id].length}`,
      Icon: columns[id].icon,
    })),
  ];
  // Read only the first visible result. List rows otherwise stay on shell data.
  const preview = items.find(({ thread }) => {
    const id = cardStage(thread);
    return stages.includes(id) && (id === "review" || id === "done");
  });
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div
          className={cn(
            "min-w-0 flex-1",
            projectFilter && "basis-full @lg/board:min-w-48 @lg/board:basis-0",
          )}
        >
          {search}
        </div>
        <PullRequestCompactFilterMenu<BoardFilter>
          label={gt`Task filters`}
          touch
          closeOnClick
          outlined
          className="max-w-[48%]"
          value={filter}
          options={options}
          onChange={onFilter}
        />
        {projectFilter && (
          <div className="min-w-0 flex-1 @lg/board:max-w-48 @lg/board:flex-none">
            {projectFilter}
          </div>
        )}
      </div>
      {!count ? (
        <div className="py-10 text-center text-sm text-muted-foreground" role="status">
          {filter === "all" || filter === "inbox"
            ? gt`No tasks match these filters.`
            : columns[filter].empty}
        </div>
      ) : (
        <div
          className={cn(
            "grid min-w-0 gap-5",
            filter === "all" && "@5xl/board:grid-cols-5 @5xl/board:gap-2",
            filter === "inbox" && "@5xl/board:grid-cols-2",
          )}
        >
          {stages.map((id) => {
            const { label, icon: Icon, tone, empty } = columns[id];
            const cards = groups[id];
            return (
              <section
                key={id}
                aria-label={label}
                className={cn("min-w-0", !cards.length && "hidden @5xl/board:block")}
              >
                <div className="flex items-center gap-2 px-3 pb-1 text-xs font-medium text-muted-foreground/70 phone:px-3.5 phone:pb-2 phone:text-sm phone:text-muted-foreground">
                  <Icon aria-hidden className={cn("size-3.5 shrink-0 phone:hidden", tone)} />
                  <h2 className="shrink-0">{label}</h2>
                  <span className="shrink-0 text-muted-foreground/70 tabular-nums phone:ml-auto phone:text-muted-foreground">
                    {cards.length}
                  </span>
                  <Separator className="min-w-2 flex-1 phone:hidden" />
                </div>
                {!cards.length && (
                  <p className="px-3 py-4 text-xs text-muted-foreground">{empty}</p>
                )}
                <WorkspaceListGroup>
                  {cards.map(({ thread, project }) => {
                    const issue =
                      thread.source.lastError ||
                      (thread.source.pendingRuntimeRequest
                        ? thread.source.pendingRuntimeRequest.kind === "user_input"
                          ? gt`Needs your input`
                          : gt`Needs approval`
                        : thread.source.kanbanHasResult === false
                          ? gt`No result was returned. Check the conversation or send a follow-up.`
                          : null);
                    return (
                      <button
                        key={cardKey(thread)}
                        type="button"
                        data-board-card={id}
                        onClick={() => onOpen(cardKey(thread))}
                        className={cn(
                          PULL_REQUEST_ROW_CLASS,
                          PULL_REQUEST_PAGE_ROW_CLASS,
                          "items-start hover:bg-accent/60 active:bg-accent phone:gap-2.5 phone:rounded-none phone:px-3.5 phone:py-3.5",
                        )}
                      >
                        <Icon
                          aria-hidden
                          className={cn("mt-0.5 size-4 shrink-0 phone:mt-0 phone:size-5", tone)}
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-1 phone:gap-1.5">
                          <PullRequestRowLines
                            number={null}
                            title={thread.title}
                            className="phone:flex phone:flex-col-reverse phone:gap-1.5"
                            titleClassName="line-clamp-2 whitespace-normal wrap-anywhere phone:text-mobile-body phone:font-medium phone:break-keep"
                            metaClassName="@container/task-meta phone:text-mobile-label"
                            updatedAt={thread.updatedAt}
                            meta={
                              <>
                                {thread.worktreePath ? (
                                  <GitBranchIcon className="size-3 shrink-0" />
                                ) : (
                                  <FolderIcon className="size-3 shrink-0" />
                                )}
                                <span className="truncate">
                                  {project?.title ?? thread.projectId}
                                </span>
                                <span className="hidden min-w-0 truncate @min-[17rem]/task-meta:block phone:hidden!">
                                  {thread.modelSelection.model}
                                </span>
                              </>
                            }
                          />
                          {issue ? (
                            <span className="line-clamp-2 text-sm leading-relaxed wrap-anywhere text-warning">
                              {issue}
                            </span>
                          ) : (
                            preview?.thread === thread && <ResultExcerpt thread={thread} />
                          )}
                          <span className="hidden truncate text-mobile-label text-muted-foreground phone:block">
                            {thread.modelSelection.model}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </WorkspaceListGroup>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function ResultExcerpt({ thread }: { thread: EnvironmentThreadShell }) {
  const detail = useEnvironmentThread(thread.environmentId, thread.id);
  const data = Option.getOrNull(detail.data);
  const message = data?.messages.findLast(
    (m) =>
      m.runId === thread.source.latestRunId &&
      m.role === "assistant" &&
      !m.streaming &&
      m.text.trim(),
  );
  const text = message?.text
    .slice(0, 360)
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*\x60]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text ? (
    <span className="line-clamp-3 text-sm leading-relaxed wrap-anywhere text-muted-foreground phone:text-foreground/80">
      {text}
    </span>
  ) : null;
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
  const [archiving, setArchiving] = useState(false);
  const images = useBoardImages(actions.busy);
  const blocked = actions.busy || !allowed || !project || images.loading;
  const canReply =
    stage === "review" ||
    (stage === "attention" &&
      !thread.source.pendingRuntimeRequest &&
      !thread.pendingSubagentRequest &&
      !thread.source.activeRunId &&
      !thread.source.hasActionableProposedPlan);
  async function change(action: "accept" | "reopen" | "remove" | "archive") {
    if (await actions.change(thread, action)) {
      if (action === "accept") toastManager.add({ type: "success", title: gt`Task accepted` });
      close();
    }
  }
  async function send() {
    const text = feedback.trim();
    if (text && (await actions.send(thread, text, images.images))) close();
  }
  const context = (
    <details className="border-t pt-3 text-xs text-muted-foreground phone:text-sm">
      <summary className="cursor-pointer py-1 font-medium phone:py-2.5">{gt`Task details`}</summary>
      <div className="mt-2 grid gap-2">
        <div className="flex items-start gap-1.5">
          <FolderIcon className="mt-0.5 size-3.5 shrink-0" />
          <span dir="auto" className="min-w-0 wrap-anywhere">
            {thread.worktreePath ?? project?.workspaceRoot ?? gt`Project unavailable`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {stage === "todo" &&
            (archiving ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!allowed || actions.busy}
                  onClick={() => void change("archive")}
                >{gt`Archive thread`}</Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setArchiving(false)}
                >{gt`Cancel`}</Button>
              </>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                disabled={!allowed || actions.busy}
                onClick={() => setArchiving(true)}
              >
                <ArchiveIcon />
                {gt`Archive`}
              </Button>
            ))}
          {!archiving && (
            <Button
              variant="ghost"
              size="sm"
              disabled={!allowed || actions.busy}
              onClick={() => void change("remove")}
            >{gt`Move back to sidebar`}</Button>
          )}
        </div>
      </div>
    </details>
  );
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !actions.busy) close();
      }}
    >
      <SheetPopup size="reading" backOnPhone>
        <SheetHeader>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground phone:h-14 phone:pl-9 phone:text-mobile-body phone:text-foreground">
            <column.icon className={cn("size-4", column.tone)} />
            {column.label}
            <span aria-hidden className="phone:hidden">
              ·
            </span>
            <span className="phone:ml-auto phone:text-mobile-label phone:text-muted-foreground">
              <RelativeTime timestamp={thread.updatedAt} />
            </span>
          </div>
          <SheetTitle>
            <span className="line-clamp-2 text-balance wrap-anywhere phone:break-keep">
              {thread.title}
            </span>
          </SheetTitle>
          <SheetDescription>
            <span className="block truncate">
              {project?.title ?? gt`Project unavailable`} · {thread.modelSelection.model}
            </span>
          </SheetDescription>
        </SheetHeader>
        {!allowed && (
          <p role="status" className="px-6 pb-3 text-xs text-muted-foreground">
            {problem}
          </p>
        )}
        {stage === "todo" ? (
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 pb-6 phone:px-4">
            {project && (
              <DraftDispatch project={project} thread={thread} actions={actions} close={close} />
            )}
            {context}
          </div>
        ) : (
          <BoardConversation thread={thread} context={context}>
            {stage === "review" && !reviewing && (
              <div className="grid shrink-0 gap-2 border-t bg-popover px-5 pt-3 pb-4 phone:bg-background phone:px-4 phone:pb-3">
                <p className="text-xs text-muted-foreground">{gt`Accepting records your decision. It does not merge or push code.`}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="lg-touch"
                    variant="outline"
                    disabled={blocked}
                    onClick={() => setReviewing(true)}
                  >{gt`Send back for changes`}</Button>
                  <Button size="lg-touch" disabled={blocked} onClick={() => void change("accept")}>
                    <ClipboardCheckIcon />
                    {gt`Accept result`}
                  </Button>
                </div>
              </div>
            )}
          </BoardConversation>
        )}
        {canReply && (reviewing || stage === "attention") && (
          <div className="grid max-h-[50dvh] shrink-0 gap-2 overflow-auto border-t px-5 pt-3 pb-4 phone:max-h-[60dvh] phone:px-4">
            <Textarea
              placeholder={gt`What should change?`}
              aria-label={gt`Feedback`}
              value={feedback}
              disabled={blocked}
              onChange={(event) => setFeedback(event.target.value)}
              onPaste={(event) => {
                if (event.clipboardData.files.length) {
                  event.preventDefault();
                  void images.attach(event.clipboardData.files);
                }
              }}
            />
            {images.thumbnails}
            <div className="flex flex-wrap items-center justify-end gap-2 phone:gap-1">
              {images.attachButton}
              {reviewing && (
                <Button
                  size="sm-touch"
                  variant="ghost"
                  onClick={() => setReviewing(false)}
                >{gt`Cancel`}</Button>
              )}
              <Button
                size="sm-touch"
                disabled={blocked || !feedback.trim()}
                onClick={() => void send()}
              >{gt`Continue in this task`}</Button>
            </div>
          </div>
        )}
        {stage === "done" && (
          <div className="grid border-t px-5 pt-3 pb-4">
            <Button
              variant="outline"
              size="lg-touch"
              disabled={blocked}
              onClick={() => void change("reopen")}
            >{gt`Reopen task`}</Button>
          </div>
        )}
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
  const { model, allowed, picker, problem } = useBoardModel(project, thread);
  const { canEditDraft } = useBoardAccess(thread.environmentId);
  const [edit, setEdit] = useState<{ original: string; title: string; text: string } | null>(null);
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
  const changedElsewhere = edit && (edit.original !== text || edit.title !== thread.title);
  const save = async () => {
    if (!edit || changedElsewhere || !edit.text.trim() || !canEditDraft) return;
    if (await actions.edit(thread, edit.original, edit.text.trim())) {
      toastManager.add({ type: "success", title: gt`Changes saved` });
      close();
    }
  };
  return (
    <>
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">{gt`Task description`}</h3>
          {!edit && canEditDraft && (
            <Button
              variant="ghost"
              size="sm"
              disabled={actions.busy}
              onClick={() => setEdit({ original: text, title: thread.title, text })}
            >
              <PencilLineIcon />
              {gt`Edit task`}
            </Button>
          )}
        </div>
        {edit ? (
          <>
            <Textarea
              rows={5}
              aria-label={gt`Task description`}
              value={edit.text}
              disabled={!canEditDraft || actions.busy}
              onChange={(event) => setEdit({ ...edit, text: event.target.value })}
            />
            {changedElsewhere && (
              <p
                role="alert"
                className="text-sm text-warning"
              >{gt`This task changed on another device. Copy your changes before reopening it.`}</p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="ghost"
                disabled={actions.busy}
                onClick={() => setEdit(null)}
              >{gt`Cancel`}</Button>
              <Button
                disabled={
                  !canEditDraft ||
                  actions.busy ||
                  !!changedElsewhere ||
                  !edit.text.trim() ||
                  edit.text.trim() === text
                }
                onClick={() => void save()}
              >
                <SaveIcon />
                {gt`Save changes`}
              </Button>
            </div>
          </>
        ) : (
          <p
            dir="auto"
            className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere phone:text-mobile-body"
          >
            {text}
          </p>
        )}
        {attached.length > 0 && (
          <StoredImages environmentId={thread.environmentId} attachments={attached} />
        )}
      </div>
      {!edit && (
        <div className="grid gap-3 border-t pt-4">
          <div className="grid gap-1">
            <span className="text-sm font-medium">{gt`Target project`}</span>
            <span dir="auto" className="text-xs leading-5 wrap-anywhere text-muted-foreground">
              {thread.worktreePath ?? project.workspaceRoot}
            </span>
          </div>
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
          </div>
          {problem && (
            <p role="status" className="text-xs text-muted-foreground">
              {problem}
            </p>
          )}
          <Button
            size="lg-touch"
            disabled={!model || !allowed || actions.busy || images.loading || !!problem}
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
      )}
    </>
  );
}
