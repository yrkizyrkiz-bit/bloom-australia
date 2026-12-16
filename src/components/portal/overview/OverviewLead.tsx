"use client";

import Link from "next/link";
import { GeorgeMascot } from "@/components/george/GeorgeMascot";
import { useApi } from "@/hooks/useApi";
import { GEORGE_NAME } from "@/lib/george";
import {
  planTasks,
  stepStateLabel,
  type CareJourneyStepType,
  type MemberCareJourney,
  type PlanTask,
} from "@/lib/portal/care-journey";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { ConsultationVideo } from "@/components/portal/journey/ConsultationVideo";
import { RescheduleVisitButton } from "@/components/portal/journey/RescheduleVisitButton";

type OverviewLeadProps = {
  firstName: string;
  healthScore: number | null;
  testedCount: number;
  hasHealthScore: boolean;
  biologicalAge: number | null;
  chronologicalAge: number | null;
};

/** Overview lead: the due journey step, then health score and biological age. */
export function OverviewLead({
  firstName,
  healthScore,
  testedCount,
  hasHealthScore,
  biologicalAge,
  chronologicalAge,
}: OverviewLeadProps) {
  const { data, isLoading: journeyLoading, refetch } = useApi<{ journey: MemberCareJourney | null }>(
    "/api/portal/journey"
  );
  const steps = data?.journey?.steps ?? [];
  const due = steps.filter((step) => step.state === "CURRENT" || step.state === "UPCOMING");
  const plan = planTasks(journeyLoading ? [] : steps);

  const ageGap =
    biologicalAge != null && chronologicalAge != null
      ? Math.round(chronologicalAge - biologicalAge)
      : null;

  return (
    <div className="space-y-5">
      <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">Hello, {firstName}</h1>

      <div className="grid items-stretch gap-4 md:grid-cols-2 md:gap-5">
        <section className="flex h-full flex-col rounded-[28px] border border-white/10 border-t-[3px] border-t-[#e10600] bg-gradient-to-br from-[#2c3628] via-[#1a1a1a] to-[#4a120e] p-4 text-white shadow-[0_22px_50px_-28px_rgba(26,26,26,0.7)] sm:p-5">
          <span className="inline-flex w-fit rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-[#f8f4ec]">
            Next step
          </span>
          <h2 className="mt-3 font-serif text-2xl leading-tight tracking-tight">{firstName}&apos;s health check</h2>
          {due.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-white/10 px-4 py-3 text-sm text-[#e6ebe3] md:my-auto">
              Your health check steps will show here once your plan is published.
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-1.5 md:flex-1 md:justify-evenly">
              {due.map((step) => {
                const row = (
                  <>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-white">{step.title}</span>
                      {step.visit ? (
                        <span className="mt-0.5 block truncate text-xs text-white/75">
                          {step.visit.when} · {step.visit.detail}
                        </span>
                      ) : null}
                    </span>
                    {step.visit?.bookingId && step.visit.video ? (
                      <ConsultationVideo
                        bookingId={step.visit.bookingId}
                        video={step.visit.video}
                        className="shrink-0 text-xs text-white/90"
                      />
                    ) : null}
                    {step.visit?.bookingId ? (
                      <RescheduleVisitButton
                        visit={step.visit}
                        onDone={() => void refetch()}
                        className="shrink-0 text-xs font-medium text-white/90"
                      />
                    ) : (
                      <span className="shrink-0 text-xs text-white/75">
                        {step.state === "CURRENT" ? step.action.label : stepStateLabel(step.state)}
                      </span>
                    )}
                  </>
                );
                const className = stepRowClass(step.stepType, step.state === "CURRENT");
                return (
                  <li key={step.id}>
                    {step.action.href ? (
                      <Link href={step.action.href} className={className}>
                        {row}
                      </Link>
                    ) : (
                      <div className={className}>{row}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <Link
            href={MEMBER_ROUTES.journey}
            className="mt-3 flex h-10 items-center justify-center text-sm font-medium text-[#f8f4ec] hover:text-white md:mt-4"
          >
            Open your journey
          </Link>
        </section>

        <div className="flex h-full min-w-0 flex-col gap-4 md:gap-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <InsightTile
              label="Health score"
              value={hasHealthScore && healthScore != null ? String(Math.round(healthScore)) : null}
              caption={testedCount > 0 ? `${testedCount} biomarkers` : "Waiting for results"}
              fill={hasHealthScore && healthScore != null ? healthScore / 100 : 0}
              tone="score"
            />
            <InsightTile
              label="Biological age"
              value={biologicalAge != null ? String(Math.round(biologicalAge)) : null}
              caption={
                ageGap == null
                  ? "Waiting for results"
                  : ageGap === 0
                    ? "Same as your age"
                    : `${Math.abs(ageGap)} years ${ageGap > 0 ? "younger" : "older"}`
              }
              fill={biologicalAge != null && chronologicalAge ? Math.min(1, biologicalAge / chronologicalAge) : 0}
              tone="ink"
            />
          </div>

          <section className="flex flex-col rounded-[28px] bg-gradient-to-br from-[#5c7a52] to-[#3d4f38] p-4 text-white shadow-[0_18px_40px_-24px_rgba(26,26,26,0.55)] sm:p-5 md:min-h-0 md:flex-1">
            <span className="inline-flex w-fit rounded-full bg-black/15 px-3 py-1 text-[11px] font-medium tracking-wide text-white">
              Coming up
            </span>
            <div className="mt-3 flex items-center gap-3">
              <GeorgeMascot size="sm" cropFace />
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#e6ebe3]">{GEORGE_NAME}</p>
                <p className="text-sm leading-snug text-white">
                  {journeyLoading ? "Checking your health check." : plan.advice}
                </p>
              </div>
            </div>
            {plan.tasks.length > 0 ? (
              <ul className="mt-3 flex flex-col gap-1.5 md:flex-1 md:justify-evenly">
                {plan.tasks.slice(0, 2).map((task) => (
                  <li key={task.id}>
                    <PlanTaskRow task={task} />
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}

function PlanTaskRow({ task }: { task: PlanTask }) {
  const className = "flex items-center justify-between gap-3 rounded-2xl bg-white/15 px-3 py-2.5";
  const body = (
    <>
      <span className="min-w-0 text-sm font-medium text-white">{task.title}</span>
      <span className="shrink-0 text-xs text-white/80">{task.actionLabel}</span>
    </>
  );
  return task.href ? (
    <Link href={task.href} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function stepRowClass(stepType: CareJourneyStepType, current: boolean) {
  const tone =
    stepType === "ONBOARDING"
      ? "border-[#a8bb9e] bg-[#5c7a52]/35"
      : stepType === "MEET_DOCTOR"
        ? "border-[#e6ebe3] bg-white/10"
        : stepType === "BLOOD_DRAW"
          ? "border-[#e10600] bg-[#e10600]/30"
          : stepType === "BIOMARKER_INSIGHTS"
            ? "border-[#7e9a72] bg-[#4a6243]/55"
            : stepType === "DOCTOR_CONSULT"
              ? "border-[#c17a58] bg-[#c17a58]/30"
              : stepType === "ACTION_PLAN"
                ? "border-white bg-[#1a1a1a]/40"
                : "border-[#cdd8c6] bg-white/10";
  return `flex items-center justify-between gap-3 rounded-2xl border-l-[3px] px-3 py-2 ${tone} ${current ? "ring-1 ring-white/50" : ""}`;
}

function InsightTile({
  label,
  value,
  caption,
  fill,
  tone,
}: {
  label: string;
  value: string | null;
  caption: string;
  fill: number;
  tone: "score" | "ink";
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const sweep = 0.72;
  const shown = Math.max(0, Math.min(1, fill));
  const track = `${circumference * sweep} ${circumference}`;
  const dash = `${circumference * sweep * shown} ${circumference}`;
  const arc = tone === "score" ? "#f8f4ec" : "#e6ebe3";
  return (
    <Link
      href={tone === "score" ? MEMBER_ROUTES.biomarkers : MEMBER_ROUTES.biologicalAge}
      className={`flex h-[13.25rem] flex-col items-center justify-between rounded-[28px] px-3 py-4 text-white shadow-[0_18px_40px_-24px_rgba(26,26,26,0.55)] ${
        tone === "score"
          ? "bg-gradient-to-br from-[#e10600] to-[#2c3628]"
          : "bg-gradient-to-br from-[#2a2a2a] to-[#1a1a1a]"
      }`}
    >
      <span className="rounded-full bg-black/15 px-3 py-1 text-[11px] font-medium tracking-wide text-white">
        {label}
      </span>
      <span className="relative flex h-[6.5rem] w-[6.5rem] items-center justify-center">
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={tone === "score" ? 8 : 5}
            strokeLinecap="round"
            strokeDasharray={track}
            transform="rotate(140 50 50)"
          />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={arc}
            strokeWidth={tone === "score" ? 8 : 5}
            strokeLinecap="round"
            strokeDasharray={dash}
            transform="rotate(140 50 50)"
          />
        </svg>
        <span className="font-serif text-4xl leading-none">{value ?? "—"}</span>
      </span>
      <span className="text-center text-xs text-white/85">{caption}</span>
    </Link>
  );
}
