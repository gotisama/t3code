import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandOutcomeUnknown,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ChatAttachment,
  CommandId,
  KANBAN_THREAD_TAG,
  type ModelSelection,
  type ThreadId,
  type UploadChatAttachment,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useRef, useState } from "react";

import { m } from "../../i18n/messages";
import { toastManager } from "../ui/toast";
import { newMessageId, newThreadId, randomUUID } from "../../lib/utils";
import { readEnvironment, useEnvironment } from "../../state/environments";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { orchestrationEnvironment } from "../../state/orchestration";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";

type Assignment = {
  project: EnvironmentProject;
  model: ModelSelection;
  text: string;
  images: readonly UploadChatAttachment[];
  worktree: boolean;
};

const commandId = () => CommandId.make(randomUUID());
const mode = "approval-required";
export function useBoardAccess(environmentId: EnvironmentId) {
  const gt = useGT();
  const capabilities = useEnvironment(environmentId)?.serverConfig?.environment.capabilities;
  const supported = capabilities?.nativeKanban === true;
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const problem = !supported
    ? gt`Connect to a server with native board support.`
    : !canOperate
      ? gt`This connection is read-only.`
      : null;
  return {
    allowed: !problem,
    problem,
    canEditDraft: !problem && capabilities?.kanbanDraftEditing === true,
  };
}

export function useBoardActions() {
  const gt = useGT();
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const dispatch = useOrchestrationCommand(orchestrationEnvironment.v2.dispatchCommand, {
    reportFailure: false,
  });
  function failed(error: unknown) {
    toastManager.add({
      type: "error",
      title: gt`Board action failed`,
      description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
    });
  }
  function confirmed(result: AtomCommandResult<unknown, unknown>, id: ThreadId) {
    if (result._tag === "Success") return id;
    if (isAtomCommandOutcomeUnknown(result)) {
      toastManager.add({
        type: "warning",
        title: gt`Connection lost. Check the board before trying again.`,
      });
    } else failed(squashAtomCommandFailure(result));
    return null;
  }
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function run<A>(environmentId: EnvironmentId, action: () => Promise<A | null>) {
    if (pending.current) return null;
    if (!readEnvironmentScope(environmentId, AuthOrchestrationOperateScope)) {
      toastManager.add({ type: "error", title: gt`This connection is read-only.` });
      return null;
    }
    // An older server can otherwise treat a saved draft as an ordinary immediate launch.
    if (
      readEnvironment(environmentId)?.serverConfig?.environment.capabilities.nativeKanban !== true
    ) {
      toastManager.add({
        type: "error",
        title: gt`Connect to a server with native board support.`,
      });
      return null;
    }
    pending.current = true;
    setBusy(true);
    try {
      return await action();
    } catch (error) {
      failed(error);
      return null;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function create(assignment: Assignment, kind: "todo" | "task", title: string) {
    return run(assignment.project.environmentId, async () => {
      const { project, text, images, model, worktree } = assignment;
      const threadId = newThreadId();
      const common = {
        projectId: project.id,
        title,
        modelSelection: model,
        interactionMode: "default",
        runtimeMode: mode,
        kanbanRole: "task",
      } as const;
      const { environmentId } = project;
      const sent = await start({
        environmentId,
        input: {
          threadId,
          runtimeMode: mode,
          interactionMode: common.interactionMode,
          modelSelection: model,
          message: { role: "user", messageId: newMessageId(), text, attachments: images },
          bootstrap: {
            createThread: {
              ...common,
              ...(kind === "todo" ? { saveKanbanDraft: true } : {}),
              createdAt: new Date().toISOString(),
              branch: null,
              worktreePath: null,
            },
            ...(worktree
              ? {
                  prepareWorktree: {
                    projectCwd: project.workspaceRoot,
                    baseBranch: "HEAD",
                    requireWorktree: true,
                  },
                }
              : {}),
          },
        },
      });
      return confirmed(sent, threadId);
    });
  }

  function send(
    thread: EnvironmentThreadShell,
    text: string,
    images: readonly (ChatAttachment | UploadChatAttachment)[] = [],
    model?: ModelSelection,
    draft?: { project: EnvironmentProject; worktree: boolean },
  ) {
    return run(thread.environmentId, async () => {
      const sent = await start({
        environmentId: thread.environmentId,
        input: {
          threadId: thread.id,
          runtimeMode: thread.runtimeMode,
          interactionMode: thread.interactionMode,
          modelSelection: model ?? thread.modelSelection,
          ...(draft && !thread.worktreePath
            ? {
                bootstrap: {
                  existingThread: { projectId: draft.project.id, title: thread.title },
                  ...(draft.worktree
                    ? {
                        prepareWorktree: {
                          projectCwd: draft.project.workspaceRoot,
                          baseBranch: "HEAD",
                          requireWorktree: true,
                        },
                      }
                    : {}),
                },
              }
            : {}),
          ...(thread.source.tags?.includes(KANBAN_THREAD_TAG)
            ? {
                kanbanExpectedRunId: thread.source.latestRunId,
                kanbanExpectedProjectId: thread.projectId,
              }
            : {}),
          message: { role: "user", messageId: newMessageId(), text, attachments: images },
        },
      });
      return confirmed(sent, thread.id);
    });
  }

  function change(
    thread: EnvironmentThreadShell,
    action: "accept" | "reopen" | "add" | "remove" | "archive",
  ) {
    return run<ThreadId>(thread.environmentId, async () => {
      const { environmentId, id: threadId, source } = thread;
      const base = { threadId, commandId: commandId() };
      if (action === "accept" && !source.latestRunId) return null;
      const result = await dispatch({
        environmentId,
        input:
          action === "archive"
            ? { ...base, type: "thread.archive" }
            : action === "accept"
              ? {
                  ...base,
                  type: "thread.settle",
                  expectedLatestRunId: source.latestRunId!,
                  acceptKanban: true,
                }
              : action === "reopen"
                ? { ...base, type: "thread.unsettle", reason: "user" }
                : {
                    ...base,
                    type: "thread.tag.set",
                    tag: KANBAN_THREAD_TAG,
                    tagged: action === "add",
                  },
      });
      return confirmed(result, threadId);
    });
  }

  function edit(thread: EnvironmentThreadShell, expectedText: string, text: string) {
    return run(thread.environmentId, async () => {
      const { environmentId, id: threadId } = thread;
      if (
        !readEnvironment(environmentId)?.serverConfig?.environment.capabilities.kanbanDraftEditing
      )
        return null;
      return confirmed(
        await dispatch({
          environmentId,
          input: {
            type: "thread.metadata.update",
            commandId: commandId(),
            threadId,
            expectedEmpty: true,
            kanbanEdit: {
              projectId: thread.projectId,
              expectedTitle: thread.title,
              expectedText,
              text,
            },
          },
        }),
        threadId,
      );
    });
  }

  return { busy, create, send, change, edit };
}
export type BoardActions = ReturnType<typeof useBoardActions>;
