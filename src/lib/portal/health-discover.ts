/**
 * Health as the Discover page: plain names for the tests, and one line per
 * assessment saying where it stands.
 *
 * Pure logic. Used only where the loop layout is on. Tab ids and addresses
 * never change; only the words a member reads do.
 */
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import { formatClinicComingUpWhen } from "@/lib/portal/clinic-coming-up";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { PLAN_TIER_LABEL, planTierServiceId, type PlanTier } from "@/lib/portal/plan-level";
import { servicePath } from "@/lib/portal/service-catalogue";
import { formatDateKey } from "@/lib/portal/timeline";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";

/** Member-facing names for the three physical assessments. The test's own name stays in the description. */
export const ASSESSMENT_NAME = {
  dexa: "Body composition",
  vo2: "Cardio fitness",
  vald: "Strength and balance",
} as const;

export type PhysicalAssessmentId = keyof typeof ASSESSMENT_NAME;

const HEALTH_TAB_LABEL: Record<string, string> = { ...ASSESSMENT_NAME };
const REPORTS_TAB_LABEL: Record<string, string> = {
  dexa: "Body composition report",
  vo2: "Cardio fitness report",
  vald: "Strength and balance report",
};

/** Health tabs with loop names. The same tabs, ids and addresses come back; only labels differ. */
export function loopHealthTabs<T extends { id: string; label: string }>(tabs: readonly T[], loopLayout: boolean): T[] {
  return tabs.map((tab) => (loopLayout && HEALTH_TAB_LABEL[tab.id] ? { ...tab, label: HEALTH_TAB_LABEL[tab.id] } : tab));
}

/** Insights tabs with loop names. */
export function loopReportsTabs<T extends { id: string; label: string }>(tabs: readonly T[], loopLayout: boolean): T[] {
  return tabs.map((tab) => (loopLayout && REPORTS_TAB_LABEL[tab.id] ? { ...tab, label: REPORTS_TAB_LABEL[tab.id] } : tab));
}

/** The page title for a physical assessment: the loop name, or today's name when the loop layout is off. */
export function assessmentPageTitle(id: PhysicalAssessmentId, loopLayout: boolean, fallback: string): string {
  return loopLayout ? ASSESSMENT_NAME[id] : fallback;
}

const TEST_NAME: Record<PhysicalAssessmentId, string> = {
  dexa: "DEXA scan",
  vo2: "VO2 max test",
  vald: "Grip and force tests",
};

const TAB_HREF: Record<PhysicalAssessmentId, string> = {
  dexa: MEMBER_ROUTES.dexa,
  vo2: MEMBER_ROUTES.vo2,
  vald: MEMBER_ROUTES.vald,
};

/**
 * ready: results are published. review: done, report being prepared.
 * booked: a visit is booked. book: paid for, not booked yet.
 * included: in the member's package, nothing arranged yet.
 * upgrade: not in the member's package; a higher package includes it.
 * clinic: the member has no package; the test is sold in The Clinic.
 */
export type AssessmentState = "ready" | "review" | "booked" | "book" | "included" | "upgrade" | "clinic";

export type AssessmentCard = {
  id: "blood" | PhysicalAssessmentId;
  name: string;
  /** For example "DEXA scan · Wed 9 Dec 2026" or "DEXA scan · not measured yet". */
  detail: string;
  state: AssessmentState | "blood" | "blood-pending";
  /** The short status or action, for example "Results ready" or "Included in 360". */
  statusLabel: string;
  href: string;
};

type VisitStatus = {
  purchased: boolean;
  needsBooking: boolean;
  completed: boolean;
  reportReady: boolean;
  appointment: { status: string; scheduledAt: string } | null;
  bookHref: string;
};

function visitFromDexa(status: DexaFulfilmentStatus | null | undefined): VisitStatus | null {
  if (!status) return null;
  return {
    purchased: status.purchased,
    needsBooking: status.needsBooking,
    completed: status.scanCompleted,
    reportReady: status.reportReady,
    appointment: status.appointment
      ? { status: status.appointment.status, scheduledAt: status.appointment.scheduledAt }
      : null,
    bookHref: status.bookHref || MEMBER_ROUTES.dexaBook,
  };
}

function visitFromVo2(status: Vo2FulfilmentStatus | null | undefined): VisitStatus | null {
  if (!status) return null;
  return {
    purchased: status.purchased,
    needsBooking: status.needsBooking,
    completed: status.assessmentCompleted,
    reportReady: status.reportReady,
    appointment: status.appointment
      ? { status: status.appointment.status, scheduledAt: status.appointment.scheduledAt }
      : null,
    bookHref: status.bookHref || MEMBER_ROUTES.vo2Book,
  };
}

function openBooked(visit: VisitStatus): boolean {
  return visit.appointment?.status === "SCHEDULED" || visit.appointment?.status === "CONFIRMED";
}

const SHORT_PLAN: Record<PlanTier, string> = {
  HEALTH_CHECK: "Health Check",
  SANATIVE_360: "360",
  SANATIVE_360_PLUS: "360 plus",
};

function dayLabel(dateKey: string | null | undefined): string | null {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}/.test(dateKey)) return null;
  return formatDateKey(dateKey.slice(0, 10)) || null;
}

/**
 * Where one physical assessment stands, most pressing first:
 * a report in review, then a booked visit, then a visit to book, then
 * published results, then what the member's package says about it.
 */
