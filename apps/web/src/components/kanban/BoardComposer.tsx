import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import { ArrowUpIcon, ClipboardListIcon, GitBranchIcon, SendIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { ProjectPicker, projectKey, useBoardImages, useBoardModel } from "./BoardFields";
import type { BoardActions } from "./useBoardActions";
type Mode = "task" | "todo";

export function BoardComposer({
  target,
  projects,
  actions,
  onPick,
  onCreated,
}: {
  target: EnvironmentProject | null;
  projects: readonly EnvironmentProject[];
  actions: BoardActions;
  onPick: (project: EnvironmentProject | null) => void;
  onCreated: () => void;
}) {
  const gt = useGT();
  const [mode, setMode] = useState<Mode>("todo");
  const [draft, setDraft] = useState("");
  const project = target;
  const images = useBoardImages(actions.busy);
  return (
    <section
      aria-label={gt`New task`}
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
              ["todo", ClipboardListIcon, gt`To do`],
              ["task", SendIcon, gt`Dispatch`],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              type="button"
              key={id}
              disabled={actions.busy}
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
          <span className="text-xs text-muted-foreground">{gt`Target project`}</span>
          <ProjectPicker
            projects={projects}
            selected={project}
            onPick={onPick}
            disabled={actions.busy}
          />
        </div>
      </div>
      {images.thumbnails}
      <div className="px-1">
        <Textarea
          unstyled
          rows={2}
          value={draft}
          disabled={actions.busy}
          aria-label={gt`Task description`}
          placeholder={gt`Describe the outcome in one sentence. Paste a screenshot if helpful.`}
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
        {project ? (
          <ComposerActions
            key={projectKey(project)}
            project={project}
            mode={mode}
            draft={draft.trim()}
            actions={actions}
            images={images}
            onSent={() => {
              images.clear();
              setDraft("");
              onCreated();
            }}
          />
        ) : (
          <span className="text-xs text-muted-foreground">{gt`Select a project to continue.`}</span>
        )}
      </div>
    </section>
  );
}

function ComposerActions({
  project,
  mode,
  draft,
  actions,
  images,
  onSent,
}: {
  project: EnvironmentProject;
  mode: Mode;
  draft: string;
  actions: BoardActions;
  images: ReturnType<typeof useBoardImages>;
  onSent: () => void;
}) {
  const gt = useGT();
  const { model, problem, picker } = useBoardModel(project);
  const [worktree, setWorktree] = useState(project.defaultThreadEnvMode === "worktree");
  const todo = mode === "todo";
  const disabled = !!problem || !model || !draft || actions.busy || images.loading;
  async function submit() {
    if (disabled || !model) return;
    const threadId = await actions.create(
      { project, model, text: draft, images: images.images, worktree: mode === "task" && worktree },
      mode,
      draft.split("\n")[0]!.slice(0, 120),
    );
    if (threadId) {
      onSent();
      toastManager.add({
        type: "success",
        title: todo ? gt`Added to the board` : gt`Task dispatched`,
      });
    }
  }
  return (
    <>
      <div className="min-w-0 max-w-full">{picker}</div>
      {mode === "task" && (
        <Label>
          <Switch checked={worktree} onCheckedChange={setWorktree} disabled={actions.busy} />
          <GitBranchIcon className="size-3.5" />
          {gt`Worktree`}
        </Label>
      )}
      <div className="ml-auto">
        <Button size="sm" onClick={() => void submit()} disabled={disabled}>
          {todo ? gt`Save to do` : gt`Dispatch task`}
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
