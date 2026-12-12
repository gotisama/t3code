import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { MessengerBot, MessengerJob, MessengerRoom } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ArchiveIcon, BotIcon, HistoryIcon, PlusIcon, UsersIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "../../lib/utils";
import { buildThreadRouteParams } from "../../threadRoutes";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Portrait, RoomPortrait } from "./Portrait";
import { useStarterTeam } from "./Editors";
import { messageTime } from "./Timeline";
import { unread, useReadState } from "./state";

type Props = {
  project: EnvironmentProject;
  rooms: readonly MessengerRoom[];
  bots: readonly MessengerBot[];
  jobs: readonly MessengerJob[];
  selected: string | undefined;
  starter: number;
  onStart: (index: number) => void;
  open: (roomId: string) => void;
  newProfile: () => void;
  newGroup: () => void;
  canWrite: boolean;
  legacy: readonly EnvironmentThreadShell[];
  pending: ReadonlySet<string>;
  activityButton: ReactNode;
  drafts: ReadonlySet<string>;
};

export function Inbox({
  project,
  rooms,
  bots,
  jobs,
  selected,
  starter,
  onStart,
  open,
  newProfile,
  newGroup,
  canWrite,
  legacy,
  pending,
  activityButton,
  drafts,
}: Props) {
  const gt = useGT();
  const suggestions = useStarterTeam();
  const [reads] = useReadState(project.environmentId);
  const [filter, setFilter] = useState<"all" | "direct" | "group" | "archive">("all");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const search = query.trim().toLowerCase();
  const shown = rooms
    .filter((room) => {
      if (
        room.archived !== (filter === "archive") ||
        (filter !== "all" && filter !== "archive" && filter !== room.kind)
      )
        return false;
      const members = bots.filter((b) => room.members.some((m) => m.botId === b.id));
      return [room.name, room.preview, ...members.map((b) => b.name)].some((s) =>
        s.toLowerCase().includes(search),
      );
    })
    .sort(
      (a, b) =>
        Number(pending.has(b.id)) - Number(pending.has(a.id)) ||
        b.updatedAt - a.updatedAt ||
        b.lastSequence - a.lastSequence,
    );
  return (
    <div className="flex h-full min-h-0 flex-col bg-muted/15">
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{gt`Chats`}</h2>
        {!!rooms.length && <div className="@2xl/inbox:hidden">{activityButton}</div>}
        {canWrite && (
          <Popover open={adding} onOpenChange={setAdding}>
            <PopoverTrigger
              render={<Button size="icon-sm" variant="ghost" aria-label={gt`New conversation`} />}
            >
              <PlusIcon />
            </PopoverTrigger>
            <PopoverPopup align="end">
              <div className="flex flex-col gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setAdding(false);
                    newProfile();
                  }}
                >
                  <BotIcon />
                  {gt`New assistant`}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setAdding(false);
                    newGroup();
                  }}
                >
                  <UsersIcon />
                  {gt`New group`}
                </Button>
              </div>
            </PopoverPopup>
          </Popover>
        )}
      </div>
      {rooms.length > 0 && (
        <div className="space-y-2.5 px-3 pb-2">
          <Input
            type="search"
            value={query}
            onValueChange={setQuery}
            aria-label={gt`Search chats`}
            placeholder={gt`Search chats`}
          />
          <div className="flex items-center gap-1" role="group" aria-label={gt`Filter chats`}>
            {(
              [
                ["all", gt`All`],
                ["direct", gt`Direct chats`],
                ["group", gt`Groups`],
              ] as const
            ).map(([id, label]) => (
              <button
                type="button"
                key={id}
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
                className={cn(
                  "min-w-0 truncate rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                  filter === id
                    ? "bg-foreground/8 text-foreground"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                {label}
              </button>
            ))}
            <div className="ml-auto">
              <Button
                variant={filter === "archive" ? "secondary" : "ghost"}
                size="icon-xs"
                aria-pressed={filter === "archive"}
                aria-label={gt`Archived chats`}
                onClick={() => setFilter(filter === "archive" ? "all" : "archive")}
              >
                <ArchiveIcon />
              </Button>
            </div>
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-1">
        {shown.map((room) => {
          const active = jobs.filter((j) => j.roomId === room.id);
          const status = pending.has(room.id)
            ? gt`Needs your response`
            : active.length
              ? gt`${{ name: bots.find((b) => b.id === active[0]?.botId)?.name ?? room.name }} is working…`
              : drafts.has(room.id)
                ? gt`Draft`
                : "";
          const author =
            room.kind === "group" && room.lastAuthorId
              ? bots.find((b) => b.id === room.lastAuthorId)?.name
              : null;
          const description =
            room.kind === "group"
              ? bots
                  .filter((b) => room.members.some((m) => m.botId === b.id))
                  .map((m) => m.name)
                  .join(" · ")
              : bots.find((b) => b.id === room.leadId)?.role;
          return (
            <button
              key={room.id}
              type="button"
              data-room={room.id}
              aria-current={selected === room.id}
              className={cn(
                "flex w-full min-w-0 items-center gap-3 rounded-xl px-2.5 py-3 text-left transition-colors",
                room.id === selected ? "bg-info/10 dark:bg-info/15" : "hover:bg-muted/75",
              )}
              onClick={() => open(room.id)}
            >
              <RoomPortrait room={room} bots={bots} />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{room.name}</span>
                  {!!room.lastSequence && (
                    <span className="text-xs text-muted-foreground">
                      {messageTime(room.updatedAt)}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-xs",
                      pending.has(room.id)
                        ? "text-warning"
                        : status
                          ? "text-info"
                          : "text-muted-foreground",
                    )}
                  >
                    {status ||
                      (room.lastSequence
                        ? (author ? author + " · " : "") + (room.preview || gt`View message`)
                        : description)}
                  </span>
                  {unread(room, reads) && (
                    <span
                      aria-label={gt`Unread`}
                      className="size-2 shrink-0 rounded-full bg-info"
                    />
                  )}
                </span>
              </span>
            </button>
          );
        })}
        {!shown.length && rooms.length > 0 && (
          <p className="my-8 px-4 text-center text-xs text-muted-foreground">{gt`No matching conversations`}</p>
        )}
        {!rooms.length && (
          <>
            <p className="px-2 py-1 text-xs font-medium text-muted-foreground">{gt`Suggested assistants`}</p>
            {suggestions.map((s, i) => (
              <button
                key={s.name}
                type="button"
                aria-current={starter === i}
                onClick={() => onStart(i)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl p-2.5 text-left",
                  starter === i ? "bg-info/10" : "hover:bg-muted",
                )}
              >
                <Portrait index={s.avatar} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{s.name}</span>
                  <span className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                    {s.role}
                  </span>
                </span>
              </button>
            ))}
            {canWrite && (
              <div className="px-2 pt-2">
                <Button variant="outline" size="sm" onClick={newGroup}>
                  <UsersIcon />
                  {gt`Start a team chat`}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      {legacy.length > 0 && (
        <div className="shrink-0 border-t px-3 py-2">
          <Popover>
            <PopoverTrigger render={<Button size="sm" variant="ghost" />}>
              <HistoryIcon />
              {gt`Earlier coordinator chats`}
            </PopoverTrigger>
            <PopoverPopup align="start">
              <div className="max-h-64 space-y-1 overflow-auto">
                {legacy.map((thread) => (
                  <Link
                    key={thread.id}
                    to="/$environmentId/$threadId"
                    params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
                    className="block max-w-60 truncate rounded-md p-2 text-xs hover:bg-muted"
                  >
                    {thread.title} · {messageTime(Date.parse(thread.updatedAt))}
                  </Link>
                ))}
              </div>
            </PopoverPopup>
          </Popover>
        </div>
      )}
    </div>
  );
}
