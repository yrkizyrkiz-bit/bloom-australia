"use client";

import Link from "next/link";
import { usePortalHome } from "@/hooks/usePortalHome";
import { planTasks } from "@/lib/portal/care-journey";
import { clinicComingUpTasks } from "@/lib/portal/clinic-coming-up";
import { healthCheckComingUpTask } from "@/lib/portal/health-check-membership-shared";
import { orderNextSteps } from "@/lib/portal/next-step";
import { applyLeadOverride } from "@/lib/portal/next-step-override";

/**
 * Loop layout, Journey: everything the member has to do, in the same order
 * Home uses. The first row is Home's "Do this next".
 */
export function JourneyDoNext() {
  const { data: home } = usePortalHome();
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

  return (
    <section aria-labelledby="do-next-heading" className="rounded-xl border border-border bg-card p-5">
      <h2 id="do-next-heading" className="font-serif text-xl text-foreground">
        Do next
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Ordered by what your doctor needs first, not by date.
        {ordered.overridden ? " Your doctor has asked for the first one." : ""}
      </p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-foreground">Nothing is due right now.</p>
      ) : (
        <ol className="mt-3 divide-y divide-border">
          {rows.map((task, index) => {
            const waiting = task.kind === "review";
            return (
              <li key={task.id} className="flex items-center gap-3 py-3">
                <span
                  aria-hidden
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-medium text-muted-foreground"
                >
                  {waiting ? "·" : index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground">{task.title}</span>
                  {task.detail ? <span className="mt-0.5 block text-xs text-muted-foreground">{task.detail}</span> : null}
                </span>
                {task.href ? (
                  <Link
                    href={task.href}
                    className="shrink-0 text-sm font-medium text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]"
                  >
                    {task.actionLabel}
                  </Link>
                ) : (
                  <span className="shrink-0 text-sm text-muted-foreground">{task.actionLabel}</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
