"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bean,
  ChevronRight,
  Droplets,
  Flame,
  Heart,
  Minus,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { GeorgeMascot } from "@/components/george/GeorgeMascot";
import { useAuth } from "@/contexts/AuthContext";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { useOverviewStyle } from "@/hooks/useOverviewStyle";
import { usePortalContext } from "@/hooks/usePortalContext";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import { GEORGE_NAME } from "@/lib/george";
import { planTasks, type MemberCareJourney, type PlanTask } from "@/lib/portal/care-journey";
import { ConsultationVideo } from "@/components/portal/journey/ConsultationVideo";
import { LoopStrip } from "@/components/portal/loop/LoopStrip";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";
import {
  healthCheckComingUpTask,
  type HealthCheckMembershipStatus,
} from "@/lib/portal/health-check-membership-shared";
import { clinicComingUpAdvice, clinicComingUpTasks } from "@/lib/portal/clinic-coming-up";
import type { ConsultFulfilmentStatus } from "@/lib/portal/consult-fulfilment-shared";
import { markDexaResultsViewed, readDexaResultsViewed } from "@/lib/portal/dexa-results-viewed";
import { markVo2ResultsViewed, readVo2ResultsViewed } from "@/lib/portal/vo2-results-viewed";
import {
  actionPlanName,
  loopStripView,
  openActionPlanLabel,
  upgradeOffer,
  type UpgradeOffer,
} from "@/lib/portal/loop-view";
import type { MemberLoop } from "@/lib/portal/member-loop";
import { PLAN_TIER_LABEL } from "@/lib/portal/plan-level";
import { orderNextSteps, type NextStep } from "@/lib/portal/next-step";
import { applyLeadOverride, type LeadKey } from "@/lib/portal/next-step-override";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { OverviewStyle } from "@/lib/portal/overview-style";
import type { HomeGoalCard } from "@/lib/portal/home-client-cache";
import { getProgressColor, getScoreColor } from "@/lib/healthTestScoring";
import { cn } from "@/lib/utils";

export type OverviewCategoryScore = {
  id: string;
  name: string;
  score: number;
  hasData: boolean;
  trend: "improving" | "stable" | "declining";
  color: string;
};

type OverviewLeadProps = {
  firstName: string;
  healthScore: number | null;
  testedCount: number;
  hasHealthScore: boolean;
  biologicalAge: number | null;
  chronologicalAge: number | null;
  categoryScores: OverviewCategoryScore[];
  journey: MemberCareJourney | null;
  journeyLoading?: boolean;
  dexaStatus: DexaFulfilmentStatus | null;
  vo2Status: Vo2FulfilmentStatus | null;
  healthCheckStatus?: HealthCheckMembershipStatus | null;
  doctorConsultStatus?: ConsultFulfilmentStatus | null;
  nutritionConsultStatus?: ConsultFulfilmentStatus | null;
  goals?: HomeGoalCard[];
  /** Where the member stands in the loop. Used only when the loop layout is on. */
  loop?: MemberLoop | null;
  /** Results on the latest panel that need prompt review. */
  promptReviewCount?: number;
  /** Suboptimal results on the latest panel. */
  suboptimalCount?: number;
  /** What a doctor has asked this member to do first, if anything. */
  leadOverrideKey?: LeadKey | null;
};

const CATEGORY_ICONS: Record<string, typeof Heart> = {
  liver: Bean,
  kidney: Droplets,
  heart: Heart,
  thyroid: Activity,
  metabolic: Flame,
};

const LIGHT_SHADOW = "shadow-[0_18px_40px_-24px_rgba(26,26,26,0.35)]";
const DARK_SHADOW = "shadow-[0_28px_60px_-32px_rgba(0,0,0,0.55)]";
const APP_TEAL = "#3DDBC8";
const DARK_COMING_UP_CARD =
  "linear-gradient(135deg, #3a0a0a 0%, #e10600 36%, #7a1010 50%, #0f3d38 68%, #1f6f68 100%)";
