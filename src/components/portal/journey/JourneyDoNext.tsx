"use client";

import { useState } from "react";
import Link from "next/link";
import { usePortalHome } from "@/hooks/usePortalHome";
import { planTasks } from "@/lib/portal/care-journey";
import { clinicComingUpTasks } from "@/lib/portal/clinic-coming-up";
import { healthCheckComingUpTask } from "@/lib/portal/health-check-membership-shared";
import { completedStepTitles, journeyAddOns } from "@/lib/portal/journey-panels";
import { orderNextSteps } from "@/lib/portal/next-step";
import { applyLeadOverride } from "@/lib/portal/next-step-override";

const FILLED =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]";
const OUTLINE =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-foreground px-6 text-sm font-semibold text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-[#e10600]";

/**
 * Loop layout, Journey: everything the member has to do, in the same order
 * Home uses, then optional add-ons, then a link that shows finished steps.
 * The first row is Home's "Do this next".
 */
export function JourneyDoNext() {
  const { data: home } = usePortalHome();
  const [showCompleted, setShowCompleted] = useState(false);
  if (!home) return null;

  const steps = home.journey?.steps ?? [];
  const ordered = applyLeadOverride(
    orderNextSteps({
      journeyTasks: planTasks(steps).tasks,
      journeyStepTypes: Object.fromEntries(steps.map((step) => [step.id, step.stepType])),
      // Ready results stay listed here until the member opens them from Home or Health.
      clinicTasks: clinicComingUpTasks(home.dexa ?? null, home.vo2 ?? null, {
        dexaResultsViewed: false,
        vo2ResultsViewed: false,
        doctorConsult: home.doctorConsult ?? null,
        nutritionConsult: home.nutritionConsult ?? null,
      }),
      renewTask: healthCheckComingUpTask(home.healthCheck ?? null),
      currentStage: home.loop?.current ?? null,
      promptReviewCount: home.stats?.biomarkerSummary?.counts.promptReview ?? 0,
    }),
    home.nextStepOverride?.leadKey ?? null
  );
  const rows = ordered.lead ? [ordered.lead, ...ordered.others] : [];
  const addOns = journeyAddOns(
    home.journey?.actionPlan?.services ?? [],
    rows.map((row) => row.title)
  );
  const completed = completedStepTitles(steps);
  let number = 0;

  return (
    <section aria-labelledby="do-next-heading" className="rounded-[28px] border border-border bg-card p-6 sm:p-8">
      <h2 id="do-next-heading" className="font-serif text-3xl text-foreground">
        Do next
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Ordered by what your doctor needs first, not by date.
        {ordered.overridden ? " Your doctor has asked for the first one." : ""}
      </p>

      <ol className="mt-5 divide-y divide-border border-y border-border">
        {rows.length === 0 && addOns.length === 0 ? (
          <li className="py-5 text-sm text-foreground">Nothing is due right now.</li>
        ) : null}
        {rows.map((task) => {
          const waiting = task.kind === "review";
          if (!waiting) number += 1;
          return (
            <li key={task.id} className="flex items-center gap-4 py-5">
              <span aria-hidden className="w-5 shrink-0 text-center font-serif text-xl text-foreground">
                {waiting ? "·" : number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-foreground">{task.title}</span>
                {task.detail ? <span className="mt-0.5 block text-sm text-muted-foreground">{task.detail}</span> : null}
              </span>
              {waiting ? (
                <span className="shrink-0 text-sm text-muted-foreground">In review</span>
              ) : task.href ? (
                <Link href={task.href} className={FILLED}>
                  {task.actionLabel}
                </Link>
              ) : (
                <span className="shrink-0 text-sm text-muted-foreground">{task.actionLabel}</span>
              )}
            </li>
          );
        })}
        {addOns.map((addOn) => (
          <li key={`add-${addOn.id}`} className="flex items-center gap-4 py-5">
            <span aria-hidden className="w-5 shrink-0 text-center text-xl text-foreground">
              +
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-foreground">{addOn.title}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{addOn.detail}</span>
            </span>
            <Link href={addOn.href} className={OUTLINE}>
              {addOn.actionLabel}
            </Link>
          </li>
        ))}
        {showCompleted
          ? completed.map((step) => (
              <li key={`done-${step.id}`} className="flex items-center gap-4 py-4 text-muted-foreground">
                <span aria-hidden className="w-5 shrink-0 text-center text-base">
                  ✓
                </span>
                <span className="min-w-0 flex-1 text-sm">{step.title}</span>
                <span className="shrink-0 text-sm">Done</span>
              </li>
            ))
          : null}
      </ol>

      {completed.length > 0 ? (
        <button
          type="button"
          aria-expanded={showCompleted}
          onClick={() => setShowCompleted((value) => !value)}
          className="mt-5 text-sm font-semibold text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]"
        >
          {showCompleted ? "Hide completed steps" : "Show completed steps"}
        </button>
      ) : null}
    </section>
  );
}
