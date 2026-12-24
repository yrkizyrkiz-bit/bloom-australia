"use client";

import { DexaSpecRangeBar, DexaSpecStatusPill } from "@/components/dexa/DexaSpecRangeBar";
import { metricValueLabel } from "@/lib/dexa/spec-facts";
import { optimalRangeLabel } from "@/lib/dexa/spec-ranges";
import type { DexaSpecMetric } from "@/lib/dexa/spec-types";

export function DexaSpecMetricRow({
  metric,
  tone = "member",
}: {
  metric: DexaSpecMetric;
  tone?: "member" | "admin";
}) {
  const range = metric.segments.length > 0 ? optimalRangeLabel(metric.segments, metric.unit, metric.key) : null;
  const muted = tone === "admin" ? "text-muted-foreground" : "text-neutral-600";
  const title = tone === "admin" ? "text-foreground" : "text-neutral-900";
  const rule = tone === "admin" ? "border-border" : "border-neutral-200";
  const divider = tone === "admin" ? "bg-border" : "bg-neutral-300";

  return (
    <div className={`flex items-start justify-between gap-4 border-b py-3 last:border-b-0 ${rule}`}>
      <div className="min-w-0">
        <p className={`text-sm font-medium ${title}`}>{metric.label}</p>
        <p className={`mt-1 flex flex-wrap items-center gap-2 text-sm ${muted}`}>
          <span>
            {metricValueLabel(metric.display, metric.unit)}
          </span>
          <span className={`h-3 w-px ${divider}`} aria-hidden />
          <span>{metric.scanMonth}</span>
        </p>
        {range ? <p className={`mt-1 text-xs ${muted}`}>{range}</p> : null}
      </div>
      {metric.status && metric.segments.length > 0 ? (
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <DexaSpecRangeBar segments={metric.segments} value={metric.value} label={metric.label} />
          <DexaSpecStatusPill status={metric.status} metricKey={metric.key} />
        </div>
      ) : null}
    </div>
  );
}
