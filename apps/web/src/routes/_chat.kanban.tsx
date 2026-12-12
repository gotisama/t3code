import { createFileRoute } from "@tanstack/react-router";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { InboxIcon, KanbanIcon, MessagesSquareIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";

import { BoardConversation, ThreadLink } from "../components/kanban/BoardConversation";
import { BoardComposer } from "../components/kanban/BoardComposer";
import { ProjectPicker, projectKey } from "../components/kanban/BoardFields";
import { BoardGrid, cardKey, TaskSheet } from "../components/kanban/BoardGrid";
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
import { isBoardTask, isController, needsBoardDecision, useShowKanbanThreads } from "../kanban";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useProjects, useThreadShells } from "../state/entities";

export const Route = createFileRoute("/_chat/kanban")({ component: KanbanPage });

function KanbanPage() {
  const gt = useGT();
  const projects = useProjects().filter((p) => !p.archivedAt && !p.isScratch);
  const threads = useThreadShells().filter(
    (t) => !t.archivedAt && !t.source.deletedAt && !t.lineage.parentThreadId,
  );
  const [targetKey, setTargetKey] = useLocalStorage("t3code.kanban.target", "", Schema.String);
  const [supportKey, setSupportKey] = useLocalStorage("t3code.kanban.support", "", Schema.String);
  const [showThreads, setShowThreads] = useShowKanbanThreads();
  const [focus, setFocus] = useState(false);
  const [openedBot, setOpenedBot] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const actions = useBoardActions();
  const projectByKey = new Map(projects.map((project) => [projectKey(project), project]));
  const target = projectByKey.get(targetKey) ?? null;
  const support = projectByKey.get(supportKey) ?? null;
  const controller = threads
    .filter(
      (t) =>
        isController(t) && t.environmentId === support?.environmentId && t.projectId === support.id,
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const tasks = threads.filter(isBoardTask).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const items = tasks.map((thread) => ({
    thread,
    project:
      projectByKey.get(projectKey({ environmentId: thread.environmentId, id: thread.projectId })) ??
      null,
  }));
  const filtered = items.filter((item) => target === null || target === item.project);
  const current = items.find((item) => cardKey(item.thread) === selected);
  const inbox = threads.filter(needsBoardDecision);
  const needsYou = inbox.length;
  function pick(project: EnvironmentProject | null) {
    setTargetKey(project ? projectKey(project) : "");
    setFocus(false);
  }
  return (
    <SidebarInset
      {...workspaceAreaProps("kanban", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{gt`Task board`}</h1>
        <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
          <Popover>
            <PopoverTrigger
              render={<Button size="icon-sm" variant="ghost" aria-label={gt`Board settings`} />}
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
      <div className="@container scrollbar-gutter-both flex-1 overflow-y-auto overscroll-contain bg-muted/15">
        <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-4 p-3 @3xl:gap-5 @3xl:p-6">
          <div hidden={focus}>
            <BoardComposer
              target={target}
              support={support}
              projects={projects}
              controller={controller}
              tasks={filtered}
              actions={actions}
              onPick={pick}
              onSupport={(p) => setSupportKey(p ? projectKey(p) : "")}
              onCreated={() => setFocus(false)}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1" role="group" aria-label={gt`Task filters`}>
              <Button
                size="sm"
                variant={focus ? "ghost" : "outline"}
                aria-pressed={!focus}
                onClick={() => setFocus(false)}
              >
                <KanbanIcon />
                {gt`All tasks`}
                <span className="tabular-nums text-muted-foreground">{filtered.length}</span>
              </Button>
              <Button
                size="sm"
                variant={focus ? "outline" : "ghost"}
                aria-pressed={focus}
                onClick={() => setFocus(true)}
              >
                <InboxIcon />
                {gt`Needs you`}
                <span className={needsYou ? "font-semibold text-warning" : "text-muted-foreground"}>
                  {needsYou}
                </span>
              </Button>
            </div>
            {focus ? (
              <span className="text-xs text-muted-foreground">{gt`All projects`}</span>
            ) : (
              <ProjectPicker
                projects={projects}
                allowAll
                selected={target}
                onPick={pick}
                disabled={actions.busy}
              />
            )}
          </div>
          {focus &&
            inbox.filter(isController).map((bot) => (
              <div
                key={cardKey(bot)}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/20 bg-warning-surface px-3 py-2 text-sm"
              >
                <button
                  type="button"
                  aria-expanded={openedBot === cardKey(bot)}
                  onClick={() => setOpenedBot(openedBot === cardKey(bot) ? null : cardKey(bot))}
                  className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
                >
                  <MessagesSquareIcon className="size-4 shrink-0 text-warning" />
                  <span className="min-w-0 flex-1 truncate">
                    {gt`Coordinator`} ·{" "}
                    {projectByKey.get(
                      projectKey({ environmentId: bot.environmentId, id: bot.projectId }),
                    )?.title ?? bot.projectId}
                  </span>
                </button>
                <ThreadLink thread={bot} />
                {openedBot === cardKey(bot) && (
                  <div className="w-full rounded-lg bg-background p-3">
                    <BoardConversation thread={bot} />
                  </div>
                )}
              </div>
            ))}
          <BoardGrid items={focus ? items : filtered} focus={focus} onOpen={setSelected} />
        </div>
      </div>
      {current && (
        <TaskSheet
          key={`${cardKey(current.thread)}:${current.thread.source.latestRunId ?? ""}`}
          item={current}
          actions={actions}
          close={() => setSelected(null)}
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