function physicalCard(input: {
  id: PhysicalAssessmentId;
  planTier: PlanTier | null;
  visit: VisitStatus | null;
  latestResultDateKey: string | null;
  bookLabel: string;
}): AssessmentCard {
  const { id, visit } = input;
  const base = { id, name: ASSESSMENT_NAME[id] };
  const test = TEST_NAME[id];

  if (visit?.purchased && visit.completed && !visit.reportReady) {
    return { ...base, detail: `${test} · done, report being prepared`, state: "review", statusLabel: "In review", href: TAB_HREF[id] };
  }
  if (visit?.purchased && !visit.completed && visit.appointment && openBooked(visit)) {
    const when = formatClinicComingUpWhen(visit.appointment.scheduledAt);
    return { ...base, detail: when ? `${test} · ${when}` : `${test} · booked`, state: "booked", statusLabel: "Booked", href: visit.bookHref };
  }
  if (visit?.purchased && visit.needsBooking) {
    return { ...base, detail: `${test} · not yet booked`, state: "book", statusLabel: input.bookLabel, href: visit.bookHref };
  }

  const resultDay = dayLabel(input.latestResultDateKey);
  if (input.latestResultDateKey) {
    return { ...base, detail: resultDay ? `${test} · ${resultDay}` : test, state: "ready", statusLabel: "Results ready", href: TAB_HREF[id] };
  }

  const detail = `${test} · not measured yet`;
  if (input.planTier === "HEALTH_CHECK") {
    return {
      ...base,
      detail,
      state: "upgrade",
      statusLabel: `Included in ${SHORT_PLAN.SANATIVE_360}`,
      href: servicePath(planTierServiceId("SANATIVE_360")),
    };
  }
  if (input.planTier) {
    return { ...base, detail, state: "included", statusLabel: "Included in your plan", href: MEMBER_ROUTES.careTeam };
  }
  return { ...base, detail, state: "clinic", statusLabel: "In The Clinic", href: MEMBER_ROUTES.services };
}

export type DiscoverInput = {
  planTier: PlanTier | null;
  /** Markers tested on the latest blood panel, and that panel's date (YYYY-MM-DD). */
  blood: { tested: number; panelDateKey: string | null } | null;
  dexa: DexaFulfilmentStatus | null | undefined;
  vo2: Vo2FulfilmentStatus | null | undefined;
  /** Date of the latest published result of each kind (YYYY-MM-DD), or null when there is none. */
  latest: { dexa: string | null; vo2: string | null; vald: string | null };
};

/** The four assessment cards at the top of Health: blood, body composition, cardio fitness, strength. */
export function discoverAssessments(input: DiscoverInput): AssessmentCard[] {
  const tested = Math.max(0, Math.floor(input.blood?.tested ?? 0));
  const bloodDay = dayLabel(input.blood?.panelDateKey);
  const blood: AssessmentCard =
    tested > 0
      ? {
          id: "blood",
          name: "Blood",
          detail: `${tested} ${tested === 1 ? "marker" : "markers"}${bloodDay ? ` · ${bloodDay}` : ""}`,
          state: "blood",
          statusLabel: "Showing below",
          href: MEMBER_ROUTES.biomarkers,
        }
      : {
          id: "blood",
          name: "Blood",
          detail: "Blood test · results to come",
          state: "blood-pending",
          statusLabel: "Awaiting results",
          href: MEMBER_ROUTES.timeline,
        };

  const dexaVisit = visitFromDexa(input.dexa);
  const vo2Visit = visitFromVo2(input.vo2);

  const dexa = physicalCard({
    id: "dexa",
    planTier: input.planTier,
    visit: dexaVisit,
    latestResultDateKey: input.latest.dexa,
    bookLabel: "Book scan",
  });
  const vo2 = physicalCard({
    id: "vo2",
    planTier: input.planTier,
    visit: vo2Visit,
    latestResultDateKey: input.latest.vo2,
    bookLabel: "Book assessment",
  });
  // Strength and balance is tested in the same visit as cardio fitness, so it
  // follows that visit until its own results are published.
  const vald = input.latest.vald
    ? physicalCard({ id: "vald", planTier: input.planTier, visit: null, latestResultDateKey: input.latest.vald, bookLabel: "" })
    : physicalCard({ id: "vald", planTier: input.planTier, visit: vo2Visit, latestResultDateKey: null, bookLabel: "Book assessment" });

  return [blood, dexa, vo2, vald];
}

export type NotMeasuredCopy = { title: string; message: string; href: string; label: string };

/**
 * The empty state for a Health Check member opening a test their package does
 * not include. Null for everyone else, so today's empty state stays.
 */
export function notMeasuredCopy(id: PhysicalAssessmentId, planTier: PlanTier | null | undefined): NotMeasuredCopy | null {
  if (planTier !== "HEALTH_CHECK") return null;
  const plan = PLAN_TIER_LABEL.SANATIVE_360;
  const what: Record<PhysicalAssessmentId, string> = {
    dexa: "A DEXA scan measures bone density, muscle and body fat.",
    vo2: "A VO2 max test measures your cardiovascular fitness.",
    vald: "Grip and force tests measure your strength, power and balance.",
  };
  return {
    title: `${ASSESSMENT_NAME[id]} is not measured yet`,
    message: `${what[id]} It is included in ${plan}.`,
    href: servicePath(planTierServiceId("SANATIVE_360")),
    label: `See what ${plan} adds`,
  };
}
