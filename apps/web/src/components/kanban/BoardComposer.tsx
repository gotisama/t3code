import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import {
  ArrowUpIcon,
  BotIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClipboardListIcon,
  GitBranchIcon,
  SendIcon,
} from "lucide-react";
import { useState } from "react";

import { cardStage, type BoardItem } from "../../kanban";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { BoardConversation } from "./BoardConversation";
import { ProjectPicker, projectKey, useBoardImages, useBoardModel } from "./BoardFields";
import { coordinatorMessage, type BoardActions } from "./useBoardActions";

type Mode = "controller" | "task" | "todo";

export function BoardComposer({
  target,
  support,
  projects,
  controller,
  tasks,
  actions,
  onSupport,
  onPick,
  onCreated,
}: {
  target: EnvironmentProject | null;
  support: EnvironmentProject | null;
  projects: readonly EnvironmentProject[];
  controller: EnvironmentThreadShell | undefined;
  tasks: readonly BoardItem[];
  actions: BoardActions;
  onSupport: (project: EnvironmentProject | null) => void;
  onPick: (project: EnvironmentProject | null) => void;
  onCreated: () => void;
}) {
  const gt = useGT();
  const [mode, setMode] = useState<Mode>("controller");
  const [draft, setDraft] = useState("");
  const [showHistory, setShowHistory] = useState(true);
  const bot = mode === "controller";
  const project = bot ? support : target;
  const images = useBoardImages(actions.busy);
  const [transferring, setTransferring] = useState(false);
  async function assign(
    text: string,
    attachments: readonly { name: string; url: string | null }[],
  ) {
    if (actions.busy || images.loading || transferring) return;
    if (draft.trim() || images.images.length) {
      toastManager.add({ type: "info", title: gt`Send or clear your current draft first.` });
      return;
    }
    if (attachments.length) {
      setTransferring(true);
      try {
        // Re-upload into the chosen task. Never pass a controller's private asset URLs to a model.
        const files = await Promise.all(
          attachments.map(async ({ name, url }) => {
            if (!url) throw new Error("Image is unavailable");
            const response = await fetch(url);
            if (!response.ok) throw new Error("Image is unavailable");
            const blob = await response.blob();
            return new File([blob], name, { type: blob.type });
          }),
        );
        if (!(await images.attach(files))) return;
      } catch {
        toastManager.add({ type: "error", title: gt`Could not read the image.` });
        return;
      } finally {
        setTransferring(false);
      }
    }
    setMode("task");
    setDraft(text);
  }
  return (
    <section
      aria-label={gt`Coordinator`}
      className="rounded-2xl border border-border/80 bg-background shadow-xs"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 pt-3 sm:px-4">
        <div
          role="group"
          aria-label={gt`Action`}
          className="flex items-center gap-1 rounded-xl bg-muted/65 p-1"
        >
          {(
            [
              ["controller", BotIcon, gt`Coordinator`],
              ["task", SendIcon, gt`Dispatch`],
              ["todo", ClipboardListIcon, gt`To do`],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              type="button"
              key={id}
              disabled={actions.busy || transferring}
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                id === mode
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {bot ? gt`Coordinator workspace` : gt`Target project`}
          </span>
          <ProjectPicker
            projects={projects}
            selected={project}
            onPick={bot ? onSupport : onPick}
            disabled={actions.busy || transferring}
          />
          {bot && controller && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-expanded={showHistory}
              aria-label={gt`Conversation`}
              onClick={() => setShowHistory(!showHistory)}
            >
              {showHistory ? <ChevronUpIcon /> : <ChevronDownIcon />}
            </Button>
          )}
        </div>
      </div>
      {bot && controller && showHistory && (
        <div className="mx-4 my-3 border-b pb-3">
          <BoardConversation
            key={`${controller.environmentId}:${controller.id}`}
            thread={controller}
            onAssign={assign}
          />
        </div>
      )}
      {images.thumbnails}
      <div className="px-1">
        <Textarea
          unstyled
          rows={2}
          value={draft}
          disabled={actions.busy || transferring}
          aria-label={gt`Task or message`}
          placeholder={
            bot
              ? gt`Describe a goal, ask about progress or refine a task…`
              : gt`Describe the outcome in one sentence. Paste a screenshot if helpful.`
          }
          onChange={(event) => setDraft(event.target.value)}
          onPaste={(event) => {
            if (event.clipboardData.files.length) {
              event.preventDefault();
              void images.attach(event.clipboardData.files);
            }
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1 px-3 pb-3">
        {images.attachButton}
        {transferring ? (
          <span
            role="status"
            className="text-xs text-muted-foreground"
          >{gt`Loading conversation…`}</span>
        ) : project ? (
          <ComposerActions
            key={projectKey(project) + (bot ? "-bot" : "-work")}
            controller={bot ? controller : undefined}
            project={project}
            mode={mode}
            draft={draft.trim()}
            actions={actions}
            images={images}
            target={target}
            tasks={tasks.filter(({ thread }) => thread.environmentId === project.environmentId)}
            onSent={() => {
              images.clear();
              setDraft("");
              if (bot) setShowHistory(true);
              else onCreated();
            }}
          />
        ) : (
          <span className="text-xs text-muted-foreground">
            {bot ? gt`Choose a workspace for the coordinator.` : gt`Select a project to continue.`}
          </span>
        )}
      </div>
    </section>
  );
}

function ComposerActions({
  controller,
  project,
  mode,
  draft,
  actions,
  images,
  tasks,
  target,
  onSent,
}: {
  controller: EnvironmentThreadShell | undefined;
  project: EnvironmentProject;
  mode: Mode;
  draft: string;
  actions: BoardActions;
  images: ReturnType<typeof useBoardImages>;
  tasks: readonly BoardItem[];
  target: EnvironmentProject | null;
  onSent: () => void;
}) {
  const gt = useGT();
  const { model, problem: accessProblem, picker } = useBoardModel(project, controller);
  const [worktree, setWorktree] = useState(project.defaultThreadEnvMode === "worktree");
  const bot = mode === "controller";
  const todo = mode === "todo";
  const [share, setShare] = useLocalStorage(
    `t3code.kanban.context.${projectKey(project)}.${target ? projectKey(target) : "all"}`,
    target === project,
    Schema.Boolean,
  );
  const problem =
    accessProblem ??
    (bot &&
    controller &&
    (controller.source.pendingRuntimeRequest || cardStage(controller) === "running")
      ? gt`Waiting for the coordinator`
      : null);
  const disabled = !!problem || !model || !draft || actions.busy || images.loading;
  async function submit() {
    if (disabled || !model) return;
    const text = bot ? coordinatorMessage(draft, share ? tasks : null) : draft;
    const threadId =
      bot && controller
        ? await actions.send(controller, text, images.images, model)
        : await actions.create(
            { project, model, text, images: images.images, worktree: mode === "task" && worktree },
            mode,
            bot ? gt`Board coordinator` : draft.split("\n")[0]!.slice(0, 120),
          );
    if (threadId) {
      onSent();
      if (!bot)
        toastManager.add({
          type: "success",
          title: todo ? gt`Added to the board` : gt`Task dispatched`,
        });
    }
  }
  return (
    <>
      <div className="min-w-0 max-w-full">{picker}</div>
      {bot && tasks.length > 0 && (
        <Label>
          <Switch checked={share} onCheckedChange={setShare} disabled={actions.busy} />
          <span className="max-w-72 truncate">
            {gt`Share recent task titles and status`} · {target?.title ?? gt`All projects`} (
            {Math.min(30, tasks.length)})
          </span>
        </Label>
      )}
      {mode === "task" && (
        <Label>
          <Switch checked={worktree} onCheckedChange={setWorktree} disabled={actions.busy} />
          <GitBranchIcon className="size-3.5" />
          {gt`Worktree`}
        </Label>
      )}
      <div className="ml-auto">
        <Button size="sm" onClick={() => void submit()} disabled={disabled}>
          {bot ? gt`Send` : todo ? gt`Save to do` : gt`Dispatch task`}
          <ArrowUpIcon />
        </Button>
      </div>
      <div className="flex w-full min-w-0 flex-wrap gap-x-3 gap-y-1 px-1 pt-1 text-xs text-muted-foreground">
        <span dir="auto" className="min-w-0 wrap-anywhere">
          {project.workspaceRoot}
        </span>
        {problem && <span role="status">{problem}</span>}
      </div>
    </>
  );
}
