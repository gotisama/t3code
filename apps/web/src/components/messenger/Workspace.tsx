import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { MessageId, MessengerBot, MessengerRoom } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import {
  ArrowLeftIcon,
  ArchiveRestoreIcon,
  CircleHelpIcon,
  EllipsisIcon,
  UsersIcon,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { isElectron } from "../../env";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../WorkspaceBreadcrumb";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { isController } from "../../kanban";
import { cn } from "../../lib/utils";
import { useThreadShells } from "../../state/entities";
import { projectKey, useProjectModel } from "../chat/ProjectFields";
import { Button } from "../ui/button";
import { ActivityPanel, ActivityToggle } from "./ActivityPanel";
import { Composer, type RoomDraft, type SetRoomDraft } from "./Composer";
import { Details } from "./Details";
import { GroupEditor, ProfileEditor, useStarterTeam } from "./Editors";
import { Inbox } from "./Inbox";
import { Portrait } from "./Portrait";
import { Timeline } from "./Timeline";
import { useDirectory, useMessenger, type MessengerActions } from "./state";

type Editor =
  | { type: "profile"; bot?: MessengerBot }
  | { type: "group"; room?: MessengerRoom }
  | { type: "info" };

function Introduction({
  project,
  starter,
  actions,
  open,
  draft,
  setDraft,
}: {
  project: EnvironmentProject;
  starter: number;
  actions: MessengerActions;
  open: (id: string) => void;
  draft: RoomDraft;
  setDraft: SetRoomDraft;
}) {
  const gt = useGT();
  const suggestions = useStarterTeam();
  const { model, picker } = useProjectModel(project, actions.access);
  const team = starter === -1;
  const input = useRef<HTMLTextAreaElement>(null);
  const selected = team ? suggestions : [suggestions[starter]!];
  const name = team ? gt`Project team` : selected[0]!.name;
  const examples = team
    ? [gt`Split up a review of this project and summarize the risks. Do not edit any files.`]
    : [
        gt`Walk me through this project without changing files.`,
        gt`Which checks should I run before making changes?`,
      ];
  return (
    <>
      <div className="scrollbar-gutter-both flex min-h-0 flex-1 overflow-y-auto px-5">
        <div className="mx-auto my-auto flex w-full max-w-md flex-col items-center py-7 text-center">
          <div className="mb-4 flex -space-x-2">
            {selected.map((s) => (
              <Portrait
                key={s.name}
                index={s.avatar}
                className="size-14 rounded-2xl outline-2 outline-background"
              />
            ))}
          </div>
          <h2 className="text-xl font-semibold">{name}</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground phone:text-mobile-body">
            {team
              ? gt`Ask a question or give the team a task. Mention a name to choose who replies.`
              : selected[0]!.role}
          </p>
          {team && (
            <div className="mt-5 space-y-2 text-left">
              {selected.map((s) => (
                <div key={s.name} className="flex gap-2 text-xs leading-5 phone:text-sm">
                  <span className="shrink-0 font-medium">@{s.name}</span>
                  <span className="text-muted-foreground">{s.role}</span>
                </div>
              ))}
            </div>
          )}
          {model && actions.access.allowed && !draft.text && !draft.images?.length && (
            <div className="mt-5 flex max-w-full flex-col items-center gap-2">
              {examples.map((text) => (
                <button
                  key={text}
                  type="button"
                  className="max-w-full rounded-xl border px-3 py-2 text-left text-xs leading-5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground phone:min-h-11 phone:text-sm"
                  onClick={() => {
                    setDraft({ ...draft, text });
                    input.current?.focus();
                  }}
                >
                  {text}
                </button>
              ))}
            </div>
          )}
          <p className="mt-5 max-w-full truncate text-xs text-muted-foreground">
            {project.workspaceRoot}
          </p>
        </div>
      </div>
      <Composer
        name={name}
        inputRef={input}
        members={selected}
        draft={draft}
        setDraft={setDraft}
        version={0}
        disabled={!actions.access.allowed || !model}
        controls={picker}
        submit={async (opening) => {
          if (!model) return false;
          const id = await actions.submit({
            type: "add",
            projectId: project.id,
            profiles: selected.map((s) => ({ ...s, modelSelection: model, concurrency: 1 })),
            ...(team ? { groupName: name } : {}),
            opening,
          });
          if (id) open(id);
          return !!id;
        }}
      />
    </>
  );
}

export type MessageFocus = {
  roomId: string;
  originId: MessageId;
  topicId: MessageId;
};

export function Workspace({
  focus,
  onFullChat,
  project,
  projectPicker,
  activeRoom,
  showActivity,
  onView,
  onInbox,
  onActivity,
}: {
  project: EnvironmentProject;
  projectPicker: ReactNode;
  activeRoom: string | undefined;
  showActivity: boolean;
  focus: MessageFocus | undefined;
  onFullChat: (room: string) => void;
  onView: (room: string, focus?: MessageFocus) => void;
  onInbox: () => void;
  onActivity: (open: boolean) => void;
}) {
  const gt = useGT();
  const { environmentId } = project;
  const { data, failed } = useDirectory(environmentId);
  const actions = useMessenger(environmentId);
  const [selected, select] = useLocalStorage(
    "t3code.messages.room." + projectKey(project),
    "",
    Schema.String,
  );
  const [railEnabled, setRailEnabled] = useLocalStorage(
    "t3code.messages.activity",
    true,
    Schema.Boolean,
  );
  const [listKey, resetList] = useState(0);
  const composer = useRef<HTMLTextAreaElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [starter, setStarter] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, RoomDraft>>({});
  const threads = useThreadShells();
  if (!data)
    return (
      <div className="m-auto p-5 text-sm text-muted-foreground" role="status">
        {failed ? gt`Could not load your chats. Check the connection.` : gt`Loading conversation…`}
      </div>
    );
  const bots = data.bots.filter((bot) => bot.projectId === project.id);
  const rooms = data.rooms.filter((r) => r.projectId === project.id);
  const requested = rooms.find((r) => r.id === activeRoom);
  const showChat = !!requested || (!rooms.length && activeRoom === "new");
  const room =
    requested ??
    rooms.find((r) => r.id === selected) ??
    rooms.filter((r) => !r.archived).sort((a, b) => b.updatedAt - a.updatedAt)[0] ??
    rooms[0];
  const members = bots.filter((b) => room?.members.some((m) => m.botId === b.id));
  const jobs = data.jobs.filter((j) => j.roomId === room?.id);
  const legacy = threads.filter(
    (t) =>
      t.environmentId === environmentId &&
      t.projectId === project.id &&
      !t.source.deletedAt &&
      isController(t),
  );
  const waitingThreads = new Set(
    threads
      .filter(
        (t) =>
          t.environmentId === environmentId &&
          (t.source.pendingRuntimeRequest || t.pendingSubagentRequest),
      )
      .map((t) => t.id),
  );
  const pending = new Set(
    data.jobs
      .filter((job) => job.runId && waitingThreads.has(job.threadId))
      .map((job) => job.roomId),
  );
  const focusId = focus && focus.roomId === requested?.id ? focus.originId : undefined;
  const topicId = focusId ? focus?.topicId : undefined;
  const key = topicId ? room!.id + "." + topicId : (room?.id ?? "starter-" + starter);
  const draft = drafts[key] ?? { text: "", version: room?.version ?? 0 };
  const setDraft: SetRoomDraft = (value) => {
    setDrafts((prev) => ({
      ...prev,
      [key]: typeof value === "function" ? value(prev[key] ?? draft) : value,
    }));
  };
  const topicOrigins = new Set(
    data.activity
      ?.filter((item) => (item.topicId ?? item.originId) === topicId)
      .map((item) => item.originId),
  );
  const auto = railEnabled && rooms.some((r) => r.lastSequence && !r.archived);
  const activityButton = (
    <ActivityToggle
      count={rooms.filter((r) => pending.has(r.id)).length}
      open={() => {
        setRailEnabled(true);
        onActivity(true);
      }}
      className={auto || showActivity ? "@5xl/inbox:hidden" : ""}
    />
  );
  function open(roomId: string, originId?: MessageId, rootId?: MessageId) {
    onView(
      roomId,
      originId
        ? {
            roomId,
            originId,
            topicId:
              rootId ??
              data?.activity?.find((item) => item.originId === originId)?.topicId ??
              originId,
          }
        : undefined,
    );
    select(roomId);
    setEditor(null);
  }
  function suggest(index: number) {
    setStarter(index);
    onView("new");
  }
  function createGroup() {
    if (bots.length === 0) suggest(-1);
    else setEditor({ type: "group" });
  }
  async function archive(target: MessengerRoom) {
    const id = await actions.submit({
      type: "archive",
      roomId: target.id,
      archived: !target.archived,
    });
    if (id) {
      setEditor(null);
      resetList((index) => index + 1);
      if (!target.archived) {
        select("");
        if (activeRoom) onInbox();
      }
    }
  }
  const controls = { project, bots, actions, close: () => setEditor(null) };
  return (
    <div
      data-phone-detail={showChat || showActivity || undefined}
      className="@container/inbox flex min-h-0 flex-1 flex-col phone:[container-name:none]"
    >
      <WorkspacePageHeader
        touch
        electron={isElectron}
        className={cn(
          "gap-2 bg-background phone:gap-1",
          showChat && "phone:pl-1!",
          showActivity && "hidden @5xl/inbox:flex",
        )}
      >
        {showChat && (
          <Button
            variant="ghost"
            size="icon-touch"
            className="shrink-0 [-webkit-app-region:no-drag] @2xl/inbox:hidden"
            onClick={onInbox}
            aria-label={focusId ? gt`Back` : gt`Back to chats`}
          >
            <ArrowLeftIcon />
          </Button>
        )}
        <WorkspaceBreadcrumb className="flex-1" ariaLabel={gt`Messages`}>
          <WorkspaceBreadcrumbItem
            current={!room && !showChat}
            className={cn("truncate", showChat && "hidden @2xl/inbox:flex")}
          >
            <h1 className="truncate phone:text-mobile-title phone:text-foreground">{gt`Messages`}</h1>
          </WorkspaceBreadcrumbItem>
          {(room || showChat) && (
            <>
              <WorkspaceBreadcrumbSeparator className="hidden @2xl/inbox:flex" />
              <WorkspaceBreadcrumbItem
                current
                className={cn(!showChat && "hidden @2xl/inbox:flex")}
              >
                <div className="min-w-0">
                  <h2 className="truncate phone:text-mobile-title">
                    {room?.name ?? gt`New conversation`}
                  </h2>
                  {room && (
                    <p className="hidden truncate text-mobile-label font-normal text-muted-foreground phone:block">
                      {room.kind === "group"
                        ? members.map((member) => member.name).join(" · ")
                        : members[0]?.modelSelection.model}
                    </p>
                  )}
                </div>
              </WorkspaceBreadcrumbItem>
            </>
          )}
        </WorkspaceBreadcrumb>
        <div
          className="flex min-w-0 items-center gap-1 [-webkit-app-region:no-drag]"
          data-workspace-titlebar-controls
        >
          {projectPicker && (
            <div className={cn("min-w-0 max-w-[38cqw]", showChat && "hidden @2xl/inbox:block")}>
              {projectPicker}
            </div>
          )}
          {room && (
            <>
              {room.kind === "group" && (
                <div className="hidden items-center -space-x-1.5 @3xl/inbox:flex">
                  {members.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      aria-label={gt`Message ${{ name: b.name }}`}
                      onClick={() => {
                        const dm = rooms.find((r) => r.kind === "direct" && r.leadId === b.id);
                        if (dm) open(dm.id);
                      }}
                      className="rounded-full outline-2 outline-background hover:bg-muted"
                    >
                      <Portrait index={b.avatar} className="size-6 rounded-full" />
                    </button>
                  ))}
                </div>
              )}

              {activityButton}
              <Button
                className={cn(!showChat && "hidden @2xl/inbox:inline-flex")}
                variant="ghost"
                size="icon-touch"
                onClick={() => setEditor({ type: "info" })}
                aria-label={gt`Chat details`}
                aria-description={
                  room.kind === "group"
                    ? gt`${{ count: members.length }} assistants · ${{ name: members.find((m) => m.id === room.leadId)?.name ?? "" }} responds first`
                    : members[0]?.modelSelection.model
                }
              >
                <EllipsisIcon />
              </Button>
            </>
          )}
          {!room && starter !== -1 && actions.canWrite && (
            <Button size="sm" variant="ghost" onClick={createGroup}>
              <UsersIcon />
              {gt`New group`}
            </Button>
          )}
        </div>
      </WorkspacePageHeader>
      <div className="flex min-h-0 min-w-0 flex-1">
        <aside
          aria-label={gt`Chats`}
          className={cn(
            "w-full min-w-0 shrink-0 @2xl/inbox:border-r @2xl/inbox:block @2xl/inbox:w-64 @5xl/inbox:w-72",
            showChat && "hidden",
            showActivity && "hidden @2xl/inbox:hidden @5xl/inbox:block",
          )}
        >
          <Inbox
            key={listKey}
            project={project}
            rooms={rooms}
            bots={bots}
            jobs={data.jobs}
            legacy={legacy}
            pending={pending}
            drafts={
              new Set(
                Object.keys(drafts).filter(
                  (id) =>
                    drafts[id]?.text.trim() || drafts[id]?.images?.length || drafts[id]?.reply,
                ),
              )
            }
            selected={room?.id}
            starter={starter}
            open={open}
            onStart={suggest}
            canWrite={actions.canWrite}
            newProfile={() => setEditor({ type: "profile" })}
            newGroup={createGroup}
          />
        </aside>
        <section
          data-current-chat=""
          className={cn(
            "@container pb-safe min-h-0 min-w-0 flex-1 flex-col @2xl/inbox:flex",
            showChat ? "flex" : "hidden",
            showActivity && "hidden @2xl/inbox:hidden @5xl/inbox:flex",
          )}
        >
          {(actions.access.problem || failed) && (
            <p
              role="status"
              className="flex items-center gap-2 bg-warning-surface px-4 py-2 text-xs text-warning"
            >
              <CircleHelpIcon className="size-3.5" />
              {actions.access.problem ?? gt`Could not load your chats. Check the connection.`}
            </p>
          )}
          {room ? (
            <>
              {focusId && (
                <div className="flex items-center justify-between gap-2 border-b bg-muted/20 px-4 py-1.5">
                  <span className="min-w-0 truncate text-xs text-muted-foreground">{gt`Message and replies`}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onFullChat(room.id)}
                  >{gt`View full chat`}</Button>
                </div>
              )}
              <Timeline
                key={topicId ?? room.id}
                topicId={topicId}
                project={project}
                room={room}
                bots={bots}
                jobs={
                  focusId
                    ? jobs.filter(
                        (job) => job.originId === focusId || topicOrigins.has(job.originId),
                      )
                    : jobs
                }
                actions={actions}
                onTopic={(post) => open(room.id, post.originId, post.topicId ?? post.originId)}
                onReply={(reply) => {
                  setDraft({ ...draft, reply, consultants: [], coordinate: false });
                  composer.current?.focus();
                }}
              />
              {room.archived ? (
                <div className="flex justify-center border-t p-4">
                  <Button
                    variant="outline"
                    disabled={!actions.access.allowed}
                    onClick={() => void archive(room)}
                  >
                    <ArchiveRestoreIcon />
                    {gt`Restore chat`}
                  </Button>
                </div>
              ) : (
                <div data-message-composer>
                  <Composer
                    key={key}
                    name={room.name}
                    inputRef={composer}
                    members={members}
                    colleagues={
                      room.kind === "direct" && !focusId
                        ? bots.filter(
                            (b) =>
                              b.id !== room.leadId &&
                              rooms.some(
                                (r) => r.kind === "direct" && !r.archived && r.leadId === b.id,
                              ),
                          )
                        : []
                    }
                    draft={draft}
                    setDraft={setDraft}
                    version={room.version}
                    disabled={!actions.access.allowed || failed}
                    controls={room.kind === "group" ? gt`@everyone to ask all` : null}
                    submit={async (content) => {
                      const replyTo = draft.reply?.id ?? focusId;
                      const sent = await actions.submit({
                        type: "send",
                        roomId: room.id,
                        version: room.version,
                        ...content,
                        ...(replyTo ? { replyTo } : {}),
                        ...(draft.consultants?.length
                          ? { consultants: draft.consultants, coordinate: !!draft.coordinate }
                          : {}),
                      });
                      return !!sent;
                    }}
                  />
                </div>
              )}
            </>
          ) : (
            <Introduction
              key={key}
              project={project}
              starter={starter}
              actions={actions}
              open={open}
              draft={draft}
              setDraft={setDraft}
            />
          )}
        </section>
        {(auto || showActivity) && (
          <ActivityPanel
            rooms={rooms}
            bots={bots}
            data={data}
            waiting={waitingThreads}
            focused={topicId}
            open={open}
            close={() => {
              setRailEnabled(false);
              if (showActivity) onActivity(false);
            }}
            className={showActivity ? "flex" : "hidden @5xl/inbox:flex"}
          />
        )}
      </div>
      {editor?.type === "profile" && (
        <ProfileEditor
          {...controls}
          {...(editor.bot ? { bot: editor.bot } : {})}
          onSave={(id) => {
            if (editor.bot) setEditor(null);
            else open(id);
          }}
        />
      )}
      {editor?.type === "group" && (
        <GroupEditor
          {...controls}
          {...(editor.room ? { room: editor.room } : {})}
          {...(room?.kind === "direct" ? { initialBot: room.leadId } : {})}
          onSave={open}
        />
      )}
      {editor?.type === "info" && room && (
        <Details
          {...controls}
          room={room}
          jobs={data.jobs}
          manage={() =>
            setEditor(room.kind === "group" ? { type: "group", room } : { type: "group" })
          }
          edit={(bot) => setEditor({ type: "profile", bot })}
          direct={(botId) => {
            const dm = rooms.find((r) => r.kind === "direct" && r.leadId === botId);
            if (dm) open(dm.id);
          }}
          archive={() => void archive(room)}
        />
      )}
    </div>
  );
}
