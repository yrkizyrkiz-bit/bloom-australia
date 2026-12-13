"use client";

import {
  buildHistoryChart,
  type EvaluatedHistoryPoint,
} from "@/lib/biomarkers/history";
import {
  formatThreshold,
  STATUS_LABEL,
  type MemberStatus,
  type RangeSegment,
} from "@/lib/biomarkers/status";
import { StatusBadge } from "@/components/portal/status/StatusBadge";
import { cn } from "@/lib/utils";

const BAND_FILL: Record<MemberStatus, string> = {
  optimal: "rgba(16, 185, 129, 0.10)",
  suboptimal: "rgba(245, 158, 11, 0.09)",
  out_of_range: "rgba(239, 68, 68, 0.07)",
  unclassified: "rgba(156, 163, 175, 0.08)",
};

const DOT_FILL: Record<MemberStatus, string> = {
  optimal: "#059669",
  suboptimal: "#d97706",
  out_of_range: "#dc2626",
  unclassified: "#6b7280",
};

interface HistoryChartProps {
  markerName: string;
  unit: string;
  points: readonly EvaluatedHistoryPoint[];
  segments: readonly RangeSegment[];
  className?: string;
}

/**
 * Biomarker history line chart drawn against the marker's range thresholds,
 * paired with a horizontally scrollable row of past result cards.
 *
 * When only one result is on file, shows that point with "Your baseline".
 */
export function HistoryChart({
  markerName,
  unit,
  points,
  segments,
  className,
}: HistoryChartProps) {
  const model = buildHistoryChart(points, segments);
  if (!model) return null;

  const latest = model.points[model.points.length - 1];
  const cardsNewestFirst = [...points].reverse();

  return (
    <div className={cn("space-y-4", className)}>
      <div className="rounded-xl border border-border bg-muted/20 p-3 sm:p-4">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {model.isBaseline
              ? "Your baseline — future tests will plot a trend here"
              : `${model.points.length} results from ${model.points[0].monthYear} to ${latest.monthYear}`}
          </span>
          {unit && <span className="tabular-nums">{unit}</span>}
        </div>

        <svg
          viewBox={`0 0 ${model.width} ${model.height}`}
          className="h-44 w-full select-none"
          role="img"
          aria-label={
            model.isBaseline
              ? `${markerName} baseline result: ${latest.value} ${unit} on ${latest.dateLabel}`
              : `${markerName} history across ${model.points.length} results`
          }
        >
          {/* Range bands */}
          {model.bands.map((band, index) => (
            <rect
              key={`band-${index}`}
              x={model.padX}
              y={band.yTop}
              width={model.width - model.padX * 2}
              height={band.height}
              fill={BAND_FILL[band.status]}
            />
          ))}

          {/* Threshold reference lines + y-axis labels */}
          {model.thresholds.map((th) => (
            <g key={`th-${th.value}`}>
              <line
                x1={model.padX}
                y1={th.y}
                x2={model.width - model.padX}
                y2={th.y}
                stroke="#cbd5e1"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <text
                x={model.padX - 6}
                y={th.y + 3}
                textAnchor="end"
                fontSize={10}
                fill="#64748b"
              >
                {formatThreshold(th.value)}
              </text>
            </g>
          ))}

          {/* Trend line (2+ points) */}
          {!model.isBaseline && (
            <polyline
              fill="none"
              stroke={DOT_FILL[latest.status]}
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={model.polyline}
            />
          )}

          {/* Data points */}
          {model.points.map((pt, index) => {
            const isLatest = index === model.points.length - 1;
            return (
              <g key={pt.id}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isLatest ? 5.5 : 4}
                  fill={DOT_FILL[pt.status]}
                  stroke="#ffffff"
                  strokeWidth={2}
                >
                  <title>{`${pt.dateLabel}: ${pt.value}${unit ? ` ${unit}` : ""} (${STATUS_LABEL[pt.status]})`}</title>
                </circle>
                <text
                  x={pt.x}
                  y={model.height - 4}
                  textAnchor="middle"
                  fontSize={10}
                  fill="#64748b"
                >
                  {pt.monthYear}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Screen-reader table of every point */}
        <ul className="sr-only">
          {points.map((pt) => (
            <li key={pt.id}>
              {pt.dateLabel}: {pt.value} {unit} ({STATUS_LABEL[pt.status]})
            </li>
          ))}
        </ul>
      </div>

      {/* Scrollable row of past result cards (newest first) */}
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {cardsNewestFirst.map((pt, index) => (
          <div
            key={pt.id}
            className={cn(
              "min-w-[144px] shrink-0 rounded-xl border p-3",
              index === 0
                ? "border-primary/30 bg-primary/5"
                : "border-border bg-card"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {pt.dateLabel}
              </span>
              {index === 0 && (
                <span className="text-[10px] font-medium uppercase tracking-wide text-primary">
                  {model.isBaseline ? "Baseline" : "Latest"}
                </span>
              )}
            </div>
            <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {pt.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              {unit && (
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  {unit}
                </span>
              )}
            </p>
            <div className="mt-1.5">
              <StatusBadge status={pt.status} size="sm" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
