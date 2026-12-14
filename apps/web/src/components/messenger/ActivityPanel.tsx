import type {
  MessageId,
  MessengerActivity,
  MessengerBot,
  MessengerDirectory,
  MessengerRoom,
  ThreadId,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ActivityIcon, CheckIcon, CircleAlertIcon, SearchIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "../../env";
import { WorkspaceListGroup } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { useJobLabels } from "./Activity";
import { Portrait } from "./Portrait";
import { messageTime } from "./Timeline";

export function ActivityToggle({
  open,
  count,
  className,
}: {
  open: () => void;
  count: number;
  className?: string;
}) {
  const gt = useGT();
  return (
    <Button
      size="icon-touch"
      className={cn("relative", className)}
      variant="ghost"
      onClick={open}
      aria-label={gt`Assistant activity`}
    >
      <ActivityIcon />
      {count > 0 && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-warning" />}
    </Button>
  );
}

export function ActivityPanel({
  rooms,
  bots,
  data,
  waiting,
  open,
  close,
  focused,
  className,
}: {
  rooms: readonly MessengerRoom[];
  bots: readonly MessengerBot[];
  data: MessengerDirectory;
  waiting: ReadonlySet<ThreadId>;
  open: (room: string, originId: MessageId) => void;
  close: () => void;
  focused: MessageId | undefined;
  className: string;
}) {
  const gt = useGT();
  const labels = useJobLabels();
  const [search, setSearch] = useState<string | null>(null);
  const query = search?.trim().toLowerCase();
  const items = [...(data.activity ?? [])];
  // Also support a running job that predates the bounded activity index.
  for (const job of data.jobs) {
    if (!items.some((item) => item.originId === job.originId))
      items.push({
        roomId: job.roomId,
        originId: job.originId,
        participants: [job.botId],
        updatedAt: job.createdAt,
        text: "",
      });
  }
  const topics = new Map<MessageId, MessengerActivity[]>();
  for (const item of items) {
    const root = item.topicId ?? item.originId;
    const group = topics.get(root) ?? [];
    group.push(item);
    topics.set(root, group);
  }
  function describe(group: MessengerActivity[]) {
    const item = group[0]!;
    const root = group.find((row) => !row.topicId);
    const ids = new Set(group.map((row) => row.originId));
    const participants = new Set(group.flatMap((row) => row.participants));
    const room = rooms.find((candidate) => candidate.id === item.roomId);
    if (!room || room.archived) return [];
    if (
      query &&
      ![
        room.name,
        ...group.map((row) => row.text),
        ...bots.filter((b) => participants.has(b.id)).map((b) => b.name),
      ].some((text) => text.toLowerCase().includes(query))
    )
      return [];
    const jobs = data.jobs.filter((j) => ids.has(j.originId));
    const members = [...new Set(jobs.length ? jobs.map((j) => j.botId) : participants)].flatMap(
      (id) => bots.find((b) => b.id === id) ?? [],
    );
    const pending = jobs.some((job) => job.runId && waiting.has(job.threadId));
    const active = jobs.find((j) => j.status !== "queued") ?? jobs[0];
    const status = pending
      ? gt`Needs your response`
      : active
        ? active.status === "running" && active.mode === "summary"
          ? labels.summary
          : active.status === "running" && active.candidates
            ? labels.planning
            : labels[active.status]
        : item.failure === "stopped"
          ? gt`Stopped`
          : item.failure
            ? gt`Check replies`
            : gt`Replied`;
    return [
      {
        item,
        room,
        members,
        pending,
        active,
        status,
        root,
        selected: focused === (item.topicId ?? item.originId),
      },
    ];
  }
  const rows = [...topics.values()].flatMap(describe);
  const sections = [
    { title: gt`Needs your response`, rows: rows.filter((row) => row.pending) },
    { title: gt`In progress`, rows: rows.filter((row) => row.active && !row.pending) },
    { title: gt`Recent replies`, rows: rows.filter((row) => !row.active) },
  ];
  return (
    <aside
      data-chat-activity=""
      aria-label={gt`Assistant activity`}
      className={cn(
        "min-h-0 w-full shrink-0 flex-col @5xl/inbox:w-72 @5xl/inbox:border-l",
        className,
      )}
    >
      <WorkspacePageHeader
        touch
        electron={isElectron}
        className="gap-2 bg-background @5xl/inbox:px-3! phone:pl-4!"
      >
        <ActivityIcon className="size-4 text-muted-foreground phone:hidden" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold phone:text-mobile-title phone:font-medium">{gt`Assistant activity`}</h2>
        <Button
          variant="ghost"
          size="icon-touch"
          aria-label={gt`Search`}
          aria-pressed={search !== null}
          onClick={() => setSearch((value) => (value === null ? "" : null))}
        >
          <SearchIcon />
        </Button>
        <Button variant="ghost" size="icon-touch" aria-label={gt`Close`} onClick={close}>
          <XIcon />
        </Button>
      </WorkspacePageHeader>
      {search !== null && (
        <div className="px-3 pt-3">
          <Input
            type="search"
            placeholder={gt`Search`}
            aria-label={gt`Search`}
            value={search}
            onValueChange={setSearch}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSearch(null);
            }}
          />
        </div>
      )}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2 py-4 phone:px-3.5 phone:pb-safe-gutter">
        {sections.map((section) =>
          !section.rows.length ? null : (
            <section key={section.title}>
              <h3 className="mb-1 flex items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground phone:mb-2 phone:px-3.5 phone:text-sm">
                {section.title}
                <span className="tabular-nums">{section.rows.length}</span>
              </h3>
              <WorkspaceListGroup>
                {section.rows.map(
                  ({ item, room, members, pending, active, status, root, selected }) => (
                    <button
                      type="button"
                      key={item.topicId ?? item.originId}
                      aria-current={selected}
                      onClick={() => open(room.id, item.originId)}
                      className={cn(
                        "block w-full min-w-0 space-y-1.5 rounded-xl px-2.5 py-3 text-left transition-colors phone:rounded-none phone:px-3.5 phone:py-3.5",
                        selected ? "bg-info/10" : "hover:bg-muted/80",
                      )}
                    >
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="min-w-0 flex-1 truncate">{room.name}</span>
                        <time dateTime={new Date(item.updatedAt).toISOString()}>
                          {messageTime(item.updatedAt)}
                        </time>
                      </span>
                      <span className="line-clamp-2 text-sm leading-5 wrap-anywhere phone:text-mobile-body">
                        {root?.text || item.text || gt`Image`}
                      </span>
                      {root && item !== root && (
                        <span className="block truncate text-xs text-muted-foreground phone:text-sm">
                          {item.text || gt`Image`}
                        </span>
                      )}
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="flex shrink-0 -space-x-1">
                          {members.slice(0, 3).map((m) => (
                            <Portrait
                              key={m.id}
                              index={m.avatar}
                              className="size-5 rounded-full outline-2 outline-background"
                            />
                          ))}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {members.map((m) => m.name).join(" · ")}
                        </span>
                        <span
                          className={cn(
                            "flex items-center gap-1 truncate",
                            pending || (!active && item.failure && item.failure !== "stopped")
                              ? "text-warning"
                              : active
                                ? "text-info"
                                : "",
                          )}
                        >
                          {pending || (!active && item.failure) ? (
                            <CircleAlertIcon className="size-3 shrink-0" />
                          ) : active ? (
                            <span className="size-1.5 shrink-0 rounded-full bg-info" />
                          ) : (
                            <CheckIcon className="size-3 shrink-0" />
                          )}
                          <span className="truncate">{status}</span>
                        </span>
                      </span>
                    </button>
                  ),
                )}
              </WorkspaceListGroup>
            </section>
          ),
        )}
        {!rows.length && (
          <p className="mx-3 my-8 text-center text-sm leading-6 text-muted-foreground">
            {query
              ? gt`No matching conversations`
              : gt`Replies and requests for your input will appear here.`}
          </p>
        )}
      </div>
    </aside>
  );
}
