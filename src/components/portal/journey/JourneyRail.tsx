"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { stepStateLabel, type CareJourneyStepView } from "@/lib/portal/care-journey";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { JourneyStepFrame, journeyCardStyle, plainJourneyCardStyle } from "./JourneyStepFrame";
import { ConsultationVideo } from "./ConsultationVideo";
import { RescheduleVisitButton } from "./RescheduleVisitButton";

/** The health-check steps. A click opens that step's action. */
export function JourneyRail({
  steps,
  showPlanLink = true,
  showHeading = true,
  planHref,
  actionPlanTitle,
  foldCompleted = false,
  plain = false,
  onRescheduled,
}: {
  steps: CareJourneyStepView[];
  showPlanLink?: boolean;
  showHeading?: boolean;
  planHref?: string;
  /** The member's own name for the action plan step. Replaces only the default title, never one staff wrote. */
  actionPlanTitle?: string;
  /** Hide done and skipped steps behind a "Show completed steps" button. Step numbers do not change. */
  foldCompleted?: boolean;
  /** Loop layout: plain cards in the portal's theme colours, and the heading "Your care plan". */
  plain?: boolean;
  onRescheduled?: () => void;
}) {
  const [showCompleted, setShowCompleted] = useState(false);
  const completedCount = steps.filter((step) => step.state === "DONE" || step.state === "SKIPPED").length;
  const folding = foldCompleted && completedCount > 0 && completedCount < steps.length;
  return (
    <section className="rounded-xl border border-border bg-card p-5" aria-labelledby={showHeading ? "care-journey-heading" : undefined}>
      {showHeading || showPlanLink ? (
        <div className="mb-4 flex items-start justify-between gap-3">
          {showHeading ? (
            <div>
              <h2 id="care-journey-heading" className="font-serif text-xl text-foreground">
                {plain ? "Your care plan" : "Your Journey"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {plain ? "The steps your care team has set, in order." : "The steps in your health check."}
              </p>
            </div>
          ) : (
            <span />
          )}
          {showPlanLink ? (
            <Link href={MEMBER_ROUTES.journey} className="shrink-0 text-sm font-medium text-primary">
              Open plan
            </Link>
          ) : null}
        </div>
      ) : null}
      {folding ? (
        <button
          type="button"
          aria-expanded={showCompleted}
          onClick={() => setShowCompleted((value) => !value)}
          className="mb-3 text-sm font-medium text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]"
        >
          {showCompleted ? "Hide completed steps" : `Show completed steps (${completedCount})`}
        </button>
      ) : null}
      <ol className={plain ? "max-w-2xl" : "max-w-lg"}>
        {steps.map((step, index) => {
          if (folding && !showCompleted && (step.state === "DONE" || step.state === "SKIPPED")) return null;
          const href = planHref && step.stepType === "ACTION_PLAN" && step.action.href ? planHref : step.action.href;
          const style = plain ? plainJourneyCardStyle(step.state) : journeyCardStyle(index, step.state, step.stepType);
          const title =
            actionPlanTitle && step.stepType === "ACTION_PLAN" && step.title === "Action plan"
              ? actionPlanTitle
              : step.title;
          const body = (
            <>
              <p className={cn("text-[10px] font-bold uppercase tracking-[0.16em]", style.muted)}>
                {String(index + 1).padStart(2, "0")} · {stepStateLabel(step.state)}
              </p>
              <p className="mt-1 font-serif text-lg leading-tight">{title}</p>
              {step.visit ? (
                <p className={cn("mt-1 text-sm leading-snug", style.muted)}>
                  {step.visit.when}
                  <span className="block">{step.visit.detail}</span>
                </p>
              ) : step.note ? (
                <p className={cn("mt-1 text-sm leading-snug", style.muted)}>{step.note}</p>
              ) : null}
              {step.visit?.bookingId && step.visit.video ? (
                <ConsultationVideo
                  bookingId={step.visit.bookingId}
                  video={step.visit.video}
                  className={cn("mt-2 block text-sm", style.muted)}
                />
              ) : null}
              {step.visit?.bookingId ? (
                <RescheduleVisitButton
                  visit={step.visit}
                  onDone={onRescheduled}
                  className={cn("mt-2 text-sm font-medium", style.muted)}
                />
              ) : (
                <p className={cn("mt-2 text-sm font-medium", style.muted)}>{step.action.label}</p>
              )}
            </>
          );
          return (
            <JourneyStepFrame key={step.id} index={index} state={step.state} stepType={step.stepType} last={index === steps.length - 1} plain={plain}>
              {href && !step.visit?.bookingId ? (
                <Link href={href} className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]">
                  {body}
                </Link>
              ) : (
                body
              )}
            </JourneyStepFrame>
          );
        })}
      </ol>
    </section>
  );
}
