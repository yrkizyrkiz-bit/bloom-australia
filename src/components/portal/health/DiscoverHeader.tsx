"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useApi } from "@/hooks/useApi";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { useOverviewStyle } from "@/hooks/useOverviewStyle";
import { usePortalContext } from "@/hooks/usePortalContext";
import { usePortalHome } from "@/hooks/usePortalHome";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import { checkupSummaryLine, type Checkups } from "@/lib/portal/checkups";
import { discoverAssessments, type AssessmentCard } from "@/lib/portal/health-discover";
import { panelDayKey } from "@/lib/portal/insight-findings";
import { MEMBER_ROUTES, resolveHealthTab } from "@/lib/portal/navigation";
import { cn } from "@/lib/utils";

type Latest = { dexa: string | null; vo2: string | null; vald: string | null };

/** States where the member has something to do; their label is drawn as a button. */
const ACTION_STATES: ReadonlySet<AssessmentCard["state"]> = new Set(["book", "upgrade", "clinic"]);

/** Same photos and hover fills as the four Home result cards. */
const CARD_LOOK: Record<
  AssessmentCard["id"],
  { image: string; hover: string; darkHover: string }
> = {
  blood: {
    image: "/images/portal/results/biomarkers.jpg",
    hover: "linear-gradient(167deg, #194737 -3.36%, #3b5b50 33.89%, #3b5b50 79.75%, #194737 95.99%)",
    darkHover: "linear-gradient(167deg, #3a0a0a -3.36%, #e10600 48%, #7a1010 95.99%)",
  },
  dexa: {
    image: "/images/portal/results/dexa.jpg",
    hover: "linear-gradient(167deg, #5c4a3d -3.36%, #8a5a42 48%, #5c4a3d 95.99%)",
    darkHover: "linear-gradient(167deg, #5c4a3d -3.36%, #8a5a42 48%, #5c4a3d 95.99%)",
  },
  vo2: {
    image: "/images/portal/results/vo2.jpg",
    hover: "linear-gradient(167deg, #1d4a45 -3.36%, #1f6f68 52%, #1d4a45 95.99%)",
    darkHover: "linear-gradient(167deg, #0f3d38 -3.36%, #1f6f68 52%, #0f3d38 95.99%)",
  },
  vald: {
    image: "/images/portal/results/vald.jpg",
    hover: "linear-gradient(167deg, #2c3628 -3.36%, #5c7a52 48%, #34412f 95.99%)",
    darkHover: "linear-gradient(167deg, #3a0a0a -3.36%, #e10600 48%, #4a1010 95.99%)",
  },
};

/**
 * Loop layout, top of Health: the Discover heading and one card per
 * assessment. Shown on the Biomarkers tab only, which is where Health opens.
 */
export function DiscoverHeader() {
  const pathname = usePathname() || "";
  const loopLayout = useLoopLayout();
  const { user } = useAuth();
  const [style] = useOverviewStyle(user?.id);
  const dark = style === "dark";
  const { data: portal } = usePortalContext();
  const onLanding = resolveHealthTab(pathname) === "biomarkers" && !pathname.includes("/learn");
  const show = loopLayout && onLanding && Boolean(portal) && hasPortalFeature(portal, "biomarkerResults");
  const { data: home } = usePortalHome();
  const { data: assessments } = useApi<{ latest: Latest }>(show ? "/api/portal/health/assessments" : null);
  // Where this plan year's check-ups stand. The header still shows if this does not load.
  const { data: checkupData } = useApi<{ checkups: Checkups }>(show ? "/api/portal/checkups" : null);
  const checkupLine = checkupSummaryLine(checkupData?.checkups);

  if (!show || !home || !assessments) return null;

  const summary = home.stats?.biomarkerSummary;
  const cards = discoverAssessments({
    planTier: home.loop?.planTier ?? null,
    // The day comes from the results themselves, so it matches the Results Summary below.
    blood: summary ? { tested: summary.counts.tested, panelDateKey: panelDayKey(summary) } : null,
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
        {checkupLine ? <p className="mt-2 text-sm font-medium text-foreground">{checkupLine}</p> : null}
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:gap-3">
        {cards.map((card) => {
          const look = CARD_LOOK[card.id];
          return (
            <li key={card.id} className="min-w-0">
              <Link
                href={card.href}
                className="flex h-full min-h-[6.5rem] items-center gap-3 overflow-hidden rounded-xl p-4 text-white outline-none transition-opacity hover:opacity-95 focus-visible:ring-2 focus-visible:ring-[#e10600]"
                style={{ backgroundImage: dark ? look.darkHover : look.hover }}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-base font-medium leading-tight text-white">{card.name}</span>
                  <span className="text-xs leading-snug text-white/85">{card.detail}</span>
                  <span
                    className={cn(
                      "mt-auto pt-2 text-xs font-medium text-white",
                      ACTION_STATES.has(card.state) ? "underline underline-offset-2" : null
                    )}
                  >
                    {card.statusLabel}
                  </span>
                </span>
                <img
                  src={look.image}
                  alt=""
                  className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-[0_10px_12px_rgba(0,0,0,0.18)]"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
