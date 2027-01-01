"use client";

import { useEffect } from "react";
import { CalendarRange } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { ActionPlanPurchase } from "@/components/portal/journey/ActionPlanPurchase";
import { JourneyRail } from "@/components/portal/journey/JourneyRail";
import type { MemberCareJourney } from "@/lib/portal/care-journey";
import { actionPlanName, actionPlanTagline } from "@/lib/portal/loop-view";
import type { PlanTier } from "@/lib/portal/plan-level";

/** The published health-check plan, including the action-plan services. */
export default function JourneyPage() {
  const { data, isLoading, error, refetch } = useApi<{
    journey: MemberCareJourney | null;
    planTier?: PlanTier | null;
  }>("/api/portal/journey");
  const journey = data?.journey ?? null;
  // The plan is named for the member's package only where the loop layout is on.
  const loopLayout = useLoopLayout();
  const planTier = loopLayout ? (data?.planTier ?? null) : null;
  const planTitle = actionPlanName(planTier);
  const planTagline = actionPlanTagline(planTier);
  const hasServices = Boolean(journey?.actionPlan.services.length);

  useEffect(() => {
    if (!journey || window.location.hash !== "#action-plan") return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById("action-plan")?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hasServices, journey]);

  if (isLoading && !data) return <ListPageSkeleton label="Loading your journey" />;

  if (error) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="Your Journey" description="The steps in your health check." />
        <PortalErrorState title="We could not load your journey" onRetry={refetch} />
      </div>
    );
  }

  if (!journey) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="Your Journey" description="The steps in your health check." />
        <PortalEmptyState
          icon={CalendarRange}
          title="Your journey is not published yet"
          message="When your health check is underway, the steps appear here."
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PortalPageHeader title="Your Journey" description="The steps in your health check." />
      <JourneyRail
        steps={journey.steps}
        showPlanLink={false}
        showHeading={false}
        planHref="#action-plan"
        actionPlanTitle={planTier ? planTitle : undefined}
        onRescheduled={() => void refetch()}
      />
      {hasServices ? (
        <ActionPlanPurchase
          services={journey.actionPlan.services}
          serviceIds={journey.actionPlan.serviceIds}
          totalLabel={journey.actionPlan.totalLabel}
          title={planTitle}
          tagline={planTagline}
        />
      ) : (
        <section id="action-plan" className="scroll-mt-24 rounded-xl border border-border bg-card p-5">
          <h2 className="font-serif text-xl text-foreground">{planTitle}</h2>
          {planTagline ? <p className="mt-1 text-sm font-medium text-foreground">{planTagline}</p> : null}
          <p className="mt-1 text-sm text-muted-foreground">
            Your care team has not added services to this plan yet.
          </p>
        </section>
      )}
    </div>
  );
}
