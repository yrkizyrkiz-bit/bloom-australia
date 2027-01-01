import Link from "next/link";
import { AlertCircle, ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { MarkerSparkline } from "@/components/portal/status/MarkerSparkline";
import { RangeBar } from "@/components/portal/status/RangeBar";
import { StatusBadge } from "@/components/portal/status/StatusBadge";
import { URGENCY_LABEL } from "@/lib/biomarkers/status/vocabulary";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { cn } from "@/lib/utils";
import { SOURCE_CREDIT } from "@/lib/whole-health/pillars";
import type { WholeHealthMetric } from "@/lib/whole-health/types";

const CARD = "rounded-2xl border border-border bg-card";

/** Where the full result lives: the marker itself for a blood result, the scan or test otherwise. */
export function metricHref(metric: Pick<WholeHealthMetric, "id" | "source">): string {
  if (metric.source === "blood") {
    return `${MEMBER_ROUTES.biomarkers}?marker=${encodeURIComponent(metric.id.slice("blood:".length))}`;
  }
  if (metric.source === "dexa") return MEMBER_ROUTES.dexa;
  if (metric.source === "vo2") return MEMBER_ROUTES.vo2;
  return MEMBER_ROUTES.vald;
}

/** "Down from 4.9 mmol/L on 1 Jun 2026". The arrow says which way, never whether that is good. */
function ChangeLine({ metric }: { metric: WholeHealthMetric }) {
  const { previous } = metric;
  if (!previous) return null;
  const moved = metric.value - previous.value;
  const same = metric.display === previous.display || moved === 0;
  const Icon = same ? ArrowRight : moved > 0 ? ArrowUpRight : ArrowDownRight;
  const word = same ? "The same as" : moved > 0 ? "Up from" : "Down from";
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        {word} {previous.display}
        {metric.unit ? ` ${metric.unit}` : ""} on {dayKeyLabel(previous.date)}
      </span>
    </p>
  );
}

interface MetricCardProps {
  metric: WholeHealthMetric;
  /** False in the staff preview, where the member's pages are not the reader's own. */
  link?: boolean;
  className?: string;
}

/**
 * One result. A blood marker shows Sanative's status and its range. A DEXA number shows
 * the status from the DEXA report attached to that same scan. A VO2 or strength number
 * shows what its provider printed, including percentiles and bands.
 */
export function MetricCard({ metric, link = true, className }: MetricCardProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="break-words text-sm font-medium leading-snug text-foreground">{metric.label}</h4>
          {metric.code && <p className="text-xs text-muted-foreground">{metric.code}</p>}
        </div>
        {metric.status !== null && <StatusBadge status={metric.status} />}
      </div>

      <div className="flex items-end justify-between gap-3">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
          <span className="text-2xl font-semibold tabular-nums leading-none text-foreground">{metric.display}</span>
          {metric.unit && <span className="text-sm text-muted-foreground">{metric.unit}</span>}
        </p>
        {metric.history.length > 1 && (
          <MarkerSparkline
            points={metric.history}
            segments={metric.segments}
            label={`${metric.label} over your last ${metric.history.length} tests`}
            className="shrink-0"
          />
        )}
      </div>

      {metric.promptReview && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {URGENCY_LABEL}
        </p>
      )}

      {metric.segments.length > 0 && (
        <RangeBar segments={metric.segments} value={metric.value} status={metric.status} unit={metric.unit} />
      )}

      {metric.printed && <p className="text-xs leading-relaxed text-muted-foreground">{metric.printed}</p>}
      <ChangeLine metric={metric} />

      <p className="mt-auto pt-1 text-xs text-muted-foreground">
        {SOURCE_CREDIT[metric.source]} · {dayKeyLabel(metric.date)}
      </p>
    </>
  );

  const shell = cn(CARD, "flex min-w-0 flex-col gap-3 p-4", className);
  if (!link) return <div className={shell}>{body}</div>;
  return (
    <Link
      href={metricHref(metric)}
      className={cn(
        shell,
        "transition-colors hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      )}
      aria-label={`${metric.label}: ${metric.display}${metric.unit ? ` ${metric.unit}` : ""}. Open the full result.`}
    >
      {body}
    </Link>
  );
}

/** A small reference to a result, used where George's writing rests on it. */
export function MetricChip({ metric, link = true }: { metric: WholeHealthMetric; link?: boolean }) {
  const text = (
    <>
      <span className="truncate">{metric.label}</span>
      <span className="shrink-0 font-medium tabular-nums text-foreground">
        {metric.display}
        {metric.unit ? ` ${metric.unit}` : ""}
      </span>
    </>
  );
  const shell =
    "inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground sm:min-h-8 sm:px-2.5";
  if (!link) return <span className={shell}>{text}</span>;
  return (
    <Link
      href={metricHref(metric)}
      className={cn(shell, "hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
    >
      {text}
    </Link>
  );
}
