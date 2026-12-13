"use client";

import { buildSparkline, type EvaluatedHistoryPoint } from "@/lib/biomarkers/history";
import type { MemberStatus } from "@/lib/biomarkers/status";
import { cn } from "@/lib/utils";

const STROKE: Record<MemberStatus, string> = {
  optimal: "#10b981",
  suboptimal: "#f59e0b",
  out_of_range: "#ef4444",
  unclassified: "#9ca3af",
};

interface SparklineProps {
  points: readonly Pick<EvaluatedHistoryPoint, "value" | "status">[];
  width?: number;
  height?: number;
  className?: string;
  label?: string;
}

/**
 * Compact status-coloured sparkline for biomarker rows and cards.
 * Draws a single dot for a baseline result and a line with endpoints for 2+ tests.
 */
export function Sparkline({
  points,
  width = 72,
  height = 24,
  className,
  label,
}: SparklineProps) {
  const model = buildSparkline(points, width, height);
  if (!model) return null;

  const stroke = STROKE[model.latestStatus];
  const last = model.points[model.points.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("shrink-0 overflow-visible", className)}
      role="img"
      aria-label={
        label ||
        (model.hasLine
          ? `Trend across ${model.points.length} results`
          : "Single baseline result")
      }
    >
      {model.hasLine && (
        <polyline
          fill="none"
          stroke={stroke}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={model.polyline}
        />
      )}
      {model.points.map((pt, index) => {
        const isLast = index === model.points.length - 1;
        return (
          <circle
            key={`${pt.x}-${pt.y}-${index}`}
            cx={pt.x}
            cy={pt.y}
            r={isLast ? 3 : 2}
            fill={STROKE[pt.status]}
            stroke="#ffffff"
            strokeWidth={isLast ? 1.25 : 0.75}
          />
        );
      })}
      {!model.hasLine && last && (
        <line
          x1={4}
          y1={last.y}
          x2={width - 4}
          y2={last.y}
          stroke={stroke}
          strokeOpacity={0.25}
          strokeDasharray="2 2"
          strokeWidth={1}
        />
      )}
    </svg>
  );
}
