"use client";

import { Card } from "@/components/ui/card";
import type { LucideIcon } from "lucide-react";
import { Activity } from "lucide-react";
import { STATUS_LABEL } from "@/lib/biomarkers/status/vocabulary";

interface CategoryCardProps {
  name: string;
  color: string;
  icon?: LucideIcon;
  /**
   * Kept for callers that still pass it. Not displayed: the card shows a
   * plain count so it cannot be mistaken for an organ health score.
   */
  score?: number | null;
  /** Markers with a result in this category. Comes from the shared summary. */
  tested: number;
  optimal: number;
  suboptimal: number;
  outOfRange: number;
  onClick?: () => void;
  isActive?: boolean;
}

export function CategoryCard({
  name,
  color,
  icon: Icon = Activity,
  tested,
  optimal,
  suboptimal,
  outOfRange,
  onClick,
  isActive,
}: CategoryCardProps) {
  // Results that could be given a status.
  const classified = optimal + suboptimal + outOfRange;

  return (
    <Card
      className={`p-4 cursor-pointer transition-all duration-200 hover:shadow-md ${
        isActive ? "ring-2 ring-primary border-primary" : "hover:border-primary/30"
      }`}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <div className="flex items-center gap-3 mb-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center"
          style={{ backgroundColor: `${color}20` }}
        >
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
        <div className="min-w-0">
          <h4 className="font-medium text-foreground truncate">{name}</h4>
          <p className="text-xs text-muted-foreground">
            {tested} {tested === 1 ? "marker" : "markers"} tested
          </p>
        </div>
        {/*
          A plain count, on purpose. A 0–100 number here read as a second
          "heart score" next to the Heart Health Score on the organ page,
          which is worked out from a different set of markers.
        */}
        <div className="ml-auto shrink-0 text-right">
          {classified === 0 ? (
            <p className="text-2xl font-bold tabular-nums text-muted-foreground">—</p>
          ) : (
            <p className="text-2xl font-bold leading-none tabular-nums text-foreground">
              {optimal}
              <span className="text-sm font-medium text-muted-foreground"> of {classified}</span>
            </p>
          )}
          <p className="mt-1 text-[11px] text-muted-foreground">{STATUS_LABEL.optimal.toLowerCase()}</p>
        </div>
      </div>

      <div className="flex gap-3 text-xs">
        <div className="flex items-center gap-1" title={STATUS_LABEL.optimal}>
          <div className="mstatus-fill-optimal h-2 w-2 rounded-full" />
          <span className="text-muted-foreground">
            {optimal}
            <span className="sr-only"> {STATUS_LABEL.optimal.toLowerCase()}</span>
          </span>
        </div>
        <div className="flex items-center gap-1" title={STATUS_LABEL.suboptimal}>
          <div className="mstatus-fill-suboptimal h-2 w-2 rounded-full" />
          <span className="text-muted-foreground">
            {suboptimal}
            <span className="sr-only"> {STATUS_LABEL.suboptimal.toLowerCase()}</span>
          </span>
        </div>
        <div className="flex items-center gap-1" title={STATUS_LABEL.out_of_range}>
          <div className="mstatus-fill-out-of-range h-2 w-2 rounded-full" />
          <span className="text-muted-foreground">
            {outOfRange}
            <span className="sr-only"> {STATUS_LABEL.out_of_range.toLowerCase()}</span>
          </span>
        </div>
      </div>
    </Card>
  );
}
