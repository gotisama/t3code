import type { MessengerBot, MessengerRoom } from "@t3tools/contracts";
import { cn } from "../../lib/utils";

const paints = [
  "from-indigo-200 to-indigo-400 text-indigo-950",
  "from-teal-100 to-teal-400 text-teal-950",
  "from-amber-100 to-orange-300 text-amber-950",
  "from-pink-100 to-rose-300 text-rose-950",
  "from-sky-100 to-sky-400 text-sky-950",
  "from-lime-100 to-lime-400 text-lime-950",
  "from-fuchsia-100 to-purple-400 text-purple-950",
  "from-zinc-100 to-zinc-400 text-zinc-900",
];
const accessories = [
  "M12 12 Q13 7 18 7 L21 10 Q15 9 14 13",
  "M10 14 L8 7 Q13 7 16 11 Q20 7 24 7 L22 14Z",
  "M14 12 Q9 10 10 5 Q16 5 16 10 Q19 5 24 6 Q23 12 17 12Z",
  "M16 13 Q9 8 13 6 Q15 5 16 8 Q18 4 20 6 Q23 9 16 13",
];
export function Portrait({ index, className }: { index: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-linear-to-br shadow-xs ring-1 ring-inset ring-black/5",
        paints[index],
        className,
      )}
    >
      <svg viewBox="0 0 32 32" className="size-full" fill="currentColor">
        <path d={accessories[index % 4]} opacity=".86" />
        <rect
          x="5"
          y="10"
          width="22"
          height="16.5"
          rx={index % 2 ? 6 : 8}
          fill="currentColor"
          className="text-white"
          opacity=".9"
        />
        <rect x="7.5" y="12.5" width="17" height="10.5" rx="5" />
        {index === 2 || index === 5 ? (
          <path
            d="M11 18.5 Q12.5 15.5 14 18.5 M18 18.5 Q19.5 15.5 21 18.5"
            fill="none"
            stroke="currentColor"
            className="text-white"
            strokeLinecap="round"
            strokeWidth="1.6"
          />
        ) : (
          <path
            d="M12.5 16.5v2.4 M19.5 16.5v2.4"
            stroke="currentColor"
            className="text-white"
            strokeLinecap="round"
            strokeWidth="2.1"
          />
        )}
        <path
          d="M10 24.5h2 M20 24.5h2"
          stroke="currentColor"
          strokeWidth="1.25"
          opacity=".28"
          strokeLinecap="round"
        />
      </svg>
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
  const lead = bots.find((b) => b.id === room.leadId);
  const peers = bots.filter((bot) => bot !== lead && room.members.some((m) => m.botId === bot.id));
  if (room.kind === "direct") return <Portrait index={lead?.avatar ?? 7} />;
  return (
    <span className="relative inline-block size-9 shrink-0" aria-hidden>
      <Portrait index={peers[0]?.avatar ?? 1} className="absolute top-0 right-0 size-6" />
      <Portrait
        index={lead?.avatar ?? 0}
        className="absolute bottom-0 left-0 size-7 outline-2 outline-background"
      />
    </span>
  );
}
