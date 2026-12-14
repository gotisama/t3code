import { createFileRoute, useRouter } from "@tanstack/react-router";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { MessagesSquareIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { useRef, useState } from "react";

import { BoardComposer } from "../components/kanban/BoardComposer";
import { ProjectPicker, projectKey } from "../components/kanban/BoardFields";
import { BoardGrid, cardKey, TaskSheet, type BoardFilter } from "../components/kanban/BoardGrid";
import {
  useBoardActions,
  useBoardAccess,
  type BoardActions,
} from "../components/kanban/useBoardActions";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { SidebarInset } from "../components/ui/sidebar";
import { Switch } from "../components/ui/switch";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { isBoardTask, isController, isMessengerThread, useShowKanbanThreads } from "../kanban";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../components/WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "../components/WorkspacePageContainer";
import { PullRequestSearchInput } from "../components/pullRequest/PullRequestListFilters";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useProjects, useThreadShells } from "../state/entities";

type BoardSearch = { task?: string; compose?: boolean };
export const Route = createFileRoute("/_chat/kanban")({
  validateSearch: (raw: Record<string, unknown>): BoardSearch =>
    typeof raw.task === "string" && raw.task.length > 0 && raw.task.length <= 512
      ? { task: raw.task }
      : raw.compose === true || raw.compose === "true"
        ? { compose: true }
        : {},
  component: KanbanPage,
});

