import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { KANBAN_THREAD_TAG } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "./hooks/useLocalStorage";

export function useShowKanbanThreads() {
  return useLocalStorage("t3code.kanban.showThreads", false, Schema.Boolean);
}

// Filter the sidebar and its search together. Direct links and other thread consumers stay intact.
export function visibleSidebarThreads<T extends Pick<EnvironmentThreadShell, "source">>(
  threads: readonly T[],
  showKanbanThreads: boolean,
): readonly T[] {
  if (
    showKanbanThreads ||
    !threads.some((thread) => thread.source.tags?.includes(KANBAN_THREAD_TAG))
  ) {
    return threads;
  }
  return threads.filter((thread) => !thread.source.tags?.includes(KANBAN_THREAD_TAG));
}

export function defaultBoardUrl(server: string | null): string {
  if (!server) return "";
  const url = URL.parse(server);
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return "";
  url.port = "18390";
  return url.origin;
}

export function boardUrl(value: string, appOrigin: string): string | null {
  const url = URL.parse(value);
  if (
    !url ||
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.origin === appOrigin ||
    url.username ||
    url.password ||
    url.search ||
    (url.hash && url.hash !== "#/board")
  ) {
    return null;
  }
  // The board service lands on the dashboard at /, one click away from the actual board.
  if (url.pathname === "/") url.hash = "/board";
  return url.href;
}
