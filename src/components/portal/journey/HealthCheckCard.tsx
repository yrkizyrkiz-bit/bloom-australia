"use client";

import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useApi } from "@/hooks/useApi";
import { useOverviewStyle } from "@/hooks/useOverviewStyle";
import {
  stepStateLabel,
  type CareJourneyStepType,
  type MemberCareJourney,
} from "@/lib/portal/care-journey";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { OverviewStyle } from "@/lib/portal/overview-style";
import { ConsultationVideo } from "@/components/portal/journey/ConsultationVideo";
import { RescheduleVisitButton } from "@/components/portal/journey/RescheduleVisitButton";
import { cn } from "@/lib/utils";

const LIGHT_SHADOW = "shadow-[0_18px_40px_-24px_rgba(26,26,26,0.35)]";
const DARK_SHADOW = "shadow-[0_28px_60px_-32px_rgba(0,0,0,0.55)]";

/** The member's published health-check steps, shown on Plans. */
export function HealthCheckCard({ firstName }: { firstName: string }) {
  const { user } = useAuth();
  const [style] = useOverviewStyle(user?.id);
  const dark = style === "dark";
  const cardShadow = dark ? DARK_SHADOW : LIGHT_SHADOW;
  const { data, isLoading, refetch } = useApi<{ journey: MemberCareJourney | null }>(
    "/api/portal/journey"
  );
  const steps = data?.journey?.steps ?? [];
  const due = steps.filter((step) => step.state === "CURRENT" || step.state === "UPCOMING");

  return (
    <section
      className={cn(
        "relative flex flex-col overflow-hidden rounded-[28px] p-4 sm:p-5",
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
            "relative mt-4 rounded-2xl px-4 py-3 text-sm",
            dark
              ? "border border-white/10 bg-white/5 text-white/70"
              : "border border-[#e6ebe3] bg-white/70 text-[#5c7a52]"
          )}
        >
          {isLoading
            ? "Checking your health check."
            : "Your health check steps will show here once your plan is published."}
        </p>
      ) : (
        <ul className="relative mt-4 flex flex-col gap-1.5 md:justify-evenly">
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
