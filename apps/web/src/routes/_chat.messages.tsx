import { useRef } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { MessagesSquareIcon } from "lucide-react";

import { ProjectPicker, projectKey } from "../components/chat/ProjectFields";
import { Workspace } from "../components/messenger/Workspace";
import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useProjects } from "../state/entities";
import { useEnvironment } from "../state/environments";

type ChatSearch = { room?: string; activity?: boolean };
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
  const openedHere = useRef(false);
  function view(room: string) {
    const replace = Boolean(search.room || search.activity);
    if (!replace) openedHere.current = true;
    void navigate({ search: { room }, replace });
  }
  function back() {
    if (openedHere.current && router.history.canGoBack()) {
      openedHere.current = false;
      router.history.back();
    } else void navigate({ search: {}, replace: true });
  }
  function pick(project: EnvironmentProject | null) {
    if (search.room || search.activity) void navigate({ search: {}, replace: true });
    openedHere.current = false;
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
          onView={view}
          onInbox={back}
          onActivity={(open) => {
            if (open) {
              if (!search.room) openedHere.current = true;
              void navigate({ search: { ...search, activity: true } });
            } else if (router.history.canGoBack() && openedHere.current) {
              router.history.back();
            } else {
              void navigate({ search: search.room ? { room: search.room } : {}, replace: true });
            }
          }}
        />
      ) : (
        <>
          <WorkspacePageHeader electron={isElectron} className="bg-background">
            <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{gt`Messages`}</h1>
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
