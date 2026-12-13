import { cn } from "@/lib/utils";
import type { RangeSegment } from "@/lib/biomarkers/status/segments";
import { STATUS_CHART_COLOR } from "@/lib/biomarkers/status/presentation";
import { buildSparkline, type MarkerHistoryPoint } from "@/lib/portal/marker-history";

interface MarkerSparklineProps {
  /** Results oldest first. */
  points: readonly MarkerHistoryPoint[];
  /** The marker's range, so the line is scaled against it. */
  segments?: readonly RangeSegment[];
  /** What the line shows, in words, for screen readers. */
  label: string;
  width?: number;
  height?: number;
  className?: string;
}

/**
 * A small trend line, each step in the colour of the status it arrives at.
 * One result is drawn as a single dot. Renders nothing with no results.
 */
export function MarkerSparkline({
  points,
  segments,
  label,
  width = 72,
  height = 24,
  className,
}: MarkerSparklineProps) {
  const model = buildSparkline(points, { width, height, segments });
  if (!model) return null;
  const last = model.points[model.points.length - 1];

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${model.width} ${model.height}`}
      width={model.width}
      height={model.height}
      className={cn("shrink-0 overflow-visible", className)}
    >
      <title>{label}</title>
      {model.steps.map((step, index) => (
        <line
          key={index}
          x1={step.x1}
          y1={step.y1}
          x2={step.x2}
          y2={step.y2}
          stroke={STATUS_CHART_COLOR[step.status]}
          strokeWidth={2}
          strokeLinecap="round"
        />
      ))}
      <circle
        cx={last.x}
        cy={last.y}
        r={3}
        fill={STATUS_CHART_COLOR[last.status]}
        stroke="#ffffff"
        strokeWidth={1.5}
      />
    </svg>
  );
}