function KanbanPage() {
  const gt = useGT();
  const projects = useProjects().filter((p) => !p.archivedAt && !p.isScratch);
  const threads = useThreadShells().filter(
    (t) => !t.archivedAt && !t.source.deletedAt && !t.lineage.parentThreadId,
  );
  const [targetKey, setTargetKey] = useLocalStorage("t3code.kanban.target", "", Schema.String);
  const [showThreads, setShowThreads] = useShowKanbanThreads();
  const router = useRouter();
  const navigate = Route.useNavigate();
  const { task: selected, compose } = Route.useSearch();
  const openedHere = useRef(false);
  function openPage(search: BoardSearch) {
    openedHere.current = true;
    void navigate({ search });
  }
  function closePage() {
    if (openedHere.current && router.history.canGoBack()) {
      openedHere.current = false;
      router.history.back();
    } else void navigate({ search: {}, replace: true });
  }
  const [query, setQuery] = useState("");
  const [draftProject, setDraftProject] = useState<string | null>(null);
  const [stage, setStage] = useState<BoardFilter>("all");
  const actions = useBoardActions();
  const projectByKey = new Map(projects.map((project) => [projectKey(project), project]));
  const target = projectByKey.get(targetKey) ?? null;
  const tasks = threads.filter(isBoardTask).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const items = tasks.map((thread) => ({
    thread,
    project:
      projectByKey.get(projectKey({ environmentId: thread.environmentId, id: thread.projectId })) ??
      null,
  }));
  const keyword = query.trim().toLowerCase();
  const filtered = items.filter(
    ({ thread, project }) =>
      (!target || target === project) &&
      (!keyword ||
        [thread.title, project?.title, thread.modelSelection.model].some((value) =>
          value?.toLowerCase().includes(keyword),
        )),
  );
  const draftTarget =
    draftProject === null
      ? (target ?? (!targetKey && projects.length === 1 ? projects[0]! : null))
      : (projectByKey.get(draftProject) ?? null);
  const current = items.find((item) => cardKey(item.thread) === selected);
  function pick(project: EnvironmentProject | null) {
    setTargetKey(project ? projectKey(project) : "");
    setStage("all");
  }
  return (
    <SidebarInset
      {...workspaceAreaProps("kanban", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader
        touch
        electron={isElectron}
        className="relative bg-background phone:gap-1"
      >
        <WorkspaceBreadcrumb ariaLabel={gt`Task board`}>
          <WorkspaceBreadcrumbItem current>
            <h1 className="truncate phone:text-mobile-title">{gt`Task board`}</h1>
          </WorkspaceBreadcrumbItem>
        </WorkspaceBreadcrumb>
        <div className="min-w-0 flex-1" />
        <div
          className="flex items-center gap-1 [-webkit-app-region:no-drag]"
          data-workspace-titlebar-controls
        >
          <Button
            variant="ghost"
            size="sm-touch"
            aria-label={gt`New task`}
            onClick={() => openPage({ compose: true })}
          >
            <PlusIcon className="size-4 phone:size-6" />
            <span className="phone:hidden">{gt`New task`}</span>
          </Button>
          <Popover>
            <PopoverTrigger
              render={<Button size="icon-touch" variant="ghost" aria-label={gt`Board settings`} />}
            >
              <SlidersHorizontalIcon />
            </PopoverTrigger>
            <PopoverPopup align="end" width="md">
              <Label className="flex items-center justify-between">
                {gt`Show board threads in sidebar`}
                <Switch checked={showThreads} onCheckedChange={setShowThreads} />
              </Label>
              <div className="mt-3 border-t pt-3">
                <AdoptChat threads={threads} target={target} actions={actions} />
              </div>
            </PopoverPopup>
          </Popover>
        </div>
      </WorkspacePageHeader>
      <div className="@container/board topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <WorkspacePageContainer
          width="expanded"
          className="min-h-full gap-4 phone:gap-5 phone:px-3.5 phone:pt-2 phone:pb-safe-gutter"
        >
          <BoardGrid
            items={filtered}
            filter={stage}
            onFilter={setStage}
            onOpen={(task) => openPage({ task })}
            search={
              <PullRequestSearchInput
                touch
                label={gt`Search by task, project or model`}
                placeholder={gt`Search tasks`}
                value={query}
                onChange={setQuery}
                onSubmit={setQuery}
              />
            }
            projectFilter={
              projects.length > 1 || targetKey ? (
                <ProjectPicker
                  projects={projects}
                  allowAll
                  selected={target}
                  onPick={pick}
                  disabled={actions.busy}
                />
              ) : null
            }
          />
        </WorkspacePageContainer>
      </div>
      <BoardComposer
        open={compose === true}
        onClose={closePage}
        target={draftTarget}
        projects={projects}
        actions={actions}
        onPick={(p) => setDraftProject(p ? projectKey(p) : "")}
        onCreated={() => {
          closePage();
          setDraftProject(null);
          setQuery("");
          if (target && draftTarget !== target) pick(draftTarget);
          setStage("all");
        }}
      />
      {current && (
        <TaskSheet
          key={`${cardKey(current.thread)}:${current.thread.source.latestRunId ?? ""}`}
          item={current}
          actions={actions}
          close={closePage}
        />
      )}
    </SidebarInset>
  );
}

function AdoptChat({
  threads,
  target,
  actions,
}: {
  threads: readonly EnvironmentThreadShell[];
  target: EnvironmentProject | null;
  actions: BoardActions;
}) {
  const gt = useGT();
  const [filter, setFilter] = useState("");
  const available = threads
    .filter(
      (t) =>
        !isBoardTask(t) &&
        !isController(t) &&
        !isMessengerThread(t) &&
        (!target || (t.environmentId === target.environmentId && t.projectId === target.id)) &&
        t.title.toLowerCase().includes(filter.trim().toLowerCase()),
    )
    .slice(0, 12);
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium">{gt`Add an existing conversation`}</p>
      <Input
        type="search"
        placeholder={gt`Search conversations`}
        aria-label={gt`Search conversations`}
        value={filter}
        onValueChange={setFilter}
      />
      <div className="max-h-56 overflow-auto">
        {available.map((t) => (
          <ExistingChat key={cardKey(t)} thread={t} actions={actions} />
        ))}
        {!available.length && (
          <p className="text-xs text-muted-foreground">{gt`No matching conversations`}</p>
        )}
      </div>
    </div>
  );
}

function ExistingChat({
  thread,
  actions,
}: {
  thread: EnvironmentThreadShell;
  actions: BoardActions;
}) {
  const { allowed, problem } = useBoardAccess(thread.environmentId);
  return (
    <button
      type="button"
      disabled={!allowed || actions.busy}
      onClick={() => void actions.change(thread, "add")}
      className="flex w-full min-w-0 items-center gap-2 rounded-md p-2 text-left text-xs hover:bg-muted disabled:opacity-50"
    >
      <MessagesSquareIcon className="size-3.5 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate">{thread.title}</span>
        {problem && <span className="block text-muted-foreground">{problem}</span>}
      </span>
    </button>
  );
}
