import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import { ArrowUpIcon, ClipboardListIcon, GitBranchIcon, SendIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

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
  const fields = (
    <>
      <div className="flex flex-col gap-5 phone:contents">
        <ToggleGroup
          size="segmented-touch"
          className="phone:-order-2"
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
          <span className="text-xs text-muted-foreground phone:text-sm">{gt`Target project`}</span>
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
            className="-mt-3 text-xs leading-5 wrap-anywhere text-muted-foreground phone:-mt-2 phone:text-mobile-label/5"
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
      <div className="grid gap-2 phone:-order-1 phone:gap-1 phone:rounded-3xl phone:bg-card phone:p-1.5 phone:has-focus-visible:ring-1 phone:has-focus-visible:ring-inset phone:has-focus-visible:ring-ring">
        <Textarea
          rows={4}
          embeddedOnPhone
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
    </>
  );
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
          >
            {fields}
          </ComposerActions>
        ) : (
          <ComposerBody>
            {fields}
            <span className="text-xs text-muted-foreground phone:text-sm">{gt`Select a project to continue.`}</span>
          </ComposerBody>
        )}
      </SheetPopup>
    </Sheet>
  );
}

function ComposerBody({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-6 phone:gap-0 phone:overflow-hidden phone:px-0 phone:pb-0">
      <div className="contents phone:flex phone:min-h-0 phone:flex-1 phone:flex-col phone:gap-4 phone:overflow-y-auto phone:overscroll-contain phone:px-4 phone:py-2 phone:*:shrink-0">
        {children}
      </div>
      {footer && (
        <div className="grid shrink-0 border-t pt-4 phone:px-4 phone:pt-2 phone:pb-3">{footer}</div>
      )}
    </div>
  );
}

function ComposerActions({
  children,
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
  children: ReactNode;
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
    <ComposerBody
      footer={
        <Button size="lg-touch" onClick={() => void submit()} disabled={disabled}>
          {todo ? gt`Save to do` : gt`Dispatch task`}
          <ArrowUpIcon />
        </Button>
      }
    >
      {children}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 phone:min-h-11">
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
    </ComposerBody>
  );
}
