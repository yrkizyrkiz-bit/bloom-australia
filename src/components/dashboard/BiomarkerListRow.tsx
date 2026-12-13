"use client";

import type { BiomarkerDefinition, BiomarkerResult } from "@/types";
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
  NOT_TESTED_LABEL,
  URGENCY_LABEL,
} from "@/lib/biomarkers/status";
import { ChevronRight } from "lucide-react";

interface BiomarkerListRowProps {
  biomarker: BiomarkerDefinition | null;
  panelBiomarker: BloodPanelBiomarker;
  result: BiomarkerResult | null;
  history?: readonly EvaluatedHistoryPoint[];
  gender: "male" | "female";
  onClick?: () => void;
}

/**
 * Compact list row for the Biomarkers page: name, value, month/year,
 * status-coloured sparkline, range bar, and status badge.
 */
export function BiomarkerListRow({
  biomarker,
  panelBiomarker,
  result,
  history,
  gender,
  onClick,
}: BiomarkerListRowProps) {
  const interactive = typeof onClick === "function";

  if (!result || !biomarker) {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm ${
          interactive
            ? "cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            : ""
        }`}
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
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-foreground">{panelBiomarker.name}</p>
          {panelBiomarker.shortName && panelBiomarker.shortName !== panelBiomarker.name && (
            <p className="truncate text-xs text-muted-foreground">{panelBiomarker.shortName}</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">—</span>
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {NOT_TESTED_LABEL}
          </span>
          {interactive && <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />}
        </div>
      </div>
    );
  }

  const evaluation = evaluateMarker(biomarker.id, result.value, gender);
  const display = getMarkerDisplayName(biomarker.id, biomarker);
  const unit = evaluation.unit || biomarker.ranges[gender]?.unit || "";
  const monthYear = formatMonthYearShort(result.testedAt);

  return (
    <div
      className={`group flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 ${
        interactive
          ? "cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          : ""
      }`}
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
      {/* Name + code + tags */}
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <StatusDot status={evaluation.status} className="mt-1.5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium text-foreground transition-colors group-hover:text-primary">
              {display.name}
            </span>
            {display.code && (
              <span className="text-xs text-muted-foreground">{display.code}</span>
            )}
            <MedicareEligibilityBadge biomarkerId={biomarker.id} />
          </div>
          {evaluation.urgency === "prompt_review" && (
            <p className="mt-0.5 text-xs font-medium text-red-700">{URGENCY_LABEL}</p>
          )}
        </div>
      </div>

      {/* Value + month/year */}
      <div className="flex items-baseline justify-between gap-4 sm:w-36 sm:flex-col sm:items-end sm:gap-0">
        <span className="font-semibold tabular-nums text-foreground">
          {evaluation.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}{" "}
          <span className="text-xs font-normal text-muted-foreground">{unit}</span>
        </span>
        {monthYear && (
          <span className="text-xs text-muted-foreground">{monthYear}</span>
        )}
      </div>

      {/* Sparkline */}
      <div className="hidden sm:flex sm:w-20 sm:justify-center">
        {history && history.length > 0 ? (
          <Sparkline
            points={history}
            width={68}
            height={22}
            label={`${display.name} trend`}
          />
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Range bar */}
      <div className="w-full sm:w-36">
        <RangeBar
          segments={evaluation.segments}
          value={evaluation.value}
          status={evaluation.status}
          unit={unit}
        />
      </div>

      {/* Status badge + chevron */}
      <div className="flex items-center justify-between gap-2 sm:w-32 sm:justify-end">
        <StatusBadge status={evaluation.status} />
        {interactive && (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
      </div>
    </div>
  );
}
