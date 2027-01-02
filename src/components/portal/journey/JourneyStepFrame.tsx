import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { CareJourneyStepState, CareJourneyStepType } from "@/lib/portal/care-journey";

/**
 * Small step cards on a connected path.
 * Fills follow the old program cards (Sanative green, sage, cream).
 * Onboarding is Sanative green. The blood draw is Virgin Active red.
 */

export type JourneyCardStyle = {
  tone: "dark" | "light";
  card: string;
  muted: string;
  line: string;
};

const SANATIVE_CARDS: readonly JourneyCardStyle[] = [
  {
    tone: "dark",
    card: "bg-gradient-to-br from-[#4a6243] to-[#34412f] text-white",
    muted: "text-[#cdd8c6]",
    line: "bg-[#5c7a52]",
  },
  {
    tone: "light",
    card: "bg-gradient-to-br from-[#e6ebe3] to-[#cdd8c6] text-[#34412f]",
    muted: "text-[#4a6243]",
    line: "bg-[#7e9a72]",
  },
  {
    tone: "light",
    card: "bg-gradient-to-br from-[#f8f4ec] to-[#f0e8d8] text-[#34412f]",
    muted: "text-[#5c7a52]",
    line: "bg-[#c17a58]",
  },
  {
    tone: "dark",
    card: "bg-gradient-to-br from-[#5c7a52] to-[#3d4f38] text-white",
    muted: "text-[#e6ebe3]",
    line: "bg-[#5c7a52]",
  },
  {
    tone: "light",
    card: "bg-gradient-to-br from-[#f4f7f2] to-[#e6ebe3] text-[#34412f]",
    muted: "text-[#5c7a52]",
    line: "bg-[#cdd8c6]",
  },
  {
    tone: "dark",
    card: "bg-gradient-to-br from-[#34412f] to-[#2c3628] text-white",
    muted: "text-[#cdd8c6]",
    line: "bg-[#4a6243]",
  },
];

const ONBOARDING_CARD: JourneyCardStyle = {
  tone: "dark",
  card: "bg-gradient-to-br from-[#5c7a52] to-[#3d4f38] text-white",
  muted: "text-[#e6ebe3]",
  line: "bg-[#5c7a52]",
};

const BLOOD_DRAW_CARD: JourneyCardStyle = {
  tone: "dark",
  card: "bg-gradient-to-br from-[#e10600] to-[#9b0c00] text-white",
  muted: "text-[#ffd9d4]",
  line: "bg-[#e10600]",
};

const CURRENT_CARD: JourneyCardStyle = {
  tone: "dark",
  card: "border-t-4 border-[#e10600] bg-[#1a1a1a] text-white",
  muted: "text-[#f3e6e4]",
  line: "bg-[#e10600]",
};

const SKIPPED_CARD: JourneyCardStyle = {
  tone: "light",
  card: "border border-[#e6ebe3] bg-[#f4f7f2] text-[#5c7a52]",
  muted: "text-[#7e9a72]",
  line: "bg-[#e6ebe3]",
};

export function journeyCardStyle(
  index: number,
  state: CareJourneyStepState,
  stepType?: CareJourneyStepType
): JourneyCardStyle {
  if (state === "SKIPPED") return SKIPPED_CARD;
  if (stepType === "ONBOARDING") return ONBOARDING_CARD;
  if (stepType === "BLOOD_DRAW") return BLOOD_DRAW_CARD;
  if (state === "CURRENT") return CURRENT_CARD;
  return SANATIVE_CARDS[index % SANATIVE_CARDS.length];
}

/**
 * Loop layout: one plain card for every step, in the portal's own theme
 * colours, so the steps read as a list and the page has one accent.
 */
export function plainJourneyCardStyle(state: CareJourneyStepState): JourneyCardStyle {
  return {
    tone: "light",
    card:
      state === "CURRENT"
        ? "border border-foreground bg-card text-foreground"
        : "border border-border bg-card text-foreground",
    muted: "text-muted-foreground",
    line: "bg-border",
  };
}

export function journeyFieldClass(tone: JourneyCardStyle["tone"]): string {
  return tone === "dark"
    ? "border-white/20 bg-white/10 text-white placeholder:text-white/50"
    : "border-[#cdd8c6] bg-white/80 text-[#34412f] placeholder:text-[#7e9a72]";
}

/** One step on the path. The connector sits under the card, as on the program journey. */
export function JourneyStepFrame({
  index,
  state,
  stepType,
  last,
  plain = false,
  children,
}: {
  /** Loop layout: the plain card, with none of the coloured fills. */
  plain?: boolean;
  index: number;
  state: CareJourneyStepState;
  stepType?: CareJourneyStepType;
  last: boolean;
  children: ReactNode;
}) {
  const style = plain ? plainJourneyCardStyle(state) : journeyCardStyle(index, state, stepType);
  return (
    <li className="flex flex-col">
      <div
        data-journey-step={stepType}
        className={
          plain
            ? cn("rounded-xl px-4 py-3", style.card)
            : cn(
                "journey-step-card rounded-2xl px-4 py-3 shadow-sm",
                style.tone === "light" ? "journey-step-card--light" : "journey-step-card--dark",
                style.card.includes("bg-[#1a1a1a]") ? "journey-step-card--current" : null,
                style.card
              )
        }
      >
        {children}
      </div>
      {last ? null : <span className={cn("mx-auto w-0.5", plain ? "h-3" : "h-6", style.line)} aria-hidden />}
    </li>
  );
}
