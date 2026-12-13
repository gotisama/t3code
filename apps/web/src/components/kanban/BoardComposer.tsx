import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import { ArrowUpIcon, ClipboardListIcon, GitBranchIcon, SendIcon } from "lucide-react";
import { useState } from "react";

import { ToggleGroup, Toggle } from "../ui/toggle-group";
import { Button } from "../ui/button";
import { Sheet, SheetPopup, SheetHeader, SheetTitle, SheetDescription } from "../ui/sheet";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { ProjectPicker, projectKey, useBoardImages, useBoardModel } from "./BoardFields";
import type { BoardActions } from "./useBoardActions";
type Mode = "task" | "todo";

export function BoardComposer({
  open,
  onClose,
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
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const gt = useGT();
  const [mode, setMode] = useState<Mode>("todo");
  const [draft, setDraft] = useState("");
  const project = target;
  const images = useBoardImages(actions.busy);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !actions.busy) onClose();
      }}
    >
      <SheetPopup size="reading">
        <SheetHeader>
          <SheetTitle>{gt`New task`}</SheetTitle>
          <SheetDescription>
            {mode === "todo"
              ? gt`Save a draft without starting an agent.`
              : gt`Start work in the selected project.`}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-6">
          <div className="flex flex-col gap-5">
            <ToggleGroup
              aria-label={gt`Action`}
              value={[mode]}
              disabled={actions.busy}
              onValueChange={([value]) => {
                if (value === "todo" || value === "task") setMode(value);
              }}
            >
              <Toggle value="todo">
                <ClipboardListIcon />
                {gt`To do`}
              </Toggle>
              <Toggle value="task">
                <SendIcon />
                {gt`Dispatch`}
              </Toggle>
            </ToggleGroup>
            <div className="grid min-w-0 gap-2">
              <span className="text-xs text-muted-foreground">{gt`Target project`}</span>
              <ProjectPicker
                fill
                projects={projects}
                selected={project}
                onPick={onPick}
                disabled={actions.busy}
              />
            </div>
            {project && (
              <div
                dir="auto"
                className="-mt-3 text-xs leading-5 wrap-anywhere text-muted-foreground"
              >
                {project.workspaceRoot.split(/(?<=[/\\])/).map((part, index, parts) => (
                  <span key={parts.slice(0, index + 1).join("")}>
                    {part}
                    <wbr />
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="grid gap-2">
            <Textarea
              rows={4}
              className="[&>textarea]:resize-none"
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
            {images.thumbnails}
            <div className="flex items-center">{images.attachButton}</div>
          </div>
          <div className="flex flex-col items-stretch gap-4">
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
                  setMode("todo");
                }}
              />
            ) : (
              <span className="text-xs text-muted-foreground">{gt`Select a project to continue.`}</span>
            )}
          </div>
        </div>
      </SheetPopup>
    </Sheet>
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
      Array.from(draft.split("\n", 1)[0]!.trim()).slice(0, 120).join(""),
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
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{gt`Model`}</span>
        <div className="min-w-0 max-w-full">{picker}</div>
      </div>
      {mode === "task" && (
        <Label>
          <Switch checked={worktree} onCheckedChange={setWorktree} disabled={actions.busy} />
          <GitBranchIcon className="size-3.5" />
          {gt`Worktree`}
        </Label>
      )}
      {problem && (
        <p className="text-sm text-muted-foreground" role="status">
          {problem}
        </p>
      )}
      <div className="grid border-t pt-4">
        <Button size="lg" onClick={() => void submit()} disabled={disabled}>
          {todo ? gt`Save to do` : gt`Dispatch task`}
          <ArrowUpIcon />
        </Button>
      </div>
    </>
  );
}
