import { useNavigate } from "@tanstack/react-router";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import {
  ArrowLeftIcon,
  FolderPlusIcon,
  KanbanIcon,
  MessagesSquareIcon,
  SettingsIcon,
} from "lucide-react";
import { useNavigateToMainApp } from "../sidebar/mainAppLocation";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { MessagesBadge } from "./MessagesBadge";
import "./NavigationRail.css";

function RailItem({
  label,
  icon: Icon,
  onClick,
  count,
}: {
  label: string;
  icon: typeof ArrowLeftIcon;
  onClick: () => void;
  count?: number;
}) {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button variant="ghost-muted" size="icon-xl" aria-label={label} onClick={onClick}>
          <Icon />
          {!!count && (
            <span className="absolute -top-1 -right-1 rounded-md bg-warning-surface px-1 text-xs text-warning">
              <span className="sr-only">{gt`Needs you`}</span>
              {count}
            </span>
          )}
        </Button>
      }
    />
  );
}

export function NavigationRail({
  addProject,
  threads,
  decisions,
}: {
  addProject: () => void;
  threads: readonly EnvironmentThreadShell[];
  decisions: number;
}) {
  const navigate = useNavigate();
  const back = useNavigateToMainApp();
  const gt = useGT();
  const messages = gt`Messages`;
  return (
    <nav
      data-message-navigation=""
      aria-label={messages}
      className="flex min-h-0 flex-1 flex-col items-center gap-2 py-3"
    >
      <div className="drag-region -mt-3 h-(--workspace-topbar-height) w-full shrink-0" />
      <div
        aria-current="page"
        aria-label={messages}
        className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground/8"
      >
        <MessagesSquareIcon className="size-5" />
        <span className="absolute -top-1 -right-1 rounded-md bg-sidebar">
          <MessagesBadge threads={threads} />
        </span>
      </div>
      <RailItem
        icon={KanbanIcon}
        label={gt`Task board`}
        count={decisions}
        onClick={() => void navigate({ to: "/kanban" })}
      />
      <div className="my-0.5 h-px w-8 shrink-0 bg-border" />
      <RailItem icon={FolderPlusIcon} label={gt`Add project`} onClick={addProject} />
      <div className="drag-region min-h-0 w-full flex-1" />
      <RailItem
        icon={SettingsIcon}
        label={gt`Settings`}
        onClick={() => void navigate({ to: "/settings" })}
      />
      <RailItem icon={ArrowLeftIcon} label={gt`Back`} onClick={() => void back()} />
    </nav>
  );
}
