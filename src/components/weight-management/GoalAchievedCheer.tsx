"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { GeorgeMascot } from "@/components/george/GeorgeMascot";
import { GEORGE_NAME } from "@/lib/george";

const DISMISS_PREFIX = "sanative_goal_cheer_dismissed_";

type GoalAchievedCheerProps = {
  firstName?: string | null;
  targetWeight: number;
  currentWeight: number;
  startDate?: string | null;
};

function dismissKey(targetWeight: number, startDate?: string | null) {
  return `${DISMISS_PREFIX}${targetWeight}_${startDate ?? "goal"}`;
}

export function goalHasBeenReached(
  currentWeight: number | null | undefined,
  targetWeight: number | null | undefined
) {
  return (
    currentWeight != null &&
    targetWeight != null &&
    Number.isFinite(currentWeight) &&
    Number.isFinite(targetWeight) &&
    currentWeight <= targetWeight
  );
}

export function GoalAchievedCheer({
  firstName,
  targetWeight,
  currentWeight,
  startDate,
}: GoalAchievedCheerProps) {
  const [dismissed, setDismissed] = useState(false);
  const exceededBy = Math.round((targetWeight - currentWeight) * 10) / 10;
  const name = firstName?.trim();

  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem(dismissKey(targetWeight, startDate)) === "1");
    } catch {
      setDismissed(false);
    }
  }, [targetWeight, startDate]);

  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(dismissKey(targetWeight, startDate), "1");
    } catch {
      /* ignore quota */
    }
  };

  if (dismissed) {
    return (
      <Card className="border-[#e5d7bf] bg-gradient-to-br from-[#f8f4ec] to-[#f0e8d8]">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm font-medium text-[#2c3628]">
            Goal reached — {currentWeight.toFixed(1)} kg
            {exceededBy > 0 ? `, ${exceededBy.toFixed(1)} kg beyond ${targetWeight.toFixed(1)} kg` : ""}.
          </p>
          <Button asChild size="sm" className="bg-[#4a6243] text-white hover:bg-[#3d4f38]">
            <Link href="/dashboard/weight-management/goals?new=1">Set another goal</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden border-[#e5d7bf] bg-gradient-to-br from-[#f8f4ec] via-[#f0e8d8] to-[#e6ebe3]">
      <CardContent className="flex flex-col items-center gap-4 p-5 text-center sm:flex-row sm:items-start sm:text-left">
        <GeorgeMascot size="lg" cheering priority />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#c17a58]">
              {GEORGE_NAME} is cheering
            </p>
            <h2 className="mt-1 font-serif text-2xl text-[#2c3628]">
              Congratulations{name ? `, ${name}` : ""}!
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#3d4f38]">
              You reached your {targetWeight.toFixed(1)} kg goal
              {exceededBy > 0
                ? ` and kept going to ${currentWeight.toFixed(1)} kg`
                : ` at ${currentWeight.toFixed(1)} kg`}
              . That is a wonderful result, and I am so proud of the work you have put in.
            </p>
            <p className="mt-2 text-sm font-medium text-[#2c3628]">
              Would you like to set another goal?
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <Button asChild className="bg-[#4a6243] text-white hover:bg-[#3d4f38]">
              <Link href="/dashboard/weight-management/goals?new=1">Yes, set another goal</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="border-[#cdd8c6] bg-white text-[#2c3628] hover:bg-[#e6ebe3]"
              onClick={dismiss}
            >
              Not right now
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
