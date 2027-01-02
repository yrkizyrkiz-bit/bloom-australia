"use client";

import Link from "next/link";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalContext } from "@/hooks/usePortalContext";
import { usePortalHome } from "@/hooks/usePortalHome";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import { StatusBadge } from "@/components/portal/status/StatusBadge";
import {
  buildInsightFindings,
  findingPlanLink,
  reviewStatus,
  suboptimalUpgradeLine,
  type InsightFinding,
} from "@/lib/portal/insight-findings";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { formatDateKey } from "@/lib/portal/timeline";

/**
 * Loop layout, top of Insights: the Restore heading, where the doctor's
 * review stands, and the member's results grouped into findings. It is built
 * from results alone, so it shows before the doctor's report is approved.
 */
export function InsightFindings() {
  const loopLayout = useLoopLayout();
  const { data: portal } = usePortalContext();
  const { data: home } = usePortalHome();
  const show = loopLayout && Boolean(portal) && hasPortalFeature(portal, "biomarkerResults");
  if (!show || !home) return null;

  const findings = buildInsightFindings(home.stats?.biomarkerSummary);
  const review = reviewStatus(home.loop?.restore);
  const planTier = home.loop?.planTier ?? null;
  const steps = home.journey?.steps ?? [];
  const upgrade = findings ? suboptimalUpgradeLine(planTier, findings.suboptimalCount) : null;
  const panelDay = findings?.panelDate ? formatDateKey(findings.panelDate) : "";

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
        {finding.promptReview ? (
          <p className="mt-1 text-sm font-medium text-foreground">Your doctor will go through this with you first.</p>
        ) : null}
        <Link href={plan.href} className="mt-2 inline-block text-sm font-medium text-primary underline underline-offset-2">
          {plan.label}
        </Link>
      </li>
    );
  };

  return (
    <section aria-label="Restore" className="space-y-5">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">02 · Restore</p>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground sm:text-base">
          What your results mean, most pressing first. For the numbers, open{" "}
          <Link href={MEMBER_ROUTES.biomarkers} className="font-medium text-primary underline underline-offset-2">
            Health
          </Link>
          .
        </p>
        {review ? <p className="mt-2 text-sm font-medium text-foreground">{review.line}</p> : null}
        {findings ? (
          <p className="mt-1 text-xs text-muted-foreground">
            {panelDay ? `Blood test of ${panelDay} · ` : ""}
            {findings.tested} {findings.tested === 1 ? "marker" : "markers"}
          </p>
        ) : null}
      </div>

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
