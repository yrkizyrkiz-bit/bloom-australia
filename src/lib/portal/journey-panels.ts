/**
 * Journey's two stage panels, Optimise and Prevent: what each says for the
 * member's package, using only what is on file.
 *
 * Pure logic. Nothing here invents a date: the second blood test on Sanative
 * 360 is six months after the first by rule, and is worded as "around".
 */
import type { Checkups } from "@/lib/portal/checkups";
import { actionPlanName, planHref } from "@/lib/portal/loop-view";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { PLAN_TIER_LABEL, type PlanTier } from "@/lib/portal/plan-level";
import { formatDateKey } from "@/lib/portal/timeline";

export type StagePanel = {
  /** For example "03 · Optimise · In 360". */
  eyebrow: string;
  title: string;
  body: string;
  bullets: string[];
  actions: Array<{ label: string; href: string }>;
  /** True when the stage is not part of the member's package. Drawn with a dashed border. */
  locked: boolean;
};

/** Months after the first blood test that Sanative 360's second one falls due, unless a doctor moves it. */
export const SECOND_BLOOD_TEST_MONTHS = 6;

/** Add whole months to a day key, keeping the day where the month has it. */
export function addMonthsToDayKey(dateKey: string, months: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return Number.isNaN(target.getTime()) ? null : target.toISOString().slice(0, 10);
}

function bloodDateOf(checkups: Checkups | null | undefined, number: number): string | null {
  const checkup = checkups?.checkups.find((item) => item.number === number);
  return checkup?.parts.find((part) => part.kind === "BLOOD")?.result?.dateKey ?? null;
}

function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The Optimise panel. Null for a member with no package. */
export function optimisePanel(input: {
  planTier: PlanTier | null | undefined;
  /** Names of the services on the member's action plan. */
  actionPlanServices: readonly string[];
}): StagePanel | null {
  const tier = input.planTier;
  if (!tier) return null;
  if (tier === "HEALTH_CHECK") {
    // The wording of the approved concept page.
    return {
      eyebrow: "03 · Optimise · In 360",
      title: "12-week plan",
      body: "Your Health Check ends with your doctor's advice. 360 adds three more assessments and a plan built from them.",
      bullets: ["Strength development", "Cardiovascular conditioning", "Personalised nutrition"],
      actions: [{ label: "See what 360 adds", href: planHref("SANATIVE_360") }],
      locked: true,
    };
  }
  return {
    eyebrow: "03 · Optimise",
    title: actionPlanName(tier),
    body:
      input.actionPlanServices.length > 0
        ? "What your doctor has recommended so far. It is reviewed after each check-up."
        : "Your doctor sets this out at your consult, and reviews it after each check-up.",
    bullets: [...input.actionPlanServices],
    actions: [
      { label: "Open action plan", href: `${MEMBER_ROUTES.journey}#action-plan` },
      { label: "Open goals", href: MEMBER_ROUTES.plans },
    ],
    locked: false,
  };
}

/** The Prevent panel. Null for a member with no package. */
export function preventPanel(input: {
  planTier: PlanTier | null | undefined;
  checkups: Checkups | null | undefined;
}): StagePanel | null {
  const tier = input.planTier;
  if (!tier) return null;
  const firstBlood = bloodDateOf(input.checkups, 1);
  const firstLabel = firstBlood ? formatDateKey(firstBlood) : null;

  if (tier === "HEALTH_CHECK") {
    return {
      eyebrow: "04 · Prevent · In 360 plus",
      title: "See whether it worked",
      body: `A recheck compares new results against ${firstLabel ?? "your first"}. Your Health Check does not include one. You can book a single retest, or move to a plan that includes them.`,
      bullets: [],
      actions: [{ label: "See your options", href: MEMBER_ROUTES.services }],
      locked: true,
    };
  }

  if (tier === "SANATIVE_360") {
    const secondBlood = bloodDateOf(input.checkups, 2);
    const due = firstBlood ? addMonthsToDayKey(firstBlood, SECOND_BLOOD_TEST_MONTHS) : null;
    const plus = PLAN_TIER_LABEL.SANATIVE_360_PLUS;
    const more = `${plus} keeps measuring: three blood tests, three DEXA scans, two VO2 max and two strength assessments.`;
    return {
      eyebrow: "04 · Prevent · In 360 plus",
      title: secondBlood
        ? `Your second blood test: ${formatDateKey(secondBlood)}`
        : due
          ? `Your second blood test: around ${formatDateKey(due)}`
          : "Your second blood test",
      body: secondBlood
        ? `Done, and compared with your first on Insights. ${more}`
        : `It falls six months after your first, with a consult to follow, and your doctor can move the date. ${more}`,
      bullets: [],
      actions: [{ label: `Compare ${plus}`, href: planHref("SANATIVE_360_PLUS") }],
      locked: true,
    };
  }

  const current = input.checkups?.checkups.find((item) => item.number === input.checkups?.currentNumber) ?? null;
  const total = input.checkups?.checkups.length ?? 0;
  return {
    eyebrow: "04 · Prevent",
    title: current ? `Next: ${current.label.toLowerCase()}` : total > 0 ? "All check-ups this year are complete" : "Your check-ups",
    body: current
      ? `Still to come: ${joinWords(current.waitingOn.map((label) => label.toLowerCase()))}. Your doctor sets each date. Every result is compared with the one before.`
      : "Every result is compared with the one before. Open Trends to see what changed.",
    bullets: [],
    actions: [{ label: "Trends and compare", href: MEMBER_ROUTES.trends }],
    locked: false,
  };
}

/** A service on the member's action plan that they have not paid for: shown in "Do next" as an optional add-on. */
export type JourneyAddOn = { id: string; title: string; detail: string; href: string; actionLabel: string };

/**
 * Unpaid action plan services, as optional add-ons. A service that already
 * has a task in the list (it is paid and waiting to be booked) is left out.
 */
export function journeyAddOns(
  services: readonly { id: string; name: string; priceLabel: string; paid: boolean }[],
  taskTitles: readonly string[]
): JourneyAddOn[] {
  const listed = taskTitles.map((title) => title.toLowerCase());
  return services
    .filter((service) => !service.paid && !listed.some((title) => title.includes(service.name.toLowerCase())))
    .map((service) => ({
      id: service.id,
      title: service.name,
      detail: service.priceLabel ? `Optional add-on · ${service.priceLabel}` : "Optional add-on",
      href: `${MEMBER_ROUTES.journey}#action-plan`,
      actionLabel: "Add",
    }));
}

/** Care plan steps that are finished, in order, for "Show completed steps". Skipped steps are left out. */
export function completedStepTitles(
  steps: readonly { id: string; title: string; state: string }[]
): Array<{ id: string; title: string }> {
  return steps.filter((step) => step.state === "DONE").map((step) => ({ id: step.id, title: step.title }));
}
