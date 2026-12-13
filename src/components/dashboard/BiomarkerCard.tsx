"use client";

import { Card } from "@/components/ui/card";
import type { BiomarkerDefinition, BiomarkerResult } from "@/types";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import type { BloodPanelBiomarker } from "@/data/bloodPanelConfig";
import { MedicareEligibilityBadge } from "@/components/dashboard/MedicareEligibilityBadge";
import { RangeBar } from "@/components/portal/status/RangeBar";
import { Sparkline } from "@/components/portal/status/Sparkline";
import { StatusBadge, StatusDot } from "@/components/portal/status/StatusBadge";
import {
  formatMonthYearShort,
  type EvaluatedHistoryPoint,
} from "@/lib/biomarkers/history";
import {
  evaluateMarker,
  getMarkerDisplayName,
  URGENCY_LABEL,
} from "@/lib/biomarkers/status";

interface BiomarkerCardProps {
  biomarker: BiomarkerDefinition;
  result: BiomarkerResult;
  previousResult?: BiomarkerResult;
  history?: readonly EvaluatedHistoryPoint[];
  gender: "male" | "female";
  /** Kept for callers that pass it; status no longer depends on it. */
  panelBiomarker?: BloodPanelBiomarker;
  onClick?: () => void;
}

export function BiomarkerCard({ biomarker, result, previousResult, history, gender, onClick }: BiomarkerCardProps) {
  // One status function for every card, drawer and count.
  const evaluation = evaluateMarker(biomarker.id, result.value, gender);
  const display = getMarkerDisplayName(biomarker.id, biomarker);
  const unit = evaluation.unit || biomarker.ranges[gender]?.unit || "";
  const latestMonthYear = formatMonthYearShort(result.testedAt);

  const trend = (() => {
    if (!previousResult) return null;
    const previous = evaluateMarker(biomarker.id, previousResult.value, gender).value;
    const diff = evaluation.value - previous;
    if (Math.abs(diff) < 0.01) return "stable";
    return diff > 0 ? "up" : "down";
  })();

  const interactive = typeof onClick === "function";

  return (
    <Card
      className="group cursor-pointer p-4 transition-all duration-200 hover:border-primary/30 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      onClick={onClick}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={
        interactive
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <StatusDot status={evaluation.status} className="mt-1.5" />
          <div className="min-w-0">
            <h4 className="truncate font-medium text-foreground transition-colors group-hover:text-primary">
              {display.name}
            </h4>
            {display.code && (
              <p className="truncate text-xs text-muted-foreground">{display.code}</p>
            )}
          </div>
        </div>
        <StatusBadge status={evaluation.status} />
      </div>

      <MedicareEligibilityBadge biomarkerId={biomarker.id} className="mb-3" />

      {/* Value + sparkline */}
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-foreground">
              {evaluation.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </span>
            <span className="text-sm text-muted-foreground">{unit}</span>
          </div>
          {latestMonthYear && (
            <p className="mt-0.5 text-xs text-muted-foreground">{latestMonthYear}</p>
          )}
        </div>

        {history && history.length > 0 ? (
          <Sparkline
            points={history}
            width={64}
            height={22}
            label={`${display.name} trend`}
          />
        ) : trend ? (
          <div
            className="flex items-center gap-1 text-xs text-muted-foreground"
            title={
              trend === "up"
                ? "Higher than your previous result"
                : trend === "down"
                  ? "Lower than your previous result"
                  : "About the same as your previous result"
            }
          >
            {trend === "up" && <TrendingUp className="h-3 w-3" />}
            {trend === "down" && <TrendingDown className="h-3 w-3" />}
            {trend === "stable" && <Minus className="h-3 w-3" />}
          </div>
        ) : null}
      </div>

      {evaluation.urgency === "prompt_review" && (
        <p className="mb-2 text-xs font-medium text-red-700">{URGENCY_LABEL}</p>
      )}

      <RangeBar
        segments={evaluation.segments}
        value={evaluation.value}
        status={evaluation.status}
        unit={unit}
      />
    </Card>
  );
}
