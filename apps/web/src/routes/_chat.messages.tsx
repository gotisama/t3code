import { createFileRoute, useLocation, useRouter } from "@tanstack/react-router";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { MessagesSquareIcon } from "lucide-react";

import { ProjectPicker, projectKey } from "../components/chat/ProjectFields";
import { Workspace, type MessageFocus } from "../components/messenger/Workspace";
import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useProjects } from "../state/entities";
import { useEnvironment } from "../state/environments";

type ChatSearch = { room?: string; activity?: boolean };

declare module "@tanstack/react-router" {
  interface HistoryState {
    messagesPage?: {
      parent: "inbox" | "room" | "activity" | null;
      focus?: MessageFocus;
    };
  }
}
export const Route = createFileRoute("/_chat/messages")({
  validateSearch: (raw: Record<string, unknown>): ChatSearch => ({
    ...(typeof raw.room === "string" && raw.room.length > 0 && raw.room.length <= 512
      ? { room: raw.room }
      : {}),
    ...(raw.activity === true || raw.activity === "true" ? { activity: true } : {}),
  }),
  component: MessagesPage,
});

function MessagesPage() {
  const gt = useGT();
  const projects = useProjects().filter((p) => !p.archivedAt && !p.isScratch);
  const [key, setKey] = useLocalStorage("t3code.messages.project", "", Schema.String);
  const selected =
    projects.find((p) => projectKey(p) === key) ??
    (!key && projects.length === 1 ? projects[0]! : null);
  const supported = useEnvironment(selected?.environmentId ?? null)?.serverConfig?.environment
    .capabilities.nativeMessenger;
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const page = useLocation({ select: (location) => location.state.messagesPage });
  const parent = search.activity ? "activity" : search.room ? "room" : "inbox";
  function view(room: string, focus?: MessageFocus) {
    // Selecting a room replaces the current detail. Opening a reply pushes a new page.
    const replace = !focus && !!(search.room || search.activity);
    void navigate({
      search: { room },
      state: {
        messagesPage: {
          parent: replace ? (page?.parent ?? null) : parent,
          ...(focus ? { focus } : {}),
        },
      },
      replace,
    });
  }
  function back() {
    if (page?.parent && router.history.canGoBack()) router.history.back();
    else
      void navigate({
        search: search.activity && search.room ? { room: search.room } : {},
        replace: true,
      });
  }
  function pick(project: EnvironmentProject | null) {
    if (search.room || search.activity) void navigate({ search: {}, replace: true });
    setKey(project ? projectKey(project) : "");
  }
  const picker = (
    <ProjectPicker
      selected={selected}
      projects={projects}
      onPick={pick}
      disabled={!projects.length}
    />
  );
  return (
    <SidebarInset
      data-messenger-page=""
      {...workspaceAreaProps("messages", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      {selected && supported ? (
        <Workspace
          key={projectKey(selected)}
          project={selected}
          projectPicker={projects.length > 1 ? picker : null}
          activeRoom={search.room}
          showActivity={Boolean(search.activity)}
          focus={page?.focus}
          onView={view}
          onInbox={back}
          onFullChat={(room) => {
            if (page?.parent === "room" && router.history.canGoBack()) router.history.back();
            else view(room);
          }}
          onActivity={(open) => {
            if (open) {
              void navigate({
                search: { ...search, activity: true },
                state: { messagesPage: { parent, ...(page?.focus ? { focus: page.focus } : {}) } },
              });
            } else back();
          }}
        />
      ) : (
        <>
          <WorkspacePageHeader touch electron={isElectron} className="bg-background">
            <h1 className="min-w-0 flex-1 truncate text-sm font-medium phone:text-mobile-title">{gt`Messages`}</h1>
            {selected && <div className="min-w-0 [-webkit-app-region:no-drag]">{picker}</div>}
          </WorkspacePageHeader>
          <div className="m-auto flex max-w-sm flex-col items-center gap-3 p-5 text-center">
            <MessagesSquareIcon className="size-9 text-muted-foreground" />
            <h2 className="text-lg font-semibold">{gt`Messages`}</h2>
            <p className="text-sm leading-6 text-muted-foreground">
              {selected
                ? gt`Connect to a server that supports Messages.`
                : projects.length
                  ? gt`Choose a project for your assistants. Chats stay with that project.`
                  : gt`Add a project in the sidebar to start chatting.`}
            </p>
            {!selected && !!projects.length && picker}
          </div>
        </>
      )}
    </SidebarInset>
  );
}
