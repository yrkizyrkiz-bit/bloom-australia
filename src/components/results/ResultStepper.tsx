"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ResultStepperProps {
  /** What is being stepped through, in lower case: "scan", "test" or "report". */
  noun: string;
  /** The result on show, such as its date. */
  label: string;
  /** The place of the result on show, counting the earliest as 1. */
  position: number;
  total: number;
  /** Show the result before this one. Null when this is the earliest. */
  onEarlier: (() => void) | null;
  /** Show the result after this one. Null when this is the latest. */
  onLater: (() => void) | null;
}

/**
 * Step back and forward between a member's results from different dates.
 * DEXA, VO2 and VALD share it, so the three read and behave the same way.
 * On a narrow screen the buttons show their arrow only, and keep their name for screen readers.
 */
export function ResultStepper({ noun, label, position, total, onEarlier, onLater }: ResultStepperProps) {
  const name = noun.charAt(0).toUpperCase() + noun.slice(1);
  return (
    <nav aria-label={`${name} date`} className="flex min-w-0 items-center gap-2">
      <Button
        type="button"
        variant="outline"
        className="h-10 shrink-0 gap-1 rounded-full px-3 sm:pr-4"
        disabled={!onEarlier}
        aria-label={`Earlier ${noun}`}
        onClick={() => onEarlier?.()}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">Earlier {noun}</span>
      </Button>
      <p className="min-w-0 px-1 text-center text-sm sm:min-w-[9rem]" aria-live="polite">
        <span className="block font-medium text-foreground">{label}</span>
        <span className="block text-xs text-muted-foreground">
          {name} {position} of {total}
        </span>
      </p>
      <Button
        type="button"
        variant="outline"
        className="h-10 shrink-0 gap-1 rounded-full px-3 sm:pl-4"
        disabled={!onLater}
        aria-label={`Later ${noun}`}
        onClick={() => onLater?.()}
      >
        <span className="hidden sm:inline">Later {noun}</span>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
    </nav>
  );
}
