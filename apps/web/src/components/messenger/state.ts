import { useAtomValue } from "@effect/atom-react";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
  isAtomCommandOutcomeUnknown,
  selectEnvironmentQueryData,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  CommandId,
  type EnvironmentId,
  type MessengerAction,
  type MessengerHistoryInput,
  type MessengerRoom,
  WS_METHODS,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useRef, useState } from "react";

import { connectionAtomRuntime } from "../../connection/runtime";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { randomUUID } from "../../lib/utils";
import { useEnvironmentScope } from "../../state/session";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { toastManager } from "../ui/toast";

const directory = createEnvironmentRpcSubscriptionAtomFamily(connectionAtomRuntime, {
  label: "environment-data:messenger:directory",
  tag: WS_METHODS.messengerDirectory,
  idleTtlMs: 0,
});
const history = createEnvironmentRpcSubscriptionAtomFamily(connectionAtomRuntime, {
  label: "environment-data:messenger:history",
  tag: WS_METHODS.messengerHistory,
  idleTtlMs: 0,
});
const command = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:messenger:command",
  tag: WS_METHODS.messengerCommand,
});

export function useDirectory(environmentId: EnvironmentId) {
  const result = useAtomValue(directory({ environmentId, input: {} }));
  return { data: selectEnvironmentQueryData(result), failed: result._tag === "Failure" };
}
export function useHistory(environmentId: EnvironmentId, input: MessengerHistoryInput) {
  const result = useAtomValue(history({ environmentId, input }));
  return { data: selectEnvironmentQueryData(result), failed: result._tag === "Failure" };
}

const ReadState = Schema.Record(Schema.String, Schema.Number);
export function useReadState(environmentId: EnvironmentId) {
  return useLocalStorage("t3code.messages.read." + environmentId, {}, ReadState);
}
export function unread(room: MessengerRoom, reads: typeof ReadState.Type) {
  return !room.archived && !!room.lastAuthorId && room.lastSequence > (reads[room.id] ?? 0);
}

export function useMessenger(environmentId: EnvironmentId) {
  const gt = useGT();
  const run = useOrchestrationCommand(command);
  const canWrite = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const unknown = useRef<{ action: MessengerAction; commandId: CommandId } | null>(null);
  const errors = {
    notFound: gt`The conversation or project is unavailable.`,
    stale: gt`This conversation changed. Review its members before sending again.`,
    invalid: gt`Write a message or attach an image.`,
    name: gt`Choose a unique name for this project. All and everyone are reserved.`,
    member: gt`Choose 2 to 6 assistants from the same project and a first responder.`,
    mention: gt`That assistant is not in this group. Pick a name from the @ menu.`,
    busy: gt`Wait for active replies to finish before changing this conversation.`,
    unavailable: gt`Check this project's model and connection.`,
    storage: gt`Messages could not be saved. Check local storage.`,
    limit: gt`This workspace has reached its current capacity.`,
    image: gt`Could not read the image.`,
    stop: gt`Could not stop this reply.`,
  };
  async function submit(action: MessengerAction) {
    if (pending.current || !canWrite) return null;
    pending.current = true;
    setBusy(true);
    const prior = unknown.current;
    const commandId =
      prior && JSON.stringify(prior.action) === JSON.stringify(action)
        ? prior.commandId
        : CommandId.make(randomUUID());
    try {
      const result = await run({ environmentId, input: { commandId, action } });
      if (result._tag === "Success") {
        unknown.current = null;
        return result.value.roomId;
      }
      if (isAtomCommandOutcomeUnknown(result)) {
        unknown.current = { commandId, action };
        toastManager.add({
          type: "warning",
          title: gt`Connection lost. Check for your message before retrying.`,
        });
        return null;
      }
      const error = squashAtomCommandFailure(result);
      const reason = error && typeof error === "object" && "reason" in error ? error.reason : null;
      toastManager.add({
        type: "error",
        title:
          typeof reason === "string" && Object.hasOwn(errors, reason)
            ? errors[reason as keyof typeof errors]
            : errors.unavailable,
      });
      return null;
    } catch {
      unknown.current = { commandId, action };
      toastManager.add({ type: "error", title: errors.unavailable });
      return null;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const access = {
    allowed: canWrite && !busy,
    problem: canWrite ? null : gt`This connection is read-only.`,
  };
  return { submit, busy, canWrite, access };
}

export type MessengerActions = ReturnType<typeof useMessenger>;
