"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApi } from "@/hooks/useApi";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalContext } from "@/hooks/usePortalContext";
import { usePortalHome } from "@/hooks/usePortalHome";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import { discoverAssessments, type AssessmentCard } from "@/lib/portal/health-discover";
import { MEMBER_ROUTES, resolveHealthTab } from "@/lib/portal/navigation";
import { cn } from "@/lib/utils";

type Latest = { dexa: string | null; vo2: string | null; vald: string | null };

/** States where the member has something to do; their label is drawn as a button. */
const ACTION_STATES: ReadonlySet<AssessmentCard["state"]> = new Set(["book", "upgrade", "clinic"]);

/**
 * Loop layout, top of Health: the Discover heading and one card per
 * assessment. Shown on the Biomarkers tab only, which is where Health opens.
 */
export function DiscoverHeader() {
  const pathname = usePathname() || "";
  const loopLayout = useLoopLayout();
  const { data: portal } = usePortalContext();
  const onLanding = resolveHealthTab(pathname) === "biomarkers" && !pathname.includes("/learn");
  const show = loopLayout && onLanding && Boolean(portal) && hasPortalFeature(portal, "biomarkerResults");
  const { data: home } = usePortalHome();
  const { data: assessments } = useApi<{ latest: Latest }>(show ? "/api/portal/health/assessments" : null);

  if (!show || !home || !assessments) return null;

  const summary = home.stats?.biomarkerSummary;
  const cards = discoverAssessments({
    planTier: home.loop?.planTier ?? null,
    blood: summary ? { tested: summary.counts.tested, panelDateKey: summary.panelDate } : null,
    dexa: home.dexa ?? null,
    vo2: home.vo2 ?? null,
    latest: assessments.latest,
  });

  return (
    <section aria-label="Discover" className="space-y-3">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">01 · Discover</p>
        <h1 className="mt-1 font-serif text-2xl text-foreground sm:text-3xl">Health</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground sm:text-base">
          Everything we measured, in one place. For what it means, open{" "}
          <Link href={MEMBER_ROUTES.reports} className="font-medium text-primary underline underline-offset-2">
            Insights
          </Link>
          .
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:gap-3">
        {cards.map((card) => (
          <li key={card.id} className="min-w-0">
            <Link
              href={card.href}
              className="flex h-full min-h-[6.5rem] flex-col gap-1 rounded-xl border border-border bg-card p-4 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-[#e10600]"
            >
              <span className="text-base font-medium leading-tight text-foreground">{card.name}</span>
              <span className="text-xs leading-snug text-muted-foreground">{card.detail}</span>
              <span
                className={cn(
                  "mt-auto pt-2 text-xs font-medium",
                  ACTION_STATES.has(card.state) ? "text-primary underline underline-offset-2" : "text-foreground"
                )}
              >
                {card.statusLabel}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
