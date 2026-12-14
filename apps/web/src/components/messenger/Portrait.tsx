import type { MessengerBot, MessengerRoom } from "@t3tools/contracts";
import {
  BotIcon,
  BookOpenIcon,
  CodeIcon,
  CompassIcon,
  FileSearchIcon,
  LightbulbIcon,
  PenLineIcon,
  MessagesSquareIcon,
  UsersIcon,
} from "lucide-react";
import { cn } from "../../lib/utils";

const profileIcons = [
  MessagesSquareIcon,
  CodeIcon,
  FileSearchIcon,
  PenLineIcon,
  BookOpenIcon,
  LightbulbIcon,
  CompassIcon,
  BotIcon,
];

export function Portrait({ index, className }: { index: number; className?: string }) {
  const Icon = profileIcons[index] ?? BotIcon;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-[56%]" />
    </span>
  );
}

export function RoomPortrait({
  room,
  bots,
}: {
  room: MessengerRoom;
  bots: readonly MessengerBot[];
}) {
  if (room.kind === "direct")
    return (
      <Portrait
        index={bots.find((b) => b.id === room.leadId)?.avatar ?? 7}
        className="phone:size-11 phone:rounded-full phone:bg-message phone:text-foreground"
      />
    );
  return (
    <span
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground phone:size-11 phone:rounded-full phone:bg-info/10 phone:text-info"
      aria-hidden
    >
      <UsersIcon className="size-4.5 phone:size-6" />
    </span>
  );
}
