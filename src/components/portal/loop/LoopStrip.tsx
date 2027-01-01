import Link from "next/link";
import type { LoopStageState } from "@/lib/portal/member-loop";
import type { LoopStageView } from "@/lib/portal/loop-view";
import { cn } from "@/lib/utils";

type Tone = { card: string; label: string; name: string; note: string };

const LIGHT: Record<LoopStageState, Tone> = {
  done: {
    card: "border border-[#cdd8c6] bg-[#e6ebe3]",
    label: "text-[#34412f]",
    name: "text-[#2c3628]",
    note: "text-[#465540]",
  },
  now: {
    card: "border border-[#34412f] bg-[#34412f]",
    label: "text-[#dde5d6]",
    name: "text-white",
    note: "text-[#e6ebe3]",
  },
  open: {
    card: "border border-[#e6ebe3] bg-white",
    label: "text-[#5c6b57]",
    name: "text-[#2c3628]",
    note: "text-[#5c6b57]",
  },
  next: {
    card: "border border-[#e6ebe3] bg-white",
    label: "text-[#5c6b57]",
    name: "text-[#2c3628]",
    note: "text-[#5c6b57]",
  },
  locked: {
    card: "border border-dashed border-[#8c9785] bg-transparent",
    label: "text-[#5c6b57]",
    name: "text-[#2c3628]",
    note: "text-[#34412f]",
  },
};

const DARK: Record<LoopStageState, Tone> = {
  done: {
    card: "border border-white/15 bg-white/10",
    label: "text-[#3DDBC8]",
    name: "text-white",
    note: "text-white/80",
  },
  now: {
    card: "border border-[#1f6f68] bg-[#1f6f68]",
    label: "text-white",
    name: "text-white",
    note: "text-white",
  },
  open: {
    card: "border border-white/15 bg-[#141414]",
    label: "text-white/80",
    name: "text-white",
    note: "text-white/80",
  },
  next: {
    card: "border border-white/15 bg-[#141414]",
    label: "text-white/80",
    name: "text-white",
    note: "text-white/80",
  },
  locked: {
    card: "border border-dashed border-white/40 bg-transparent",
    label: "text-white/80",
    name: "text-white",
    note: "text-[#3DDBC8]",
  },
};

/**
 * The four loop stages in a row: where the member is, what is done, and what
 * their plan does not cover. A locked stage links to the plan that unlocks it.
 */
export function LoopStrip({ stages, dark = false }: { stages: LoopStageView[]; dark?: boolean }) {
  const tones = dark ? DARK : LIGHT;
  return (
    <nav aria-label="Your health loop">
      <ol className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
        {stages.map((stage) => {
          const tone = tones[stage.state];
          return (
            <li key={stage.id} className="min-w-0">
              <Link
                href={stage.href}
                aria-current={stage.state === "now" ? "step" : undefined}
                className={cn(
                  "flex h-full min-h-[5.5rem] flex-col gap-1 rounded-2xl px-4 py-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#e10600]",
                  tone.card
                )}
              >
                <span className={cn("text-[10px] font-bold uppercase tracking-[0.16em]", tone.label)}>
                  {stage.number} · {stage.stateLabel}
                </span>
                <span className={cn("text-base font-medium leading-tight", tone.name)}>{stage.name}</span>
                <span className={cn("text-xs leading-snug", tone.note)}>{stage.note}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
