import { cn } from "@/lib/utils";
import type { RangeSegment } from "@/lib/biomarkers/status/segments";
import { buildRangeBarLayout } from "@/lib/biomarkers/status/range-bar";
import { statusFillClass } from "@/lib/biomarkers/status/presentation";
import { STATUS_LABEL, type MemberStatus } from "@/lib/biomarkers/status/vocabulary";

interface RangeBarProps {
  segments: readonly RangeSegment[];
  /** The member's value in the marker's canonical unit; omit for an untested marker. */
  value?: number | null;
  /** Status of the value, used to colour the marker. */
  status?: MemberStatus | null;
  unit?: string;
  /** Show threshold values under each boundary. */
  showThresholds?: boolean;
  size?: "sm" | "lg";
  className?: string;
}

/**
 * Range bar drawn from a marker's segments in status colours, with the
 * member's value marked. Carries a text alternative for screen readers.
 */
export function RangeBar({
  segments,
  value,
  status,
  unit,
  showThresholds = true,
  size = "sm",
  className,
}: RangeBarProps) {
  const layout = buildRangeBarLayout(segments, value);
  if (!layout) return null;

  const hasValue = layout.marker !== null && typeof value === "number";
  const description = [
    hasValue
      ? `Your value is ${value}${unit ? ` ${unit}` : ""}${status ? `, ${STATUS_LABEL[status].toLowerCase()}` : ""}.`
      : "No result yet.",
    layout.thresholds.length > 0
      ? `Range boundaries at ${layout.thresholds.map((t) => t.label).join(", ")}${unit ? ` ${unit}` : ""}.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={cn("w-full", className)} role="img" aria-label={description}>
      <div className={cn("relative", size === "lg" ? "h-3" : "h-2")}>
        <div className="absolute inset-0 overflow-hidden rounded-full bg-slate-100">
          {layout.segments.map((segment, index) => (
            <div
              key={`${segment.status}-${index}`}
              className={cn("absolute inset-y-0 opacity-80", statusFillClass(segment.status))}
              style={{ left: `${segment.left}%`, width: `${segment.width}%` }}
            />
          ))}
        </div>
        {hasValue && (
          <div
            className={cn(
              "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ring-1 ring-black/10",
              size === "lg" ? "h-5 w-5" : "h-3.5 w-3.5",
              status ? statusFillClass(status) : "bg-slate-500"
            )}
            style={{ left: `${layout.marker}%` }}
          />
        )}
      </div>
      {showThresholds && layout.thresholds.length > 0 && (
        <div className="relative mt-1 h-4" aria-hidden="true">
          {layout.thresholds.map((threshold) => (
            <span
              key={threshold.value}
              className="absolute -translate-x-1/2 whitespace-nowrap text-[10px] tabular-nums text-muted-foreground"
              style={{ left: `${threshold.labelPosition}%` }}
            >
              {threshold.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