const DARK_COMING_UP_TASK =
  "linear-gradient(135deg, #3a0a0a 0%, #7a1010 46%, #0f3d38 100%)";

const RESULT_CARDS = [
  {
    label: "Biomarkers",
    href: MEMBER_ROUTES.biomarkers,
    image: "/images/portal/results/biomarkers.jpg",
    rest: "from-[#e4eee6] via-[#f2f9f4] to-[#e4eee6]",
    darkRest: "from-[#1a2422] via-[#1c1c1c] to-[#161616]",
    detail: "Analysis of 85+ health markers",
    hover: "linear-gradient(167deg, #194737 -3.36%, #3b5b50 33.89%, #3b5b50 79.75%, #194737 95.99%)",
    darkHover: "linear-gradient(167deg, #3a0a0a -3.36%, #e10600 48%, #7a1010 95.99%)",
  },
  {
    label: "DEXA",
    href: MEMBER_ROUTES.dexa,
    image: "/images/portal/results/dexa.jpg",
    rest: "from-[#f4f1e6] via-[#faf8f2] to-[#f4f1e6]",
    darkRest: "from-[#241c18] via-[#1c1c1c] to-[#161616]",
    detail: "Track bone health and body composition",
    hover: "linear-gradient(167deg, #5c4a3d -3.36%, #8a5a42 48%, #5c4a3d 95.99%)",
    darkHover: "linear-gradient(167deg, #5c4a3d -3.36%, #8a5a42 48%, #5c4a3d 95.99%)",
  },
  {
    label: "VO2",
    href: MEMBER_ROUTES.vo2,
    image: "/images/portal/results/vo2.jpg",
    rest: "from-[#e6f3ee] via-[#f3faf7] to-[#e6f3ee]",
    darkRest: "from-[#142422] via-[#1c1c1c] to-[#161616]",
    detail: "measure your cardiovascular fitness",
    hover: "linear-gradient(167deg, #1d4a45 -3.36%, #1f6f68 52%, #1d4a45 95.99%)",
    darkHover: "linear-gradient(167deg, #0f3d38 -3.36%, #1f6f68 52%, #0f3d38 95.99%)",
  },
  {
    label: "Physical strength and balance",
    href: MEMBER_ROUTES.vald,
    image: "/images/portal/results/vald.jpg",
    rest: "from-[#eee8df] via-[#f7f3ec] to-[#eee8df]",
    darkRest: "from-[#1c1c1c] via-[#222222] to-[#161616]",
    detail: "measure your strength and balance",
    hover: "linear-gradient(167deg, #2c3628 -3.36%, #5c7a52 48%, #34412f 95.99%)",
    darkHover: "linear-gradient(167deg, #3a0a0a -3.36%, #e10600 48%, #4a1010 95.99%)",
  },
] as const;

