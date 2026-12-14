import type { MessengerBot } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { CheckIcon, UsersIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Switch } from "../ui/switch";
import { Portrait } from "./Portrait";

export type Invitation = readonly { botId: string; version: number }[];

export function Invite({
  name,
  choices,
  selection,
  coordinate,
  change,
  disabled,
}: {
  name: string;
  choices: readonly MessengerBot[];
  selection: Invitation;
  coordinate: boolean;
  change: (next: Invitation, coordinate: boolean) => void;
  disabled: boolean;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            size="sm-touch"
            variant={selection.length ? "secondary" : "ghost"}
            disabled={disabled}
          />
        }
      >
        <UsersIcon />
        {gt`Ask teammates`}
      </PopoverTrigger>
      <PopoverPopup width="md" align="start">
        <p className="px-1 py-1 text-sm font-medium">{gt`Invite up to five assistants`}</p>
        <p className="px-1 pb-2 text-xs leading-5 text-muted-foreground">
          {coordinate
            ? gt`${{ name }} will divide the work among selected assistants. They only receive this message, its images and their assignment.`
            : gt`Only this message and its images will be shared. ${{ name }} will bring the replies together.`}
        </p>
        <label className="mb-1 flex items-center justify-between gap-2 border-b px-1 pb-2 text-xs font-medium">
          {gt`Let ${{ name }} assign the work`}
          <Switch
            checked={coordinate}
            onCheckedChange={(value) => change(selection, value)}
            disabled={disabled}
          />
        </label>
        <div className="max-h-56 space-y-0.5 overflow-auto">
          {choices.map((bot) => {
            const active = selection.some((item) => item.botId === bot.id);
            return (
              <button
                key={bot.id}
                type="button"
                aria-pressed={active}
                className={cn(
                  "flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-muted disabled:opacity-50",
                  active && "bg-info/10",
                )}
                disabled={disabled || (!active && selection.length >= 5)}
                onClick={() =>
                  change(
                    active
                      ? selection.filter((item) => item.botId !== bot.id)
                      : [...selection, { botId: bot.id, version: bot.version }],
                    coordinate,
                  )
                }
              >
                <Portrait index={bot.avatar} className="size-7" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{bot.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{bot.role}</span>
                </span>
                {active && <CheckIcon className="size-4 text-info" />}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap justify-end gap-1 border-t pt-2">
          {choices.length <= 5 && (
            <Button
              className="mr-auto"
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() =>
                change(
                  choices.map((bot) => ({ botId: bot.id, version: bot.version })),
                  true,
                )
              }
            >{gt`Assign across team`}</Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => change([], false)}
            disabled={!selection.length}
          >{gt`Clear`}</Button>
          <Button size="sm" onClick={() => setOpen(false)}>{gt`Done`}</Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
