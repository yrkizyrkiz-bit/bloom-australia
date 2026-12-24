"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { GeorgeMascot } from "@/components/george/GeorgeMascot";
import { useAuth } from "@/contexts/AuthContext";
import { useApi } from "@/hooks/useApi";
import { useOverviewStyle } from "@/hooks/useOverviewStyle";
import { GEORGE_NAME } from "@/lib/george";
import {
  planTasks,
  stepStateLabel,
  type CareJourneyStepType,
  type MemberCareJourney,
  type PlanTask,
} from "@/lib/portal/care-journey";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";
import { clinicComingUpAdvice, clinicComingUpTasks } from "@/lib/portal/clinic-coming-up";
import { markDexaResultsViewed, readDexaResultsViewed } from "@/lib/portal/dexa-results-viewed";
import { markVo2ResultsViewed, readVo2ResultsViewed } from "@/lib/portal/vo2-results-viewed";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { OverviewStyle } from "@/lib/portal/overview-style";
import { ConsultationVideo } from "@/components/portal/journey/ConsultationVideo";
import { RescheduleVisitButton } from "@/components/portal/journey/RescheduleVisitButton";
import { cn } from "@/lib/utils";

type OverviewLeadProps = {
  firstName: string;
  healthScore: number | null;
  testedCount: number;
  hasHealthScore: boolean;
  biologicalAge: number | null;
  chronologicalAge: number | null;
};

const LIGHT_SHADOW = "shadow-[0_18px_40px_-24px_rgba(26,26,26,0.35)]";
const DARK_SHADOW = "shadow-[0_28px_60px_-32px_rgba(0,0,0,0.55)]";
const APP_TEAL = "#3DDBC8";