/** Overview lead: George Coming up, health score, biological age, and My Results. */
export function OverviewLead({
  firstName,
  healthScore,
  testedCount,
  hasHealthScore,
  biologicalAge,
  chronologicalAge,
  categoryScores,
  journey,
  journeyLoading = false,
  dexaStatus,
  vo2Status,
  healthCheckStatus = null,
  doctorConsultStatus = null,
  nutritionConsultStatus = null,
  goals = [],
  loop = null,
  promptReviewCount = 0,
  suboptimalCount = 0,
  leadOverrideKey = null,
}: OverviewLeadProps) {
  const { user } = useAuth();
  const loopLayout = useLoopLayout();
  const { data: portal } = usePortalContext();
  const loopOn = loopLayout && Boolean(loop) && (!portal || hasPortalFeature(portal, "biomarkerResults"));
  const [style] = useOverviewStyle(user?.id);
  const dark = style === "dark";
  const cardShadow = dark ? DARK_SHADOW : LIGHT_SHADOW;
  const dexaAppointmentId = dexaStatus?.appointment?.id ?? null;
  const vo2AppointmentId = vo2Status?.appointment?.id ?? null;
  const [dexaResultsViewed, setDexaResultsViewed] = useState<boolean | null>(null);
  const [vo2ResultsViewed, setVo2ResultsViewed] = useState<boolean | null>(null);
  useEffect(() => {
    setDexaResultsViewed(readDexaResultsViewed(user?.id, dexaAppointmentId));
  }, [dexaAppointmentId, user?.id]);
  useEffect(() => {
    setVo2ResultsViewed(readVo2ResultsViewed(user?.id, vo2AppointmentId));
  }, [vo2AppointmentId, user?.id]);
  const steps = journey?.steps ?? [];
  const plan = useMemo(() => {
    const base = planTasks(journeyLoading ? [] : steps);
    const dexa = dexaStatus;
    const vo2 = vo2Status;
    const clinicTasks = clinicComingUpTasks(dexa, vo2, {
      // Hold the ready row until this browser has checked whether it was already opened.
      dexaResultsViewed: dexaResultsViewed !== false,
      vo2ResultsViewed: vo2ResultsViewed !== false,
      doctorConsult: doctorConsultStatus,
      nutritionConsult: nutritionConsultStatus,
    });
    const renewTask = healthCheckComingUpTask(healthCheckStatus);
    const leadTasks = [...clinicTasks, ...(renewTask ? [renewTask] : [])];

    if (leadTasks.length === 0) return base;

    const rest = base.tasks.filter(
      (task) => !task.id.startsWith("dexa-") && !task.id.startsWith("vo2-") && task.id !== "membership-renew"
    );
    const consult = rest.find(
      (task) =>
        task.href === MEMBER_ROUTES.consultBook ||
        task.title === "Book your doctor consultation" ||
        task.title.startsWith("Your doctor consultation is booked")
    );
    const others = rest.filter((task) => task !== consult);
    const merged = [...leadTasks, ...(consult ? [consult] : []), ...others];
    // Keep paid Clinic rows on Coming up, including both consults, even when DEXA and VO2 fill the first slots.
    const limit = Math.max(leadTasks.length, consult && leadTasks.length >= 2 ? 3 : 2);
    const tasks = merged.slice(0, limit);
    const advice = renewTask && leadTasks[0]?.id === "membership-renew"
      ? `${firstName}, your Sanative membership is due for renewal.`
      : clinicTasks[0]
        ? clinicComingUpAdvice(firstName, clinicTasks[0], dexa, vo2, clinicTasks)
        : base.advice;
    return { advice, tasks };
  }, [dexaStatus, dexaResultsViewed, doctorConsultStatus, firstName, healthCheckStatus, journeyLoading, nutritionConsultStatus, steps, vo2Status, vo2ResultsViewed]);

  // Loop layout: the same tasks as Coming up, put in order of priority. Nothing is added.
  const nextSteps = useMemo(() => {
    const clinicTasks = clinicComingUpTasks(dexaStatus, vo2Status, {
      dexaResultsViewed: dexaResultsViewed !== false,
      vo2ResultsViewed: vo2ResultsViewed !== false,
      doctorConsult: doctorConsultStatus,
      nutritionConsult: nutritionConsultStatus,
    });
    const ordered = orderNextSteps({
      journeyTasks: planTasks(journeyLoading ? [] : steps).tasks,
      journeyStepTypes: Object.fromEntries(steps.map((step) => [step.id, step.stepType])),
      clinicTasks,
      renewTask: healthCheckComingUpTask(healthCheckStatus),
      currentStage: loop?.current ?? null,
      promptReviewCount,
    });
    // A doctor can choose what leads. It only re-orders tasks the member already has.
    return applyLeadOverride(ordered, leadOverrideKey);
  }, [dexaStatus, dexaResultsViewed, doctorConsultStatus, healthCheckStatus, journeyLoading, leadOverrideKey, loop, nutritionConsultStatus, promptReviewCount, steps, vo2Status, vo2ResultsViewed]);
  const offer = loopOn ? upgradeOffer(loop, { suboptimal: suboptimalCount }) : null;
  const onOpenTask = (task: PlanTask) => {
    if (task.id === "dexa-results") {
      markDexaResultsViewed(user?.id, dexaAppointmentId);
      setDexaResultsViewed(true);
    } else if (task.id === "vo2-results") {
      markVo2ResultsViewed(user?.id, vo2AppointmentId);
      setVo2ResultsViewed(true);
    }
  };

  const ageGap =
    biologicalAge != null && chronologicalAge != null
      ? Math.round(chronologicalAge - biologicalAge)
      : null;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="font-serif text-3xl tracking-tight text-[#34412f] sm:text-4xl">Hello, {firstName}</h1>
        {loopOn && loop?.planTier ? (
          <Link
            href={MEMBER_ROUTES.services}
            className="rounded-full text-sm font-medium text-[#34412f] underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]"
          >
            Your plan: {PLAN_TIER_LABEL[loop.planTier]}
          </Link>
        ) : null}
      </div>

      {loopOn && loop ? <LoopStrip stages={loopStripView(loop)} dark={dark} /> : null}

      <div className="grid items-stretch gap-4 md:grid-cols-2 md:gap-5">
        <div className="flex min-w-0 flex-col gap-4 md:gap-5">
          {loopOn ? (
            <LoopNextStepCard
              lead={nextSteps.lead}
              others={[]}
              fromDoctor={nextSteps.overridden}
              loading={journeyLoading}
              style={style}
              shadow={cardShadow}
              onOpen={onOpenTask}
            />
          ) : (
            <section
              className={cn(
                "coming-up-card relative flex shrink-0 flex-col overflow-hidden rounded-[28px] p-4 sm:p-5",
                plan.tasks.length > 2 ? "h-[21.5rem]" : "h-[16rem]",
                cardShadow,
                dark
                  ? "border border-[#1f6f68] text-white"
                  : "border border-[#e6ebe3] bg-gradient-to-br from-[#e6ebe3] to-[#cdd8c6] text-[#34412f]"
              )}
              style={dark ? { backgroundColor: "#3a0a0a", backgroundImage: DARK_COMING_UP_CARD } : undefined}
            >
              {dark ? <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-[#e10600]" /> : null}
              <span
                className={cn(
                  "inline-flex w-fit shrink-0 rounded-full px-3 py-1 text-[11px] font-medium tracking-wide",
                  dark ? "bg-[#e10600] text-white" : "bg-[#5c7a52]/20 text-[#2c3628]"
                )}
              >
                Coming up
              </span>
              <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
                <div className="flex items-center gap-3">
                  <GeorgeMascot size="sm" cropFace />
                  <div className="min-w-0">
                    <p className={cn("coming-up-george text-xs font-medium", dark ? "text-[#3DDBC8]" : "text-[#5c7a52]")}>{GEORGE_NAME}</p>
                    {journeyLoading || plan.advice ? (
                      <p className={cn("coming-up-advice text-sm leading-snug", dark ? "text-white" : "text-[#2c3628]")}>
                        {journeyLoading ? "Checking your health check." : plan.advice}
                      </p>
                    ) : null}
                  </div>
                </div>
                {plan.tasks.length > 0 ? (
                  <ul className="mt-3 flex flex-col gap-1.5">
                    {plan.tasks.map((task) => (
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
              </div>
            </section>
          )}

          {/* Loop layout: results are reached from Health, so the shortcuts are left out. */}
          {loopOn ? null : (
          <section aria-label="My Results" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {RESULT_CARDS.map((card) => (
              <Link
                key={card.label}
                href={card.href}
                aria-label={`${card.label}. ${card.detail}`}
                className={cn(
                  "home-result-card group relative flex h-20 items-center justify-between overflow-hidden rounded-3xl bg-gradient-to-br px-4 transition-colors duration-300",
                  dark
                    ? cn("border border-white/12 text-white", card.darkRest)
                    : cn("text-[#2c3628]", card.rest),
                  cardShadow
                )}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
                  style={{ backgroundImage: dark ? card.darkHover : card.hover }}
                />
                <span className="relative z-10 min-w-0 pr-2">
                  <span className="block text-sm font-medium tracking-tight transition-colors duration-300 group-hover:text-white group-focus-visible:text-white">
                    {card.label}
                  </span>
                  <span className="home-result-card-detail mt-0.5 hidden text-xs leading-snug group-hover:block group-hover:text-white group-focus-visible:block group-focus-visible:text-white">
                    {card.detail}
                  </span>
                </span>
                <span className="relative z-10 flex items-center gap-1.5">
                  <img
                    src={card.image}
                    alt=""
                    className="h-12 w-12 rounded-xl object-cover shadow-[0_10px_12px_rgba(0,0,0,0.18)]"
                  />
                  <ChevronRight
                    className={cn(
                      "h-4 w-4 transition-colors duration-300 group-hover:text-white group-focus-visible:text-white",
                      dark ? "text-white/80" : "text-[#5c7a52]"
                    )}
                  />
                </span>
              </Link>
            ))}
          </section>
          )}
        </div>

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

          {/* Loop layout: organ scores live on Health, under Discover. */}
          {loopOn ? null : (
          <section
            className={cn(
              "relative flex flex-1 flex-col overflow-hidden rounded-[28px] p-4 sm:p-5",
              cardShadow,
              dark
                ? "border border-white/10 bg-[#141414] text-white"
                : "border border-[#e6ebe3] bg-gradient-to-br from-[#f8f4ec] to-[#f0e8d8] text-[#34412f]"
            )}
          >
            {dark ? (
              <>
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#3DDBC8]/25 blur-3xl"
                />
                <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[#e10600]" />
              </>
            ) : (
              <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[#c17a58]" />
            )}
            <span
              className={cn(
                "relative inline-flex w-fit rounded-full px-3 py-1 text-[11px] font-medium tracking-wide",
                dark ? "bg-white/10 text-white" : "bg-[#c17a58]/15 text-[#5c4a3d]"
              )}
            >
              Scores
            </span>
            <div className="relative mt-4 flex flex-1 flex-col justify-evenly gap-4">
              {categoryScores.filter((category) => category.id !== "hormones").map((category) => {
                const Icon = CATEGORY_ICONS[category.id] ?? Activity;
                return (
                  <div key={category.id} className="flex items-center gap-3">
                    <div className="flex w-[5.5rem] items-center gap-2 text-sm">
                      <Icon className="h-4 w-4 shrink-0" style={{ color: category.color }} />
                      <span className="truncate">{category.name.split(" ")[0]}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={cn(
                          "h-2 overflow-hidden rounded-full",
                          dark ? "bg-white/10" : "bg-[#e6ebe3]"
                        )}
                      >
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            category.hasData ? getProgressColor(category.score) : "bg-muted-foreground/20"
                          )}
                          style={{ width: `${category.hasData ? category.score : 0}%` }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "w-8 text-right text-sm font-medium",
                          category.hasData ? getScoreColor(category.score) : dark ? "text-white/50" : "text-muted-foreground"
                        )}
                      >
                        {category.hasData ? category.score : "—"}
                      </span>
                      {category.hasData && category.trend === "improving" ? (
                        <TrendingUp className="h-3 w-3 text-green-500" />
                      ) : null}
                      {category.hasData && category.trend === "declining" ? (
                        <TrendingDown className="h-3 w-3 text-red-500" />
                      ) : null}
                      {category.hasData && category.trend === "stable" ? (
                        <Minus className={cn("h-3 w-3", dark ? "text-white/50" : "text-muted-foreground")} />
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          )}
        </div>
      </div>

      {offer ? <LoopUpgradeCard offer={offer} style={style} shadow={cardShadow} /> : null}

      {loopOn ? (
        <>
          <LoopAlsoWaiting others={nextSteps.others} loading={journeyLoading} style={style} onOpen={onOpenTask} />
          <LoopCareTeamCard style={style} shadow={cardShadow} />
        </>
      ) : (
      <div className="grid items-stretch gap-4 md:grid-cols-2 md:gap-5">
        <HomeGeorgeCard
          label={loopOn ? actionPlanName(loop?.planTier) : "Action plan"}
          href={`${MEMBER_ROUTES.journey}#action-plan`}
          action={loopOn ? openActionPlanLabel(loop?.planTier) : "Open action plan"}
          style={style}
          empty="Your care team has not added services to this plan yet."
          items={(journey?.actionPlan.services ?? []).map((service) => ({
            id: service.id,
            title: service.name,
          }))}
        />
        <HomeGeorgeCard
          label="Goals"
          href={MEMBER_ROUTES.plans}
          action="Open goals"
          style={style}
          empty="No goals set yet."
          items={goals.map((goal) => ({
            id: goal.id,
            title: goal.plainEnglish,
          }))}
        />
      </div>
      )}
    </div>
  );
}

/** Loop layout: everything else that is waiting, under the one next step. */
function LoopAlsoWaiting({
  others,
  loading,
  style,
  onOpen,
}: {
  others: NextStep[];
  loading: boolean;
  style: OverviewStyle;
  onOpen: (task: PlanTask) => void;
}) {
  if (loading || others.length === 0) return null;
  const dark = style === "dark";
  return (
    <section aria-label="Also waiting">
      <h2 className={cn("text-sm font-medium", dark ? "text-[#3DDBC8]" : "text-[#5c7a52]")}>Also waiting</h2>
      <ul className="mt-2 grid gap-1.5 md:grid-cols-2">
        {others.map((task) => (
          <li key={task.id}>
            <PlanTaskRow task={task} style={style} onOpen={() => onOpen(task)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Loop layout: one way to reach the care team, at the foot of Home. */
function LoopCareTeamCard({ style, shadow }: { style: OverviewStyle; shadow: string }) {
  const dark = style === "dark";
  return (
    <section
      className={cn(
        "flex flex-col gap-3 rounded-[28px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6",
        shadow,
        dark ? "border border-white/15 bg-[#141414] text-white" : "border border-[#e6ebe3] bg-[#e6ebe3] text-[#2c3628]"
      )}
    >
      <div className="min-w-0">
        <h2 className="font-serif text-xl leading-tight">A question about your results?</h2>
        <p className={cn("mt-1 text-sm", dark ? "text-white/80" : "text-[#3e473a]")}>
          Your care team replies here in the portal.
        </p>
      </div>
      <Link
        href={MEMBER_ROUTES.careTeam}
        className={cn(
          "inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]",
          dark ? "bg-[#ffffff] text-[#141414]" : "bg-[#34412f] text-white"
        )}
      >
        Message care team
      </Link>
    </section>
  );
}

function HomeGeorgeCard({
  label,
  href,
  action,
  style,
  empty,
  items,
}: {
  label: string;
  href: string;
  action: string;
  style: OverviewStyle;
  empty: string;
  items: Array<{ id: string; title: string }>;
}) {
  const dark = style === "dark";
  const cardShadow = dark ? DARK_SHADOW : LIGHT_SHADOW;
  const rowClass = dark
    ? "coming-up-task flex items-center justify-between gap-3 rounded-2xl border border-white/15 px-3 py-2.5 shadow-[0_10px_24px_-20px_rgba(0,0,0,0.45)]"
    : "flex items-center justify-between gap-3 rounded-2xl border border-[#e6ebe3]/80 bg-white/70 px-3 py-2.5";
  const darkTaskStyle = dark
    ? { backgroundColor: "#3a0a0a", backgroundImage: DARK_COMING_UP_TASK }
    : undefined;
  return (
    <section
      className={cn(
        "coming-up-card relative flex min-h-[13.25rem] flex-col overflow-hidden rounded-[28px] p-4 sm:p-5",
        cardShadow,
        dark
          ? "border border-[#1f6f68] text-white"
          : "border border-[#e6ebe3] bg-gradient-to-br from-[#e6ebe3] to-[#cdd8c6] text-[#34412f]"
      )}
      style={dark ? { backgroundColor: "#3a0a0a", backgroundImage: DARK_COMING_UP_CARD } : undefined}
    >
      {dark ? <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-[#e10600]" /> : null}
      <span
        className={cn(
          "inline-flex w-fit shrink-0 rounded-full px-3 py-1 text-[11px] font-medium tracking-wide",
          dark ? "bg-[#e10600] text-white" : "bg-[#5c7a52]/20 text-[#2c3628]"
        )}
      >
        {label}
      </span>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
        {items.length ? (
          <ul className="flex flex-col gap-1.5">
            {items.map((item) => (
              <li key={item.id} className={rowClass} style={darkTaskStyle}>
                <span className={cn("coming-up-title block text-sm font-medium", dark ? "text-white" : "text-[#2c3628]")}>
                  {item.title}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={cn("text-sm", dark ? "text-white" : "text-[#2c3628]")}>{empty}</p>
        )}
      </div>
      <Link
        href={href}
        className={cn("mt-4 text-sm font-medium", dark ? "text-[#3DDBC8]" : "text-[#5c7a52]")}
      >
        {action}
      </Link>
    </section>
  );
}

/** Loop layout: the one thing to do next, then what else is waiting. */
function LoopNextStepCard({
  lead,
  others,
  fromDoctor,
  loading,
  style,
  shadow,
  onOpen,
}: {
  lead: NextStep | null;
  others: NextStep[];
  /** True when the lead is there because the member's doctor chose it. */
  fromDoctor: boolean;
  loading: boolean;
  style: OverviewStyle;
  shadow: string;
  onOpen: (task: PlanTask) => void;
}) {
  const dark = style === "dark";
  const canJoin = Boolean(lead?.bookingId && lead.video === "ready");
  return (
    <section
      className={cn(
        "coming-up-card relative flex min-h-[16rem] shrink-0 flex-col overflow-hidden rounded-[28px] p-4 sm:p-5",
        shadow,
        dark
          ? "border border-[#1f6f68] text-white"
          : "border border-[#e6ebe3] bg-gradient-to-br from-[#e6ebe3] to-[#cdd8c6] text-[#34412f]"
      )}
      style={dark ? { backgroundColor: "#3a0a0a", backgroundImage: DARK_COMING_UP_CARD } : undefined}
    >
      {dark ? <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-[#e10600]" /> : null}
      <span
        className={cn(
          "inline-flex w-fit shrink-0 rounded-full px-3 py-1 text-[11px] font-medium tracking-wide",
          dark ? "bg-[#e10600] text-white" : "bg-[#5c7a52]/20 text-[#2c3628]"
        )}
      >
        Do this next
      </span>
      {loading ? (
        <p className={cn("mt-3 text-sm", dark ? "text-white" : "text-[#2c3628]")}>Checking your health check.</p>
      ) : lead ? (
        <div className="mt-3">
          {fromDoctor ? (
            <p className={cn("mb-1 text-xs font-medium", dark ? "text-[#3DDBC8]" : "text-[#5c7a52]")}>
              Your doctor has asked for this first.
            </p>
          ) : null}
          <h2 className={cn("font-serif text-2xl leading-tight", dark ? "text-white" : "text-[#2c3628]")}>
            {lead.title}
          </h2>
          {lead.detail ? (
            <p className={cn("mt-1.5 text-sm leading-snug", dark ? "text-white" : "text-[#2c3628]")}>{lead.detail}</p>
          ) : null}
          <div className="mt-3">
            {canJoin ? (
              <PlanTaskRow task={lead} style={style} onOpen={() => onOpen(lead)} />
            ) : lead.href ? (
              <Link
                href={lead.href}
                onClick={() => onOpen(lead)}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full px-5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]",
                  dark ? "bg-[#ffffff] text-[#141414]" : "bg-[#34412f] text-white"
                )}
              >
                {lead.actionLabel}
              </Link>
            ) : (
              <p className={cn("text-sm font-medium", dark ? "text-[#3DDBC8]" : "text-[#5c7a52]")}>{lead.actionLabel}</p>
            )}
          </div>
        </div>
      ) : (
        <p className={cn("mt-3 text-sm", dark ? "text-white" : "text-[#2c3628]")}>Nothing is due right now.</p>
      )}
      {!loading && others.length > 0 ? (
        <div className="mt-4">
          <p className={cn("text-xs font-medium", dark ? "text-[#3DDBC8]" : "text-[#5c7a52]")}>Also waiting</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {others.map((task) => (
              <li key={task.id}>
                <PlanTaskRow task={task} style={style} onOpen={() => onOpen(task)} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** Loop layout: the single upgrade prompt. It sits below the next step, never above it. */
function LoopUpgradeCard({
  offer,
  style,
  shadow,
}: {
  offer: UpgradeOffer;
  style: OverviewStyle;
  shadow: string;
}) {
  const dark = style === "dark";
  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-[28px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6",
        shadow,
        dark ? "border border-white/15 bg-[#141414] text-white" : "border border-[#34412f] bg-white text-[#2c3628]"
      )}
    >
      <div className="min-w-0">
        <p className={cn("text-[10px] font-bold uppercase tracking-[0.16em]", dark ? "text-[#3DDBC8]" : "text-[#34412f]")}>
          {offer.kicker}
        </p>
        <h2 className="mt-1 font-serif text-2xl leading-tight">{offer.headline}</h2>
        <p className={cn("mt-1.5 max-w-2xl text-sm leading-snug", dark ? "text-white/80" : "text-[#3e473a]")}>{offer.body}</p>
      </div>
      <Link
        href={offer.href}
        className={cn(
          "inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]",
          dark ? "bg-[#ffffff] text-[#141414]" : "bg-[#34412f] text-white"
        )}
      >
        {offer.actionLabel}
      </Link>
    </section>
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
    ? "coming-up-task flex items-center justify-between gap-3 rounded-2xl border border-white/15 px-3 py-2.5 shadow-[0_10px_24px_-20px_rgba(0,0,0,0.45)]"
    : "flex items-center justify-between gap-3 rounded-2xl border border-[#e6ebe3]/80 bg-white/70 px-3 py-2.5";
  const darkTaskStyle = dark
    ? { backgroundColor: "#3a0a0a", backgroundImage: DARK_COMING_UP_TASK }
    : undefined;
  const showWhen = task.id === "dexa-appointment" || task.id === "vo2-appointment";
  const canJoin = Boolean(task.bookingId && task.video === "ready");
  const title = (
    <span className="min-w-0">
      <span className={cn("coming-up-title block text-sm font-medium", dark ? "text-white" : "text-[#2c3628]")}>{task.title}</span>
      {showWhen && task.detail ? (
        <span className={cn("coming-up-detail mt-0.5 block text-xs", dark ? "text-[#3DDBC8]" : "text-[#5c7a52]")}>{task.detail}</span>
      ) : null}
    </span>
  );
  const actionClass = cn("coming-up-action shrink-0 text-xs", dark ? "font-medium text-[#3DDBC8]" : "text-[#5c7a52]");
  if (canJoin && task.bookingId && task.video) {
    return (
      <div className={className} style={darkTaskStyle}>
        {task.href ? (
          <Link href={task.href} className="min-w-0 flex-1" onClick={onOpen}>
            {title}
          </Link>
        ) : (
          title
        )}
        <ConsultationVideo bookingId={task.bookingId} video={task.video} className={actionClass} />
      </div>
    );
  }
  const body = (
    <>
      {title}
      <span className={actionClass}>{task.actionLabel}</span>
    </>
  );
  return task.href ? (
    <Link href={task.href} className={className} style={darkTaskStyle} onClick={onOpen}>
      {body}
    </Link>
  ) : (
    <div className={className} style={darkTaskStyle}>{body}</div>
  );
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
