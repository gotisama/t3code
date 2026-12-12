import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  isKanbanTag,
  MESSENGER_THREAD_TAG,
  KANBAN_CONTROLLER_TAG,
  KANBAN_THREAD_TAG,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "./hooks/useLocalStorage";

export function useShowKanbanThreads() {
  return useLocalStorage("t3code.kanban.showThreads", false, Schema.Boolean);
}

export type BoardItem = { thread: EnvironmentThreadShell; project: EnvironmentProject | null };

type Card = Pick<EnvironmentThreadShell, "source">;

export function isMessengerThread(thread: Card) {
  return thread.source.tags?.includes(MESSENGER_THREAD_TAG) === true;
}

export function isController(thread: Card) {
  return thread.source.tags?.includes(KANBAN_CONTROLLER_TAG) === true;
}

export function isBoardTask(thread: Card) {
  return thread.source.tags?.includes(KANBAN_THREAD_TAG) === true && !isController(thread);
}

export function visibleSidebarThreads<T extends Card>(
  threads: readonly T[],
  show: boolean,
): readonly T[] {
  const hidden = (thread: T) =>
    isMessengerThread(thread) || (!show && thread.source.tags?.some(isKanbanTag));
  return threads.some(hidden) ? threads.filter((thread) => !hidden(thread)) : threads;
}

export const boardStages = ["todo", "running", "attention", "review", "done"] as const;
export type BoardStage = (typeof boardStages)[number];

export function cardStage(thread: EnvironmentThreadShell): BoardStage {
  return thread.pendingSubagentRequest ? "attention" : boardStage(thread.source);
}

export function needsBoardDecision(thread: EnvironmentThreadShell) {
  if (thread.archivedAt || thread.source.deletedAt || thread.lineage.parentThreadId) return false;
  if (!isBoardTask(thread)) return false;
  const stage = cardStage(thread);
  return stage === "attention" || stage === "review";
}

export function boardStage(thread: OrchestrationV2ThreadShell): BoardStage {
  if (
    thread.pendingRuntimeRequest ||
    thread.hasActionableProposedPlan ||
    thread.pendingGuestMessageCount ||
    thread.pendingBackgroundTasks?.some((task) => task.needsUserAction)
  )
    return "attention";
  if (
    thread.activeRunId ||
    thread.activityRunStatus ||
    thread.runningSubagentCount ||
    thread.pendingBackgroundTasks?.some((task) => task.awaited || task.kind === "subagent") ||
    thread.status === "preparing" ||
    thread.status === "starting" ||
    thread.status === "running" ||
    thread.status === "queued" ||
    thread.status === "waiting"
  )
    return "running";
  if (!thread.latestRunId) return "todo";
  if (thread.status !== "completed" || thread.kanbanHasResult === false) return "attention";
  return thread.kanbanAcceptedRunId === thread.latestRunId ? "done" : "review";
}
