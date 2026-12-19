"use client";

import { AlertCircle, CheckCircle2, CircleDashed, Hourglass, RefreshCw, Sparkles } from "lucide-react";
import { GeorgeReportLoader } from "@/components/dashboard/GeorgeReportLoader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWholeHealthReport } from "@/hooks/useWholeHealthReport";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { cn } from "@/lib/utils";
import type { WholeHealthFacts, WholeHealthMemberView } from "@/lib/whole-health/types";
import { WholeHealthReportView } from "./WholeHealthReportView";
import "@/components/promo/sage-atmosphere.css";

const LOADER_MESSAGES = [
  "Gathering everything on your file",
  "Reading each result with its date",
  "Looking for what connects across your health areas",
  "Checking every number against your results",
  "Writing your report for practitioner review",
] as const;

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
  return (
    <div className="sage-atmosphere overflow-hidden rounded-3xl">
      <div className="sage-atmosphere__bg" aria-hidden />
      <div className="sage-atmosphere__glow" aria-hidden />
      <div className="sage-atmosphere__noise" aria-hidden />
      <div className="sage-atmosphere__inner space-y-5 p-5 sm:p-8">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[#3a4c2c]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            Written by George, reviewed by your practitioner
          </p>
          <h1 className="mt-2 font-serif text-3xl leading-tight text-[#173c32] sm:text-4xl">Whole health report</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#173c32]/80 sm:text-[15px]">
            Your blood tests, body scan, fitness and strength testing and health background, read together across six
            areas of your health.
          </p>
        </div>

        <ul className="flex flex-wrap gap-2" aria-label="What is on your file">
          {facts.sources.map((source) => (
            <li
              key={source.kind}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs",
                source.onFile
                  ? "border-[#173c32]/20 bg-white/70 text-[#173c32]"
                  : "border-dashed border-[#173c32]/25 text-[#173c32]/70"
              )}
            >
              {source.onFile ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              ) : (
                <CircleDashed className="h-3.5 w-3.5 shrink-0" aria-hidden />
              )}
              <span className="font-medium">{source.label}</span>
              <span>{source.onFile ? dayKeyLabel(source.latestDate) : "Not on file"}</span>
            </li>
          ))}
          <li
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs",
              facts.profile.backgroundOnFile
                ? "border-[#173c32]/20 bg-white/70 text-[#173c32]"
                : "border-dashed border-[#173c32]/25 text-[#173c32]/70"
            )}
          >
            {facts.profile.backgroundOnFile ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
            ) : (
              <CircleDashed className="h-3.5 w-3.5 shrink-0" aria-hidden />
            )}
            <span className="font-medium">Health background</span>
            <span>
              {facts.profile.backgroundCompleted
                ? "Completed"
                : facts.profile.backgroundOnFile
                  ? "Partly filled in"
                  : "Not filled in"}
            </span>
          </li>
        </ul>

        {children}
      </div>
    </div>
  );
}

/** Where George's insights stand, and the one thing the member can do about it. */
function InsightStatus({
  view,
  error,
  onGenerate,
}: {
  view: WholeHealthMemberView;
  error: string | null;
  onGenerate: () => void;
}) {
  const { released, inReview, canGenerate, blockedReason } = view;
  const box = "rounded-2xl border border-[#173c32]/15 bg-white/75 p-4 text-[#173c32] sm:p-5";
  const ask = (label: string) => (
    <Button
      type="button"
      onClick={onGenerate}
      className="h-11 w-full rounded-full bg-[#173c32] px-5 text-white hover:bg-[#173c32]/90 sm:w-auto"
    >
      <Sparkles className="mr-2 h-4 w-4" aria-hidden />
      {label}
    </Button>
  );

  return (
    <div className="space-y-3">
      {error && (
        <div role="alert" className={cn(box, "flex items-start gap-3")}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="min-w-0 text-sm">
            <p className="font-medium">George could not finish your report</p>
            <p className="mt-1 text-[#173c32]/80">{error} Nothing was changed. You can ask again.</p>
          </div>
        </div>
      )}

      {inReview && (
        <div className={cn(box, "flex items-start gap-3")}>
          <Hourglass className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="min-w-0 text-sm">
            <p className="font-medium">
              {released ? "An updated report is with your practitioner" : "George's insights are with your practitioner"}
            </p>
            <p className="mt-1 leading-relaxed text-[#173c32]/80">
              George wrote {released ? "an update" : "your report"} on {sydneyDay(inReview.generatedAt)}. A Sanative
              health practitioner checks it against your results before you see it, and we will let you know when it is
              ready.{" "}
              {released
                ? "Until then, your last reviewed report is below."
                : "Until then, every result on your file is set out below by health area."}
            </p>
          </div>
        </div>
      )}

      {released?.outOfDate && !inReview && (
        <div className={cn(box, "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between")}>
          <div className="flex min-w-0 items-start gap-3 text-sm">
            <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div className="min-w-0">
              <p className="font-medium">Your file has changed since this report</p>
              <p className="mt-1 leading-relaxed text-[#173c32]/80">
                This report was written on {sydneyDay(released.generatedAt)} and shows your results as they stood then.
                Ask George for an update to bring in what is new.
              </p>
            </div>
          </div>
          {canGenerate && <div className="shrink-0">{ask("Update my report")}</div>}
        </div>
      )}

      {!released && !inReview && (
        <div className={cn(box, "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between")}>
          <div className="min-w-0 text-sm">
            <p className="font-medium">
              {canGenerate ? "Ask George to read your results together" : "George's insights"}
            </p>
            <p className="mt-1 leading-relaxed text-[#173c32]/80">
              {canGenerate
                ? "George looks across everything on your file for what is going well, what matters most and how your results connect. A Sanative health practitioner reviews what he writes before you see it."
                : blockedReason}
            </p>
          </div>
          {canGenerate && <div className="shrink-0">{ask(error ? "Ask George again" : "Ask George for my insights")}</div>}
        </div>
      )}

      {released && !released.outOfDate && !inReview && error && canGenerate && <div>{ask("Ask George again")}</div>}
    </div>
  );
}

/** The Whole health report tab. */
export function WholeHealthReportPanel() {
  const { view, loading, loadError, generating, error, generate, reload } = useWholeHealthReport();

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
        shown.reviewedByName ? `Reviewed by ${shown.reviewedByName}` : "Reviewed by a Sanative health practitioner",
        sydneyDay(shown.reviewedAt ?? shown.generatedAt),
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  const status = generating ? (
    <GeorgeReportLoader
      eyebrow="Whole health report"
      description="George is reading your blood tests, scans, fitness testing and health background together, and checking every number he mentions against your results."
      timingNote="This usually takes 3 to 6 minutes. You can leave this page and come back."
      messages={LOADER_MESSAGES}
    />
  ) : (
    <div className="space-y-4">
      <Hero facts={view.facts}>
        <InsightStatus view={view} error={error} onGenerate={() => void generate()} />
      </Hero>
    </div>
  );

  return (
    <WholeHealthReportView
      facts={facts}
      narrative={shown ? shown.narrative : null}
      status={status}
      reviewedLine={reviewedLine}
    />
  );
}
