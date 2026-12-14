import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { MessengerBot, MessengerJob, MessengerRoom } from "@t3tools/contracts";
import { useGT } from "gt-react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  MessageCircleIcon,
  PencilIcon,
  UsersIcon,
} from "lucide-react";

import { Button } from "../ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { useJobLabels } from "./Activity";
import { Portrait } from "./Portrait";
import type { MessengerActions } from "./state";

export function Details({
  room,
  project,
  bots,
  jobs,
  actions,
  close,
  edit,
  manage,
  direct,
  archive,
}: {
  room: MessengerRoom;
  project: EnvironmentProject;
  bots: readonly MessengerBot[];
  jobs: readonly MessengerJob[];
  actions: MessengerActions;
  close: () => void;
  edit: (bot: MessengerBot) => void;
  manage: () => void;
  direct: (botId: string) => void;
  archive: () => void;
}) {
  const gt = useGT();
  const labels = useJobLabels();
  const current = jobs.filter((j) => j.roomId === room.id);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetPopup size="inspector">
        <SheetHeader>
          <SheetTitle>
            <span className="line-clamp-2 wrap-anywhere">{room.name}</span>
          </SheetTitle>
          <SheetDescription>
            <span className="block truncate">{project.title}</span>
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto px-6 pb-6 phone:px-4">
          <p
            dir="auto"
            className="rounded-lg bg-muted/50 px-3 py-2 text-xs wrap-anywhere text-muted-foreground phone:rounded-2xl phone:bg-card phone:p-3.5 phone:text-mobile-label/5"
          >
            {project.workspaceRoot}
          </p>
          {bots
            .filter((b) => room.members.some((m) => m.botId === b.id))
            .map((bot) => (
              <section
                key={bot.id}
                className="space-y-2 phone:rounded-mobile-group phone:bg-card phone:p-3.5"
              >
                <div className="flex items-center gap-2">
                  <Portrait index={bot.avatar} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium phone:text-mobile-body">
                        {bot.name}
                      </span>
                      {room.kind === "group" && bot.id === room.leadId && (
                        <span className="max-w-1/2 shrink-0 truncate rounded-md bg-info/10 px-1.5 py-0.5 text-xs text-info">{gt`First responder`}</span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {bot.modelSelection.model}
                    </p>
                  </div>
                  {room.kind === "group" && (
                    <Button
                      size="icon-touch"
                      variant="ghost"
                      aria-label={gt`Message ${{ name: bot.name }}`}
                      onClick={() => direct(bot.id)}
                    >
                      <MessageCircleIcon />
                    </Button>
                  )}
                  {actions.canWrite && (
                    <Button
                      size="icon-touch"
                      variant="ghost"
                      aria-label={gt`Edit assistant`}
                      onClick={() => edit(bot)}
                      disabled={actions.busy || jobs.some((j) => j.botId === bot.id)}
                    >
                      <PencilIcon />
                    </Button>
                  )}
                </div>
                <p className="text-sm leading-6 whitespace-pre-wrap wrap-anywhere text-muted-foreground phone:text-mobile-body phone:text-foreground/90">
                  {bot.role}
                </p>
                <p className="flex items-center justify-between text-xs text-muted-foreground">
                  {gt`Concurrent conversations`}
                  <span className="font-medium text-foreground tabular-nums">
                    {jobs.filter((j) => j.botId === bot.id && j.status !== "queued").length} /{" "}
                    {bot.concurrency}
                  </span>
                </p>
                {current
                  .filter((j) => j.botId === bot.id)
                  .map((job) => (
                    <p key={job.id} className="text-xs font-medium text-info">
                      {labels[job.status]} {job.task}
                    </p>
                  ))}
              </section>
            ))}
          {actions.canWrite && (
            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button
                size="sm-touch"
                variant="outline"
                disabled={actions.busy || !!current.length}
                onClick={manage}
              >
                <UsersIcon />
                {room.kind === "group" ? gt`Manage group` : gt`New group`}
              </Button>
              <Button
                size="sm-touch"
                variant="ghost"
                disabled={actions.busy || !!current.length}
                onClick={archive}
              >
                {room.archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
                {room.archived ? gt`Restore chat` : gt`Archive chat`}
              </Button>
            </div>
          )}
        </div>
      </SheetPopup>
    </Sheet>
  );
}
