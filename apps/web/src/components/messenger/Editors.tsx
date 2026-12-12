import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { MessengerBot, MessengerRoom } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { CheckIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { useProjectModel } from "../chat/ProjectFields";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { Portrait } from "./Portrait";
import type { MessengerActions } from "./state";

export function useStarterTeam() {
  const gt = useGT();
  return [
    {
      name: gt`Nova`,
      role: gt`Clarify goals, answer questions and coordinate teammates. Check the results before reporting back.`,
      avatar: 0,
    },
    {
      name: gt`Pico`,
      role: gt`Investigate the project, implement requested changes and run focused tests.`,
      avatar: 1,
    },
    {
      name: gt`Sora`,
      role: gt`Review independently, check edge cases and explain risks. Do not edit files unless asked.`,
      avatar: 2,
    },
  ];
}

type Props = {
  project: EnvironmentProject;
  bots: readonly MessengerBot[];
  actions: MessengerActions;
  onSave: (id: string) => void;
  close: () => void;
};

export function ProfileEditor({
  project,
  bots,
  actions,
  bot,
  onSave,
  close,
}: Props & { bot?: MessengerBot }) {
  const gt = useGT();
  const { model, picker } = useProjectModel(project, actions.access, bot);
  const suggestions = useStarterTeam().filter((s) => !bots.some((b) => b.name === s.name));
  const [avatar, setAvatar] = useState(bot?.avatar ?? bots.length % 8);
  const [name, setName] = useState(bot?.name ?? "");
  const [role, setRole] = useState(bot?.role ?? "");
  const [concurrency, setConcurrency] = useState(bot?.concurrency ?? 1);
  const validName = /^[\p{L}\p{N}_-]{1,32}$/u.test(name.trim());
  async function save() {
    if (!model || !validName || !role.trim()) return;
    const profile = {
      name: name.trim(),
      role: role.trim(),
      avatar,
      concurrency,
      modelSelection: model,
    };
    const id = await actions.submit(
      bot
        ? { type: "edit", botId: bot.id, version: bot.version, profile }
        : { type: "add", projectId: project.id, profiles: [profile] },
    );
    if (id) onSave(id);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !actions.busy) close();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{bot ? gt`Edit assistant` : gt`New assistant`}</DialogTitle>
          <DialogDescription>
            {project.title} · {project.workspaceRoot}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            {!bot && !!suggestions.length && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">{gt`Suggested assistants`}</span>
                {suggestions.map((s) => (
                  <Button
                    key={s.name}
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setName(s.name);
                      setRole(s.role);
                      setAvatar(s.avatar);
                    }}
                  >
                    <Portrait index={s.avatar} className="size-5 rounded-md" />
                    {s.name}
                  </Button>
                ))}
              </div>
            )}
            <div
              className="flex flex-wrap justify-between gap-1"
              role="group"
              aria-label={gt`Avatar`}
            >
              {Array.from({ length: 8 }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  className={cn(
                    "rounded-xl p-0.5",
                    avatar === i ? "ring-2 ring-info" : "opacity-65 hover:opacity-100",
                  )}
                  aria-label={gt`Avatar ${{ number: i + 1 }}`}
                  aria-pressed={avatar === i}
                  onClick={() => setAvatar(i)}
                >
                  <Portrait index={i} className="size-8 max-sm:size-6" />
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assistant-name">{gt`Name`}</Label>
              <Input
                id="assistant-name"
                value={name}
                maxLength={32}
                onValueChange={setName}
                placeholder={gt`Name used in @mentions`}
              />
              {name && !validName && (
                <p
                  role="alert"
                  className="text-xs text-warning"
                >{gt`Use letters, numbers, underscores or hyphens without spaces.`}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assistant-role">{gt`Role and instructions`}</Label>
              <Textarea
                id="assistant-role"
                rows={3}
                maxLength={1200}
                value={role}
                onChange={(event) => setRole(event.target.value)}
                placeholder={gt`What should this assistant do?`}
              />
            </div>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">{gt`Model`}</span>
              <div className="min-w-0 max-w-full">{picker}</div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">{gt`Concurrent conversations`}</span>
              <div role="group" className="flex gap-1" aria-label={gt`Concurrent conversations`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Button
                    key={n}
                    size="icon-sm"
                    variant={n === concurrency ? "default" : "outline"}
                    aria-pressed={n === concurrency}
                    onClick={() => setConcurrency(n)}
                  >
                    {n}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" disabled={actions.busy} onClick={close}>{gt`Cancel`}</Button>
          <Button
            disabled={!actions.access.allowed || !validName || !role.trim() || !model}
            onClick={() => void save()}
          >
            {bot ? gt`Save` : gt`Start chat`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function GroupEditor({
  project,
  bots,
  actions,
  onSave,
  close,
  room,
  initialBot,
}: Props & {
  room?: MessengerRoom;
  initialBot?: string;
}) {
  const gt = useGT();
  const [name, setName] = useState(room?.name ?? "");
  const [adding, setAdding] = useState(false);
  const [members, setMembers] = useState(
    room?.members.map((m) => m.botId) ??
      (bots.length <= 6 ? bots.map((b) => b.id) : initialBot ? [initialBot] : []),
  );
  const [leadId, setLeadId] = useState(room?.leadId ?? initialBot ?? members[0] ?? "");
  const valid =
    members.length >= 2 && members.length <= 6 && name.trim() && members.includes(leadId);
  function toggle(id: string) {
    const selected = members.includes(id);
    const next = selected ? members.filter((m) => m !== id) : [...members, id];
    setMembers(next);
    if (!next.includes(leadId)) setLeadId(next[0] ?? "");
  }
  async function save() {
    if (!valid) return;
    const details = { name: name.trim(), members, leadId };
    const id = await actions.submit(
      room
        ? { type: "members", roomId: room.id, version: room.version, ...details }
        : { type: "group", ...details },
    );
    if (id) onSave(id);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !actions.busy) close();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{room ? gt`Manage group` : gt`New group`}</DialogTitle>
          <DialogDescription>
            {project.title} · {gt`Choose 2 to 6 assistants. Mention a name to ask just them.`}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-4">
            <Input
              value={name}
              onValueChange={setName}
              maxLength={64}
              placeholder={gt`Chat group name`}
              aria-label={gt`Chat group name`}
            />
            <div className="space-y-1">
              {bots.map((bot) => {
                const selected = members.includes(bot.id);
                return (
                  <div key={bot.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={selected}
                      disabled={!selected && members.length >= 6}
                      onClick={() => toggle(bot.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-2 text-left hover:bg-muted disabled:opacity-50"
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded border",
                          selected && "border-info bg-info text-white",
                        )}
                      >
                        {selected && <CheckIcon className="size-3" />}
                      </span>
                      <Portrait index={bot.avatar} className="size-8" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{bot.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {bot.role}
                        </span>
                      </span>
                    </button>
                    {selected && (
                      <Button
                        size="sm"
                        variant={leadId === bot.id ? "secondary" : "ghost"}
                        aria-pressed={leadId === bot.id}
                        onClick={() => setLeadId(bot.id)}
                      >
                        {leadId === bot.id ? gt`First responder` : gt`Set first`}
                      </Button>
                    )}
                  </div>
                );
              })}
              {members.length < 6 && (
                <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                  <PlusIcon />
                  {gt`New assistant`}
                </Button>
              )}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{gt`Without a mention the first responder can invite others and summarize their replies. Group history is shared with group members.`}</p>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" disabled={actions.busy} onClick={close}>{gt`Cancel`}</Button>
          <Button disabled={!actions.access.allowed || !valid} onClick={() => void save()}>
            {room ? gt`Save` : gt`Create group chat`}
          </Button>
        </DialogFooter>
      </DialogPopup>
      {adding && (
        <ProfileEditor
          project={project}
          bots={bots}
          actions={actions}
          close={() => setAdding(false)}
          onSave={() => setAdding(false)}
        />
      )}
    </Dialog>
  );
}