/** Overview lead: the due journey step, then health score and biological age. */
export function OverviewLead({
  firstName,
  healthScore,
  testedCount,
  hasHealthScore,
  biologicalAge,
  chronologicalAge,
}: OverviewLeadProps) {
  const { user } = useAuth();
  const [style] = useOverviewStyle(user?.id);
  const dark = style === "dark";
  const cardShadow = dark ? DARK_SHADOW : LIGHT_SHADOW;
  const { data, isLoading: journeyLoading, refetch } = useApi<{ journey: MemberCareJourney | null }>(
    "/api/portal/journey"
  );
  const { data: dexaData } = useApi<{ status: DexaFulfilmentStatus }>("/api/portal/dexa/fulfilment");
  const { data: vo2Data } = useApi<{ status: Vo2FulfilmentStatus }>("/api/portal/vo2/fulfilment");
  const dexaAppointmentId = dexaData?.status?.appointment?.id ?? null;
  const vo2AppointmentId = vo2Data?.status?.appointment?.id ?? null;
  const [dexaResultsViewed, setDexaResultsViewed] = useState<boolean | null>(null);
  const [vo2ResultsViewed, setVo2ResultsViewed] = useState<boolean | null>(null);
  useEffect(() => {
    setDexaResultsViewed(readDexaResultsViewed(user?.id, dexaAppointmentId));
  }, [dexaAppointmentId, user?.id]);
  useEffect(() => {
    setVo2ResultsViewed(readVo2ResultsViewed(user?.id, vo2AppointmentId));
  }, [vo2AppointmentId, user?.id]);
  const steps = data?.journey?.steps ?? [];
  const due = steps.filter((step) => step.state === "CURRENT" || step.state === "UPCOMING");
  const plan = useMemo(() => {
    const base = planTasks(journeyLoading ? [] : steps);
    const dexa = dexaData?.status;
    const vo2 = vo2Data?.status;
    const clinicTasks = clinicComingUpTasks(dexa, vo2, {
      // Hold the ready row until this browser has checked whether it was already opened.
      dexaResultsViewed: dexaResultsViewed !== false,
      vo2ResultsViewed: vo2ResultsViewed !== false,
    });

    if (clinicTasks.length === 0) return base;

    const tasks = [
      ...clinicTasks,
      ...base.tasks.filter((task) => !task.id.startsWith("dexa-") && !task.id.startsWith("vo2-")),
    ].slice(0, 2);
    return { advice: clinicComingUpAdvice(firstName, clinicTasks[0], dexa, vo2), tasks };
  }, [dexaData?.status, dexaResultsViewed, firstName, journeyLoading, steps, vo2Data?.status, vo2ResultsViewed]);

  const ageGap =
    biologicalAge != null && chronologicalAge != null
      ? Math.round(chronologicalAge - biologicalAge)
      : null;

  return (
    <div className="space-y-5">
      <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">Hello, {firstName}</h1>

      <div className="grid items-stretch gap-4 md:grid-cols-2 md:gap-5">
        <section
          className={cn(
            "relative flex h-full flex-col overflow-hidden rounded-[28px] p-4 sm:p-5",
            cardShadow,
            dark
              ? "border border-white/10 bg-[#141414] text-white"
              : "border border-[#e6ebe3] border-t-[3px] border-t-[#c17a58] bg-gradient-to-br from-[#f8f4ec] to-[#f0e8d8] text-[#34412f]"
          )}
        >
          {dark ? (
            <>
              <span
                aria-hidden
                className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#e10600]/35 blur-3xl"
              />
              <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[#e10600]" />
            </>
          ) : null}
          <span
            className={cn(
              "relative inline-flex w-fit rounded-full px-3 py-1 text-xs font-medium",
              dark ? "bg-[#e10600] text-white" : "bg-[#c17a58]/15 text-[#5c4a3d]"
            )}
          >
            Next step
          </span>
          <h2
            className={cn(
              "relative mt-3 font-serif text-2xl leading-tight tracking-tight",
              dark ? "text-white" : "text-[#2c3628]"
            )}
          >
            {firstName}&apos;s health check
          </h2>
          {due.length === 0 ? (
            <p
              className={cn(
                "relative mt-4 rounded-2xl px-4 py-3 text-sm md:my-auto",
                dark
                  ? "border border-white/10 bg-white/5 text-white/70"
                  : "border border-[#e6ebe3] bg-white/70 text-[#5c7a52]"
              )}
            >
              Your health check steps will show here once your plan is published.
            </p>
          ) : (
            <ul className="relative mt-4 flex flex-col gap-1.5 md:flex-1 md:justify-evenly">
              {due.map((step) => {
                const row = (
                  <>
                    <span className="min-w-0">
                      <span className={cn("block truncate text-sm font-medium", dark ? "text-white" : "text-[#2c3628]")}>
                        {step.title}
                      </span>
                      {step.visit ? (
                        <span className={cn("mt-0.5 block truncate text-xs", dark ? "text-white/60" : "text-[#5c7a52]")}>
                          {step.visit.when} · {step.visit.detail}
                        </span>
                      ) : null}
                    </span>
                    {step.visit?.bookingId && step.visit.video ? (
                      <ConsultationVideo
                        bookingId={step.visit.bookingId}
                        video={step.visit.video}
                        className={cn("shrink-0 text-xs", dark ? "text-white" : "text-[#34412f]")}
                      />
                    ) : null}
                    {step.visit?.bookingId ? (
                      <RescheduleVisitButton
                        visit={step.visit}
                        onDone={() => void refetch()}
                        className={cn("shrink-0 text-xs font-medium", dark ? "text-white" : "text-[#34412f]")}
                      />
                    ) : (
                      <span
                        className={cn(
                          "shrink-0 text-xs",
                          dark
                            ? step.state === "CURRENT"
                              ? "text-[#e10600]"
                              : "text-white/55"
                            : "text-[#5c7a52]"
                        )}
                      >
                        {step.state === "CURRENT" ? step.action.label : stepStateLabel(step.state)}
                      </span>
                    )}
                  </>
                );
                const className = stepRowClass(step.stepType, step.state === "CURRENT", style);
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
            className={cn(
              "relative mt-3 flex h-10 items-center justify-center text-sm font-medium md:mt-4",
              dark ? "text-white/80 hover:text-white" : "text-[#34412f] hover:text-[#2c3628]"
            )}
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
              style={style}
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
              style={style}
            />
          </div>

          <section
            className={cn(
              "relative flex flex-col overflow-hidden rounded-[28px] p-4 sm:p-5 md:min-h-0 md:flex-1",
              cardShadow,
              dark
                ? "border border-[#eadfdc] bg-[#fbf3f0] text-[#1a1a1a]"
                : "border border-[#e6ebe3] bg-gradient-to-br from-[#e6ebe3] to-[#cdd8c6] text-[#34412f]"
            )}
          >
            {dark ? <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-[#e10600]" /> : null}
            <span
              className={cn(
                "inline-flex w-fit rounded-full px-3 py-1 text-[11px] font-medium tracking-wide",
                dark ? "bg-[#e10600] text-white" : "bg-[#5c7a52]/20 text-[#2c3628]"
              )}
            >
              Coming up
            </span>
            <div className="mt-3 flex items-center gap-3">
              <GeorgeMascot size="sm" cropFace />
              <div className="min-w-0">
                <p className={cn("text-xs font-medium", dark ? "text-[#e10600]" : "text-[#5c7a52]")}>{GEORGE_NAME}</p>
                <p className={cn("text-sm leading-snug", dark ? "text-[#1a1a1a]" : "text-[#2c3628]")}>
                  {journeyLoading ? "Checking your health check." : plan.advice}
                </p>
              </div>
            </div>
            {plan.tasks.length > 0 ? (
              <ul className="mt-3 flex flex-col gap-1.5 md:flex-1 md:justify-evenly">
                {plan.tasks.slice(0, 2).map((task) => (
                  <li key={task.id}>
                    <PlanTaskRow
                      task={task}
                      style={style}
                      onOpen={
                        task.id === "dexa-results"
                          ? () => {
                              markDexaResultsViewed(user?.id, dexaAppointmentId);
                              setDexaResultsViewed(true);
                            }
                          : task.id === "vo2-results"
                            ? () => {
                                markVo2ResultsViewed(user?.id, vo2AppointmentId);
                                setVo2ResultsViewed(true);
                              }
                            : undefined
                      }
                    />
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

function PlanTaskRow({
  task,
  style,
  onOpen,
}: {
  task: PlanTask;
  style: OverviewStyle;
  onOpen?: () => void;
}) {
  const dark = style === "dark";
  const className = dark
    ? "flex items-center justify-between gap-3 rounded-2xl border border-[#eadfdc] bg-white px-3 py-2.5 shadow-[0_10px_24px_-20px_rgba(0,0,0,0.45)]"
    : "flex items-center justify-between gap-3 rounded-2xl border border-[#e6ebe3]/80 bg-white/70 px-3 py-2.5";
  const showWhen = task.id === "dexa-appointment" || task.id === "vo2-appointment";
  const body = (
    <>
      <span className="min-w-0">
        <span className={cn("block text-sm font-medium", dark ? "text-[#1a1a1a]" : "text-[#2c3628]")}>{task.title}</span>
        {showWhen && task.detail ? (
          <span className={cn("mt-0.5 block text-xs", dark ? "text-[#5c5c5c]" : "text-[#5c7a52]")}>{task.detail}</span>
        ) : null}
      </span>
      <span className={cn("shrink-0 text-xs", dark ? "font-medium text-[#e10600]" : "text-[#5c7a52]")}>
        {task.actionLabel}
      </span>
    </>
  );
  return task.href ? (
    <Link href={task.href} className={className} onClick={onOpen}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function stepRowClass(stepType: CareJourneyStepType, current: boolean, style: OverviewStyle) {
  const dark = style === "dark";
  const tone = dark
    ? stepType === "ONBOARDING"
      ? "border-[#e10600] bg-white/10"
      : stepType === "MEET_DOCTOR"
        ? "border-white/35 bg-white/[0.06]"
        : stepType === "BLOOD_DRAW"
          ? "border-[#3DDBC8] bg-white/[0.06]"
          : stepType === "BIOMARKER_INSIGHTS"
            ? "border-[#3DDBC8]/70 bg-white/[0.06]"
            : stepType === "DOCTOR_CONSULT"
              ? "border-[#e10600]/80 bg-[#e10600]/10"
              : stepType === "ACTION_PLAN"
                ? "border-white/25 bg-white/[0.05]"
                : "border-white/20 bg-white/[0.05]"
    : stepType === "ONBOARDING"
      ? "border-[#7e9a72] bg-[#cdd8c6]/55"
      : stepType === "MEET_DOCTOR"
        ? "border-[#a8bb9e] bg-white/75"
        : stepType === "BLOOD_DRAW"
          ? "border-[#c17a58] bg-[#c17a58]/15"
          : stepType === "BIOMARKER_INSIGHTS"
            ? "border-[#5c7a52] bg-[#a8bb9e]/40"
            : stepType === "DOCTOR_CONSULT"
              ? "border-[#c17a58] bg-[#c17a58]/20"
              : stepType === "ACTION_PLAN"
                ? "border-[#34412f] bg-[#34412f]/10"
                : "border-[#cdd8c6] bg-white/70";
  return `flex items-center justify-between gap-3 rounded-2xl border-l-[3px] px-3 py-2 ${tone} ${
    current ? (dark ? "ring-1 ring-[#e10600]/50" : "ring-1 ring-[#5c7a52]/40") : ""
  }`;
}

function InsightTile({
  label,
  value,
  caption,
  fill,
  tone,
  style,
}: {
  label: string;
  value: string | null;
  caption: string;
  fill: number;
  tone: "score" | "ink";
  style: OverviewStyle;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const sweep = 0.72;
  const shown = Math.max(0, Math.min(1, fill));
  const track = `${circumference * sweep} ${circumference}`;
  const dash = `${circumference * sweep * shown} ${circumference}`;
  const score = tone === "score";
  const dark = style === "dark";
  const arc = dark ? (score ? APP_TEAL : "#ffffff") : score ? "#34412f" : "#cdd8c6";
  const trackStroke = dark
    ? score
      ? "rgba(255,255,255,0.16)"
      : "rgba(255,255,255,0.28)"
    : score
      ? "rgba(44,54,40,0.22)"
      : "rgba(255,255,255,0.28)";

  return (
    <Link
      href={score ? MEMBER_ROUTES.biomarkers : MEMBER_ROUTES.biologicalAge}
      className={cn(
        "relative flex h-[13.25rem] flex-col items-center justify-between overflow-hidden rounded-[28px] px-3 py-4",
        dark ? DARK_SHADOW : LIGHT_SHADOW,
        dark
          ? score
            ? "bg-[#161616] text-white"
            : "bg-[#e10600] text-white"
          : score
            ? "bg-gradient-to-br from-[#cdd8c6] to-[#a8bb9e] text-[#2c3628]"
            : "bg-gradient-to-br from-[#34412f] to-[#2c3628] text-white"
      )}
    >
      {dark ? (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full blur-2xl",
            score ? "bg-[#3DDBC8]/25" : "bg-white/20"
          )}
        />
      ) : null}
      <span
        className={cn(
          "relative rounded-full px-3 py-1 text-[11px] font-medium tracking-wide",
          dark
            ? score
              ? "bg-white/10 text-white"
              : "bg-white/15 text-white"
            : score
              ? "bg-[#4a6243]/20 text-[#2c3628]"
              : "bg-white/10 text-[#e6ebe3]"
        )}
      >
        {label}
      </span>
      <span className="relative flex h-[6.5rem] w-[6.5rem] items-center justify-center">
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={trackStroke}
            strokeWidth={score ? 8 : 5}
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
            strokeWidth={score ? 8 : 5}
            strokeLinecap="round"
            strokeDasharray={dash}
            transform="rotate(140 50 50)"
          />
        </svg>
        <span className="relative font-serif text-4xl leading-none">{value ?? "—"}</span>
      </span>
      <span
        className={cn(
          "relative text-center text-xs",
          dark ? "text-white/85" : score ? "text-[#4a6243]" : "text-white/85"
        )}
      >
        {caption}
      </span>
    </Link>
  );
}
