"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalContext } from "@/hooks/usePortalContext";
import { usePortalHome } from "@/hooks/usePortalHome";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import { StatusBadge } from "@/components/portal/status/StatusBadge";
import type { BiomarkerSummary } from "@/lib/biomarkers/status/summary";
import {
  buildInsightFindings,
  dateReviewLine,
  findingPlanLink,
  pickInsightsDate,
  suboptimalUpgradeLine,
  withFindingChanges,
  type InsightFinding,
  type InsightsDate,
} from "@/lib/portal/insight-findings";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { formatDateKey } from "@/lib/portal/timeline";

type InsightsPayload = {
  dates: InsightsDate[];
  selected: string | null;
  summary: BiomarkerSummary | null;
  previous: { dateKey: string; summary: BiomarkerSummary } | null;
};

const DATE_PARAM = "date";

/**
 * Loop layout, top of Insights: the Restore heading, one control for which
 * blood test is shown, where the doctor's review of it stands, and its
 * results grouped into findings. The doctor's report below follows the same
 * test, through the ?date= address parameter both read.
 */
export function InsightFindings() {
  const loopLayout = useLoopLayout();
  const { data: portal } = usePortalContext();
  const { data: home } = usePortalHome();
  const router = useRouter();
  const pathname = usePathname() || MEMBER_ROUTES.reports;
  const searchParams = useSearchParams();
  const requested = searchParams?.get(DATE_PARAM)?.trim() || null;
  const show = loopLayout && Boolean(portal) && hasPortalFeature(portal, "biomarkerResults");
  const { data } = useApi<InsightsPayload>(
    show ? `/api/portal/insights${requested ? `?${DATE_PARAM}=${encodeURIComponent(requested)}` : ""}` : null
  );
  if (!show || !home || !data) return null;

  const selected = pickInsightsDate(data.dates, data.selected);
  const index = selected ? data.dates.findIndex((item) => item.dateKey === selected.dateKey) : -1;
  const isNewest = index === 0;
  const older = index >= 0 ? (data.dates[index + 1] ?? null) : null;
  const newer = index > 0 ? data.dates[index - 1] : null;

  const goTo = (dateKey: string | null) => {
    const next = new URLSearchParams(searchParams?.toString() ?? "");
    // The newest test needs no parameter, so the plain address always opens on it.
    if (!dateKey || dateKey === data.dates[0]?.dateKey) next.delete(DATE_PARAM);
    else next.set(DATE_PARAM, dateKey);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const base = buildInsightFindings(data.summary);
  const previous = data.previous ? buildInsightFindings(data.previous.summary) : null;
  const findings = base && data.previous ? withFindingChanges(base, previous, formatDateKey(data.previous.dateKey)) : base;

  const planTier = home.loop?.planTier ?? null;
  const steps = home.journey?.steps ?? [];
  const upgrade = findings && isNewest ? suboptimalUpgradeLine(planTier, findings.suboptimalCount) : null;
  const reviewLine = selected
    ? dateReviewLine({
        review: selected.review,
        isNewest,
        consultDone: Boolean(home.loop?.restore?.resultsConsultDone),
        reviewedOnLabel: selected.review.reviewedOn ? formatDateKey(selected.review.reviewedOn) : null,
      })
    : "Your results are not in yet. Your findings appear here as soon as they are.";

  const row = (finding: InsightFinding) => {
    const plan = findingPlanLink({ status: finding.status, steps, planTier });
    return (
      <li key={`${finding.status}-${finding.key}`} className="rounded-xl border border-border bg-card p-4">
        <Link
          href={finding.href}
          className="block font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#e10600]"
        >
          {finding.title}
        </Link>
        <p className="mt-1 text-sm text-muted-foreground">{finding.markers}</p>
        {finding.change ? <p className="mt-1 text-xs text-muted-foreground">{finding.change}</p> : null}
        {finding.promptReview ? (
          <p className="mt-1 text-sm font-medium text-foreground">Your doctor will go through this with you first.</p>
        ) : null}
        {isNewest ? (
          <Link href={plan.href} className="mt-2 inline-block text-sm font-medium text-primary underline underline-offset-2">
            {plan.label}
          </Link>
        ) : null}
      </li>
    );
  };

  return (
    <section aria-label="Restore" className="space-y-5">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">02 · Restore</p>
        <h1 className="mt-1 font-serif text-2xl text-foreground sm:text-3xl">Insights</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground sm:text-base">
          What your results mean, most pressing first. For the numbers, open{" "}
          <Link href={MEMBER_ROUTES.biomarkers} className="font-medium text-primary underline underline-offset-2">
            Health
          </Link>
          .
        </p>
      </div>

      {selected ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
          <button
            type="button"
            aria-label="Earlier blood test"
            disabled={!older}
            onClick={() => goTo(older?.dateKey ?? null)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-[#e10600] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <p className="min-w-0 flex-1 text-center text-sm font-medium text-foreground">
            Blood test of {formatDateKey(selected.dateKey)}
            {findings ? (
              <span className="font-normal text-muted-foreground">
                {" "}
                · {findings.tested} {findings.tested === 1 ? "marker" : "markers"}
              </span>
            ) : null}
            {data.dates.length > 1 ? (
              <span className="block text-xs font-normal text-muted-foreground">
                {isNewest ? "Latest" : "Earlier test"} · {data.dates.length - index} of {data.dates.length}
              </span>
            ) : null}
          </p>
          <button
            type="button"
            aria-label="Later blood test"
            disabled={!newer}
            onClick={() => goTo(newer?.dateKey ?? null)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-[#e10600] disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : null}

      {reviewLine ? <p className="text-sm font-medium text-foreground">{reviewLine}</p> : null}

      {findings && findings.outOfRange.length > 0 ? (
        <div className="space-y-2">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-medium text-foreground">
            <StatusBadge status="out_of_range" />
            <span>{findings.outOfRangeCount} to discuss with your doctor</span>
          </h2>
          <ul className="grid gap-2 md:grid-cols-2">{findings.outOfRange.map(row)}</ul>
        </div>
      ) : null}

      {findings && findings.suboptimal.length > 0 ? (
        <div className="space-y-2">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-medium text-foreground">
            <StatusBadge status="suboptimal" />
            <span>{findings.suboptimalCount} to keep an eye on</span>
          </h2>
          <ul className="grid gap-2 md:grid-cols-2">{findings.suboptimal.map(row)}</ul>
          {upgrade ? (
            <p className="text-sm text-muted-foreground">
              <Link href={upgrade.href} className="font-medium text-primary underline underline-offset-2">
                {upgrade.label}
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      {findings && findings.optimalCount > 0 ? (
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-medium text-foreground">
            <StatusBadge status="optimal" />
            <span>
              {findings.optimalCount} {findings.optimalCount === 1 ? "result" : "results"} going well
            </span>
          </h2>
          {findings.optimalSystems.length > 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">All optimal: {findings.optimalSystems.join(", ")}.</p>
          ) : null}
          <Link
            href={MEMBER_ROUTES.biomarkers}
            className="mt-2 inline-block text-sm font-medium text-primary underline underline-offset-2"
          >
            View every result
          </Link>
        </div>
      ) : null}
    </section>
  );
}
