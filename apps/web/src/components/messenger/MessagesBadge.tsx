import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react";

import { useEnvironment, usePrimaryEnvironmentId } from "../../state/environments";
import { unread, useDirectory, useReadState } from "./state";

export function MessagesBadge({ threads }: { threads: readonly EnvironmentThreadShell[] }) {
  const primary = usePrimaryEnvironmentId();
  const supported = useEnvironment(primary)?.serverConfig?.environment.capabilities.nativeMessenger;
  if (!primary || !supported) return null;
  return <UnreadBadge environmentId={primary} threads={threads} />;
}

function UnreadBadge({
  environmentId,
  threads,
}: {
  environmentId: EnvironmentId;
  threads: readonly EnvironmentThreadShell[];
}) {
  const gt = useGT();
  const { data } = useDirectory(environmentId);
  const [reads] = useReadState(environmentId);
  if (!data) return null;
  const pending = new Set(
    threads
      .filter(
        (t) =>
          t.environmentId === environmentId &&
          (t.source.pendingRuntimeRequest || t.pendingSubagentRequest),
      )
      .map((t) => t.id),
  );
  const needsInput = new Set(
    data.jobs.filter((job) => job.runId && pending.has(job.threadId)).map((job) => job.roomId),
  );
  const count = data.rooms.filter((r) => unread(r, reads) || needsInput.has(r.id)).length;
  if (!count) return null;
  return (
    <span className="ml-auto rounded-md bg-info/10 px-1.5 text-xs font-medium text-info tabular-nums">
      <span className="sr-only">{gt`Unread`}</span>
      {count}
    </span>
  );
}
