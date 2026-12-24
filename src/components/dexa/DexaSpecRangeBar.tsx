"use client";

import { markerPercent, statusLabel } from "@/lib/dexa/spec-ranges";
import type { DexaSpecSegment, DexaSpecStatus } from "@/lib/dexa/spec-types";
import { cn } from "@/lib/utils";

const FILL: Record<DexaSpecStatus, string> = {
  optimal: "bg-emerald-500",
  suboptimal: "bg-amber-400",
  out_of_range: "bg-red-500",
};

export function DexaSpecRangeBar({
  segments,
  value,
  label,
}: {
  segments: readonly DexaSpecSegment[];
  value: number;
  label: string;
}) {
  if (segments.length === 0) return null;
  const left = markerPercent(value, segments);
  return (
    <div className="w-[128px]" aria-label={`${label} range`}>
      <div className="relative h-5">
        <span
          className="absolute top-0 h-0 w-0 -translate-x-1/2 border-x-[5px] border-t-[7px] border-x-transparent border-t-black"
          style={{ left: `${left}%` }}
          aria-hidden
        />
        <span
          className="absolute top-[7px] h-3 w-px -translate-x-1/2 border-l border-dotted border-black"
          style={{ left: `${left}%` }}
          aria-hidden
        />
      </div>
      <div className="flex h-1.5 gap-0.5">
        {segments.map((segment, index) => (
          <span key={`${segment.status}-${index}`} className={cn("h-full flex-1 rounded-sm", FILL[segment.status])} />
        ))}
      </div>
    </div>
  );
}

export function DexaSpecStatusPill({ status, metricKey }: { status: DexaSpecStatus; metricKey?: string }) {
  const label = statusLabel(status, metricKey);
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
        status === "optimal" && "bg-emerald-50 text-emerald-700",
        status === "suboptimal" && "bg-amber-50 text-amber-700",
        status === "out_of_range" && "bg-red-50 text-red-700"
      )}
    >
      {label}
    </span>
  );
}
