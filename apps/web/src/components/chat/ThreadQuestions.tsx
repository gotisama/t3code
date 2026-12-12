import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  seedUserInputDraftAnswers,
  type ThreadPendingUserInput,
} from "@t3tools/client-runtime/state/thread-requests";
import {
  type PendingUserInputDraftAnswer,
  buildPendingUserInputAnswers,
  isPendingUserInputOptionSelected,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
} from "@t3tools/client-runtime/state/pending-user-input";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useGT } from "gt-react";
import { useState } from "react";

import { m } from "../../i18n/messages";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";

export function ThreadQuestions({
  thread,
  request,
}: {
  thread: EnvironmentThreadShell;
  request: ThreadPendingUserInput;
}) {
  const gt = useGT();
  const allowed = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const respond = useOrchestrationCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const [drafts, setDrafts] = useState<Record<string, PendingUserInputDraftAnswer>>(() =>
    seedUserInputDraftAnswers<PendingUserInputDraftAnswer>(request.questions, {}),
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = !allowed || sending;
  const answers = buildPendingUserInputAnswers(request.questions, drafts);
  function update(id: string, value: PendingUserInputDraftAnswer) {
    setDrafts({ ...drafts, [id]: value });
  }
  async function submit() {
    if (disabled || !answers) return;
    setSending(true);
    setError(null);
    try {
      const result = await respond({
        environmentId: thread.environmentId,
        input: { threadId: thread.id, requestId: request.requestId, answers },
      });
      if (result._tag === "Failure") {
        setError(thrownErrorMessage(squashAtomCommandFailure(result), m) ?? gt`An error occurred.`);
      }
    } catch (cause) {
      setError(thrownErrorMessage(cause, m) ?? gt`An error occurred.`);
    } finally {
      setSending(false);
    }
  }
  return (
    <div className="space-y-3">
      {request.questions.map((question) => {
        const draft = Object.hasOwn(drafts, question.id) ? drafts[question.id] : undefined;
        return (
          <fieldset key={question.id} className="grid min-w-0 gap-2" disabled={disabled}>
            <legend className="mb-2 font-medium whitespace-pre-wrap">{question.question}</legend>
            {question.options.map((option) => {
              const value = option.value ?? option.label;
              const selected = isPendingUserInputOptionSelected(question, draft, value);
              return (
                <button
                  type="button"
                  key={value}
                  aria-pressed={selected}
                  onClick={() =>
                    update(
                      question.id,
                      togglePendingUserInputOptionSelection(question, draft, value),
                    )
                  }
                  className="rounded-lg border bg-background px-3 py-2 text-left hover:border-primary/50 aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary"
                >
                  <span className="block font-medium">{option.label}</span>
                  {option.description !== option.label && (
                    <span className="block text-xs text-muted-foreground">
                      {option.description}
                    </span>
                  )}
                  {option.preview && (
                    <span className="mt-1 block max-h-36 overflow-auto text-xs whitespace-pre-wrap">
                      {option.preview}
                    </span>
                  )}
                </button>
              );
            })}
            {question.allowCustomAnswer !== false && (
              <Textarea
                rows={2}
                aria-label={question.question}
                value={draft?.customAnswer ?? ""}
                onChange={(event) =>
                  update(
                    question.id,
                    setPendingUserInputCustomAnswer(question, draft, event.target.value),
                  )
                }
              />
            )}
          </fieldset>
        );
      })}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button
        size="sm"
        disabled={disabled || !answers}
        onClick={() => void submit()}
      >{gt`Submit answers`}</Button>
    </div>
  );
}
