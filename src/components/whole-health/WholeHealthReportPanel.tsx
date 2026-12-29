"use client";

import { Hourglass, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWholeHealthReport } from "@/hooks/useWholeHealthReport";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { cn } from "@/lib/utils";
import type { WholeHealthFacts, WholeHealthMemberView } from "@/lib/whole-health/types";
import { HealthCheckReportLink } from "@/components/portal/health-check/HealthCheckReportLink";
import { WholeHealthReportView } from "./WholeHealthReportView";

/** "3 Dec 2026" in Sydney for a stored timestamp. */
function sydneyDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return dayKeyLabel(key);
}

function Hero({ facts, children }: { facts: WholeHealthFacts; children: React.ReactNode }) {
  const latest = facts.sources
    .filter((source) => source.onFile && source.latestDate)
    .map((source) => source.latestDate as string)
    .sort()
    .at(-1);
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Whole health report</p>
        <h1 className="mt-1 font-serif text-3xl leading-tight text-foreground sm:text-4xl">Your health report</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {latest ? `Latest results ${dayKeyLabel(latest)}` : "Results on your file, read together."}
        </p>
      </div>
      {children}
    </div>
  );
}

/** Where the report stands. Members see results; the Sanative team generates, reviews and publishes. */
function InsightStatus({ view }: { view: WholeHealthMemberView }) {
  const { released, inReview, blockedReason } = view;
  const box = "rounded-2xl border border-[#173c32]/15 bg-white/75 p-4 text-[#173c32] sm:p-5";

  if (inReview) {
    return (
      <div className={cn(box, "flex items-start gap-3")}>
        <Hourglass className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div className="min-w-0 text-sm">
          <p className="font-medium">
            {released ? "An updated report is under review" : "Your report is under review"}
          </p>
          <p className="mt-1 leading-relaxed text-[#173c32]/80">
            Your Sanative team is preparing and checking this report. We will let you know when it is ready.{" "}
            {released
              ? "Until then, your last reviewed report is below."
              : "Until then, every result on your file is set out below by health area."}
          </p>
        </div>
      </div>
    );
  }

  if (released?.outOfDate) {
    return (
      <div className={cn(box, "flex items-start gap-3")}>
        <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div className="min-w-0 text-sm">
          <p className="font-medium">Your file has changed since this report</p>
          <p className="mt-1 leading-relaxed text-[#173c32]/80">
            This report was written on {sydneyDay(released.generatedAt)} and shows your results as they stood then.
            Your Sanative team will update it after they review the new results.
          </p>
        </div>
      </div>
    );
  }

  if (!released) {
    return (
      <div className={box}>
        <p className="text-sm font-medium">Your report is under review</p>
        <p className="mt-1 text-sm leading-relaxed text-[#173c32]/80">
          {blockedReason ??
            "Your Sanative team will prepare this report. Every result on your file is set out below by health area."}
        </p>
      </div>
    );
  }

  return null;
}

/** The Whole health report tab. */
export function WholeHealthReportPanel() {
  const { view, loading, loadError, reload } = useWholeHealthReport();

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading your Whole health report">
        <Skeleton className="h-56 w-full rounded-3xl" />
        <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!view) {
    return (
      <div role="alert" className="rounded-2xl border border-border bg-card p-6 text-center">
        <p className="text-base font-medium text-foreground">Your Whole health report could not be loaded</p>
        <p className="mt-1 text-sm text-muted-foreground">{loadError ?? "Something went wrong."}</p>
        <Button type="button" variant="outline" className="mt-4 h-11 rounded-full px-5" onClick={() => void reload()}>
          Try again
        </Button>
      </div>
    );
  }

  // The released report keeps the results it was written about, so its words and numbers agree.
  const shown = view.released;
  const facts = shown ? shown.facts : view.facts;
  const reviewedLine = shown
    ? [
        shown.reviewedByName ? `Reviewed by ${shown.reviewedByName}` : "Reviewed by your Sanative team",
        sydneyDay(shown.reviewedAt ?? shown.generatedAt),
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <div className="space-y-4">
      <HealthCheckReportLink dateKey={view.facts.sources.find((source) => source.kind === "blood")?.latestDate ?? null} />
      <WholeHealthReportView
        facts={facts}
        narrative={shown ? shown.narrative : null}
        status={
          <Hero facts={view.facts}>
            <InsightStatus view={view} />
          </Hero>
        }
        reviewedLine={reviewedLine}
        carePlan={view.carePlan}
      />
    </div>
  );
}
