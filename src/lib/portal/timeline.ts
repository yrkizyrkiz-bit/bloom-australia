/**
 * The member timeline: what is coming up and what has happened.
 *
 * Pure logic. The API route loads the rows, this file decides what each one
 * means to the member (to book, booked, awaiting results, completed,
 * cancelled) and where it sits (Now or Past). Nothing here writes anything.
 */

import {
  DEXA_BOOK_HREF,
  DEXA_BOOK_SUBTITLE,
  DEXA_FULFILMENT_MARKER,
  dexaAppointmentHasReport,
  dexaBookHref,
  isDexaAppointmentTitle,
  isDexaNeedsBookingReminder,
  isDexaReminderText,
  type DexaVisitRef,
} from "@/lib/dexa/fulfilment-shared";
import {
  VO2_BOOK_HREF,
  VO2_BOOK_SUBTITLE,
  VO2_FULFILMENT_MARKER,
  isVo2AppointmentTitle,
  isVo2NeedsBookingReminder,
  isVo2ReminderText,
  vo2AppointmentHasReport,
  vo2BookHref,
  type Vo2VisitRef,
} from "@/lib/vo2/fulfilment-shared";
import {
  DOCTOR_CONSULT_BOOK_HREF,
  DOCTOR_CONSULT_BOOK_SUBTITLE,
  DOCTOR_CONSULT_FULFILMENT_MARKER,
  NUTRITION_CONSULT_FULFILMENT_MARKER,
  NUTRITION_CONSULT_HREF,
  NUTRITION_CONSULT_SUBTITLE,
  isDoctorConsultNeedsBookingReminder,
  isDoctorConsultReminderText,
  isNutritionConsultReminderText,
} from "@/lib/portal/consult-fulfilment-shared";
import {
  healthCheckRecordHref,
  type HealthCheckRecordSummary,
} from "@/lib/health-check/fulfilment-shared";
import { dayKeyLabel, monthYearLabel, parseDayKey } from "./date-labels";
import { MEMBER_ROUTES } from "./navigation";
import {
  CLINIC_INCOMPLETE_ATTENDANCE_MESSAGE,
  INCOMPLETE_REBOOK_MESSAGE,
  isVisitStillCurrent,
  sameUtcMinute,
} from "@/lib/appointments/visit-window";

export const DEFAULT_TIMELINE_TIMEZONE = "Australia/Sydney";

export const TIMELINE_KINDS = [
  "consultation",
  "blood_test",
  "appointment",
  "results",
  "reminder",
  "goal",
] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number];

export const TIMELINE_STATES = [
  "to_book",
  "booked",
  "awaiting_results",
  "completed",
  "cancelled",
  "missed",
  "past",
] as const;
export type TimelineState = (typeof TIMELINE_STATES)[number];

export const TIMELINE_STATE_LABEL: Record<TimelineState, string> = {
  to_book: "To book",
  booked: "Booked",
  awaiting_results: "Awaiting results",
  completed: "Completed",
  cancelled: "Cancelled",
  missed: "Missed",
  past: "Past",
};

/** Clinic visit rows name the report stage, not the appointment status. */
export const CLINIC_STAGE_LABEL = {
  booked: "Booked",
  inReview: "Report in review",
  ready: "Report ready",
} as const;

export type TimelineSection = "action" | "upcoming" | "past";

export interface TimelineEvent {
  /** Stable across loads: the kind and the row it came from. */
  id: string;
  kind: TimelineKind;
  state: TimelineState;
  /** Wording for the status chip. Usually the state's label. */
  stateLabel: string;
  section: TimelineSection;
  title: string;
  subtitle: string | null;
  /** ISO instant used for ordering. */
  at: string;
  /** The event has a date but no meaningful time of day. */
  allDay: boolean;
  /** YYYY-MM-DD as the member sees it. */
  dateKey: string;
  dateLabel: string;
  timeLabel: string | null;
  /** Short zone name for that time on that day, such as AEDT or AEST. */
  timeZoneLabel: string | null;
  durationMinutes: number | null;
  /** Extra lines for the detail view, already in plain words. */
  details: string[];
  /** The date has passed and the item is still open. */
  overdue: boolean;
  href: string | null;
  hrefLabel: string | null;
  /** The link goes into Health, which needs results access. */
  hrefNeedsHealth: boolean;
  /** Extra action, e.g. booking & referral beside View DEXA report. */
  secondaryHref: string | null;
  secondaryHrefLabel: string | null;
}

export interface TimelineMonth {
  /** YYYY-MM */
  key: string;
  label: string;
  events: TimelineEvent[];
}

export interface MemberTimeline {
  timezone: string;
  /** The place the times are shown for, such as Sydney. */
  timezonePlace: string;
  action: TimelineEvent[];
  upcoming: TimelineEvent[];
  past: TimelineMonth[];
  counts: { action: number; upcoming: number; past: number };
}

/* ------------------------------------------------------------------ */
/* Inputs                                                              */
/* ------------------------------------------------------------------ */

type DateInput = Date | string;

export interface TimelineBookingInput {
  id: string;
  scheduledAt: DateInput;
  duration?: number | null;
  status: string;
  doctorName?: string | null;
  appointmentType?: string | null;
  bookingType?: string | null;
}

export interface TimelineAppointmentInput {
  id: string;
  type: string;
  title?: string | null;
  scheduledAt: DateInput;
  createdAt?: DateInput | null;
  duration?: number | null;
  status: string;
  location?: string | null;
}

export interface TimelineReminderInput {
  id: string;
  type: string;
  title: string;
  description?: string | null;
  dueDate: DateInput;
  isCompleted: boolean;
  completedAt?: DateInput | null;
  isActive: boolean;
}

export interface TimelineGoalInput {
  id: string;
  biomarkerName: string;
  targetValue: number;
  unit?: string | null;
  targetDate: DateInput;
  status: string;
  completedAt?: DateInput | null;
}

export interface TimelinePanelInput {
  /** YYYY-MM-DD, the day the sample was taken. */
  dateKey: string;
  markerCount: number;
}

export interface TimelineInput {
  now: Date;
  timezone?: string | null;
  bookings?: readonly TimelineBookingInput[];
  appointments?: readonly TimelineAppointmentInput[];
  reminders?: readonly TimelineReminderInput[];
  goals?: readonly TimelineGoalInput[];
  panels?: readonly TimelinePanelInput[];
  /** Latest uploaded DEXA scan date (ISO). Used to clear “awaiting report”. */
  latestDexaScanAt?: string | null;
  /** When the latest DEXA scan was imported. Used to match a scan to a visit. */
  latestDexaScanCreatedAt?: string | null;
  /** Import times for every DEXA scan. Each report attaches to one visit. */
  dexaScanCreatedAts?: readonly string[] | null;
  /** When the latest VO2 test was imported. Used to match a test to a visit. */
  latestVo2TestCreatedAt?: string | null;
  /** Import times for every VO2 test. Each report attaches to one visit. */
  vo2TestCreatedAts?: readonly string[] | null;
  healthChecks?: readonly Pick<
    HealthCheckRecordSummary,
    "id" | "purchasedAt" | "packageName" | "resultDateKey" | "resultsHref" | "doctorReportReady" | "recordHref"
  >[] | null;
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function resolveTimelineTimezone(timezone: string | null | undefined): string {
  const candidate = timezone?.trim();
  if (!candidate) return DEFAULT_TIMELINE_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TIMELINE_TIMEZONE;
  }
}

function toDate(value: DateInput | null | undefined): Date | null {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** YYYY-MM-DD for an instant, as read on a clock in `timezone`. */
export function dateKeyInZone(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function isDateKey(value: string | null | undefined): value is string {
  return parseDayKey(value) !== null;
}

function dateFromKey(key: string): Date {
  const match = DATE_KEY.exec(key);
  if (!match) return new Date(NaN);
  // Midday UTC keeps the calendar day stable in every Australian time zone.
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
}

/** "Tue 14 Nov 2026" */
export function formatDateKey(key: string): string {
  return dayKeyLabel(key, { weekday: true });
}

/** "November 2026" */
export function formatMonthKey(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return "";
  return monthYearLabel(Number(match[1]), Number(match[2]));
}

/** "2:30 pm" */
export function formatTimeInZone(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(date)
    .replace(/\u202f|\u00a0/g, " ")
    .toLowerCase();
}

/** Short zone name on a given day, such as AEDT or AEST. */
export function timezoneShortLabel(date: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-AU", {
      timeZone: timezone,
      timeZoneName: "short",
    }).formatToParts(date);
    return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

/** "Australia/Sydney" as "Sydney", "Australia/Broken_Hill" as "Broken Hill". */
export function timezonePlaceName(timezone: string): string {
  const place = timezone.split("/").pop() ?? "";
  return place.replace(/_/g, " ").trim();
}

/* ------------------------------------------------------------------ */
/* Building events                                                     */
/* ------------------------------------------------------------------ */

const CONSULT_MODE: Record<string, string> = {
  PHONE_CONSULT: "Phone consultation",
  VIDEO_CONSULT: "Video consultation",
  IN_PERSON: "In-person consultation",
};

const BOOKING_OPEN = new Set(["BOOKING_CONFIRMED", "BOOKING_RESCHEDULED"]);
const APPOINTMENT_OPEN = new Set(["SCHEDULED", "CONFIRMED"]);

function cleanText(value: string | null | undefined, max = 160): string | null {
  const text = value?.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function minutes(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 24 * 60
    ? Math.round(value)
    : null;
}

function durationLine(duration: number | null): string | null {
  if (!duration) return null;
  if (duration < 60) return `About ${duration} minutes`;
  const hours = Math.floor(duration / 60);
  const rest = duration % 60;
  const hourWord = hours === 1 ? "1 hour" : `${hours} hours`;
  return rest ? `About ${hourWord} ${rest} minutes` : `About ${hourWord}`;
}

interface Draft {
  id: string;
  kind: TimelineKind;
  state: TimelineState;
  stateLabel?: string;
  section: TimelineSection;
  title: string;
  subtitle?: string | null;
  at: Date;
  allDay: boolean;
  /** Fixed calendar day for all-day items that are stored as a UTC day. */
  dateKey?: string;
  durationMinutes?: number | null;
  details?: Array<string | null>;
  overdue?: boolean;
  href?: string | null;
  hrefLabel?: string | null;
  hrefNeedsHealth?: boolean;
  secondaryHref?: string | null;
  secondaryHrefLabel?: string | null;
}

function finish(draft: Draft, timezone: string): TimelineEvent {
  const dateKey = draft.dateKey ?? dateKeyInZone(draft.at, timezone);
  return {
    id: draft.id,
    kind: draft.kind,
    state: draft.state,
    stateLabel: draft.stateLabel ?? TIMELINE_STATE_LABEL[draft.state],
    section: draft.section,
    title: draft.title,
    subtitle: draft.subtitle ?? null,
    at: draft.at.toISOString(),
    allDay: draft.allDay,
    dateKey,
    dateLabel: formatDateKey(dateKey),
    timeLabel: draft.allDay ? null : formatTimeInZone(draft.at, timezone),
    // Worked out per event: daylight saving changes the name through the year.
    timeZoneLabel: draft.allDay ? null : timezoneShortLabel(draft.at, timezone) || null,
    durationMinutes: draft.durationMinutes ?? null,
    details: (draft.details ?? []).filter((line): line is string => Boolean(line)),
    overdue: draft.overdue ?? false,
    href: draft.href ?? null,
    hrefLabel: draft.href ? (draft.hrefLabel ?? null) : null,
    hrefNeedsHealth: Boolean(draft.href && draft.hrefNeedsHealth),
    secondaryHref: draft.secondaryHref ?? null,
    secondaryHrefLabel: draft.secondaryHref ? (draft.secondaryHrefLabel ?? null) : null,
  };
}

const CHANGE_HELP = "Need to change this? Message your care team and we will sort it out.";

function bookingDraft(booking: TimelineBookingInput, now: Date): Draft | null {
  const at = toDate(booking.scheduledAt);
  if (!at) return null;
  // A held slot is a checkout step, not an appointment.
  if (booking.status === "SLOT_HELD") return null;

  const duration = minutes(booking.duration);
  const future = isVisitStillCurrent(at, duration, now);
  const mode = CONSULT_MODE[booking.appointmentType ?? ""] ?? "Consultation";
  const doctor = cleanText(booking.doctorName, 80);
  const base = {
    id: `consultation:${booking.id}`,
    kind: "consultation" as const,
    title: "Doctor consultation",
    subtitle: doctor ? `${mode} with ${doctor}` : mode,
    at,
    allDay: false,
    durationMinutes: duration,
  };

  if (booking.status === "BOOKING_CANCELLED") {
    return { ...base, state: "cancelled", section: "past" };
  }
  if (booking.status === "BOOKING_NO_SHOW") {
    return { ...base, state: "missed", section: "past" };
  }
  if (booking.status === "BOOKING_COMPLETED") {
    return { ...base, state: "completed", section: "past", details: [durationLine(duration)] };
  }
  if (!BOOKING_OPEN.has(booking.status)) return null;

  if (future) {
    return {
      ...base,
      state: "booked",
      section: "upcoming",
      details: [
        durationLine(duration),
        booking.appointmentType === "PHONE_CONSULT"
          ? "Your doctor will call the phone number on your account."
          : null,
        CHANGE_HELP,
      ],
      href: MEMBER_ROUTES.careTeam,
      hrefLabel: "Message care team",
    };
  }
  // Past the visit and the 10 minute leeway, still not closed: ask to rebook.
  return {
    ...base,
    kind: "reminder",
    id: `reminder:inc_bk_${booking.id}`,
    state: "to_book",
    stateLabel: "Rebook",
    section: "action",
    details: [INCOMPLETE_REBOOK_MESSAGE],
    href: MEMBER_ROUTES.careTeam,
    hrefLabel: "Message care team",
  };
}

/**
 * How long a finished blood test keeps saying "Awaiting results". Past this,
 * a test with no results is history rather than something still in flight.
 */
export const AWAITING_RESULTS_WINDOW_DAYS = 45;

const APPOINTMENT_TITLE: Record<string, string> = {
  BLOOD_TEST: "Blood test",
  CONSULTATION: "Consultation",
  FOLLOW_UP: "Follow-up",
  GENERAL: "Appointment",
};

function clinicRecordLink(
  title: string | null | undefined,
  appointmentId: string
): {
  href?: string;
  hrefLabel?: string;
} {
  if (isDexaAppointmentTitle(title)) return { href: dexaBookHref(appointmentId), hrefLabel: "View" };
  if (isVo2AppointmentTitle(title)) return { href: vo2BookHref(appointmentId), hrefLabel: "View" };
  return {};
}

function dexaVisitHasReport(
  appointment: TimelineAppointmentInput,
  visits: readonly DexaVisitRef[],
  scanCreatedAts: readonly string[],
  latestDexaScanCreatedAt: string | null,
  latestDexaScanAt: string | null
): boolean {
  const createdAts = scanCreatedAts.length
    ? scanCreatedAts
    : latestDexaScanCreatedAt
      ? [latestDexaScanCreatedAt]
      : [];
  if (createdAts.length) {
    return dexaAppointmentHasReport(appointment.id, createdAts, visits);
  }
  // Legacy callers only know that a scan exists. Keep that visit completed then.
  return Boolean(latestDexaScanAt && toDate(latestDexaScanAt));
}

function vo2VisitHasReport(
  appointment: TimelineAppointmentInput,
  visits: readonly Vo2VisitRef[],
  testCreatedAts: readonly string[],
  latestVo2TestCreatedAt: string | null
): boolean {
  const createdAts = testCreatedAts.length
    ? testCreatedAts
    : latestVo2TestCreatedAt
      ? [latestVo2TestCreatedAt]
      : [];
  if (createdAts.length) {
    return vo2AppointmentHasReport(appointment.id, createdAts, visits);
  }
  return false;
}

function appointmentDraft(
  appointment: TimelineAppointmentInput,
  now: Date,
  timezone: string,
  latestPanelKey: string | null,
  latestDexaScanAt: string | null,
  latestDexaScanCreatedAt: string | null,
  dexaScanCreatedAts: readonly string[],
  dexaVisits: readonly DexaVisitRef[],
  latestVo2TestCreatedAt: string | null,
  vo2TestCreatedAts: readonly string[],
  vo2Visits: readonly Vo2VisitRef[]
): Draft | null {
  const at = toDate(appointment.scheduledAt);
  if (!at) return null;

  const bloodTest = appointment.type === "BLOOD_TEST";
  const dexa = isDexaAppointmentTitle(appointment.title);
  const vo2 = isVo2AppointmentTitle(appointment.title);
  const clinicBook = dexa || vo2;
  const clinicHref = dexa ? dexaBookHref(appointment.id) : vo2 ? vo2BookHref(appointment.id) : MEMBER_ROUTES.careTeam;
  const duration = minutes(appointment.duration);
  const future = isVisitStillCurrent(at, duration, now);
  const typeTitle = APPOINTMENT_TITLE[appointment.type] ?? "Appointment";
  const customTitle = cleanText(appointment.title, 80);
  const location = cleanText(appointment.location, 120);
  const base = {
    id: `${bloodTest ? "blood_test" : "appointment"}:${appointment.id}`,
    kind: bloodTest ? ("blood_test" as const) : ("appointment" as const),
    title: clinicBook && customTitle ? customTitle : typeTitle,
    subtitle: clinicBook
      ? location
      : customTitle && customTitle.toLowerCase() !== typeTitle.toLowerCase()
        ? customTitle
        : null,
    at,
    allDay: false,
    durationMinutes: duration,
  };
  const record = clinicRecordLink(appointment.title, appointment.id);

  if (appointment.status === "CANCELLED") {
    return { ...base, state: "cancelled", section: "past", ...record };
  }
  if (appointment.status === "NO_SHOW") {
    return { ...base, state: "missed", section: "past", ...record };
  }

  const open = APPOINTMENT_OPEN.has(appointment.status);
  if (!open && appointment.status !== "COMPLETED") return null;

  if (open && future) {
    return {
      ...base,
      state: "booked",
      stateLabel: clinicBook ? CLINIC_STAGE_LABEL.booked : undefined,
      section: "upcoming",
      details: [location ? `Where: ${location}` : null, durationLine(duration), CHANGE_HELP],
      href: clinicBook ? clinicHref : MEMBER_ROUTES.careTeam,
      hrefLabel: clinicBook ? "View" : "Message care team",
    };
  }

  if (bloodTest && appointment.status === "COMPLETED") {
    // Results count once a panel is dated on or after the day of the test.
    const testDay = dateKeyInZone(at, timezone);
    const resultsIn = latestPanelKey != null && latestPanelKey >= testDay;
    const recent = now.getTime() - at.getTime() <= AWAITING_RESULTS_WINDOW_DAYS * 86_400_000;
    if (!resultsIn && recent) {
      return {
        ...base,
        state: "awaiting_results",
        section: "action",
        details: [
          "Your sample is with the lab. Results appear in Health once your care team has checked them.",
        ],
      };
    }
    return { ...base, state: "completed", section: "past" };
  }

  if (appointment.status === "COMPLETED") {
    if (dexa) {
      // A visit marked completed before its booked time is still ahead of the member.
      if (future) {
        return {
          ...base,
          state: "booked",
          stateLabel: CLINIC_STAGE_LABEL.booked,
          section: "upcoming",
          details: [location ? `Where: ${location}` : null, durationLine(duration), CHANGE_HELP],
          href: clinicHref,
          hrefLabel: "View",
        };
      }
      // Clinical scanDate can predate the booking. A report counts only after this visit.
      const reportIn = dexaVisitHasReport(
        appointment,
        dexaVisits,
        dexaScanCreatedAts,
        latestDexaScanCreatedAt,
        latestDexaScanAt
      );
      if (!reportIn) {
        return {
          ...base,
          state: "awaiting_results",
          stateLabel: CLINIC_STAGE_LABEL.inReview,
          section: "action",
          details: [
            "Your scan is complete. Open your record for the referral and progress — results appear once your care team uploads the report.",
          ],
          href: clinicHref,
          hrefLabel: "View",
        };
      }
      // Timeline keeps the chronological appointment. Drawer offers the Insights report + booking/referral.
      return {
        ...base,
        state: "completed",
        stateLabel: CLINIC_STAGE_LABEL.ready,
        section: "past",
        href: MEMBER_ROUTES.dexaReport,
        hrefLabel: "View DEXA report",
        secondaryHref: clinicHref,
        secondaryHrefLabel: "Booking & referral",
      };
    }
    if (vo2) {
      // A visit marked completed before its booked time is still ahead of the member.
      if (future) {
        return {
          ...base,
          state: "booked",
          stateLabel: CLINIC_STAGE_LABEL.booked,
          section: "upcoming",
          details: [location ? `Where: ${location}` : null, durationLine(duration), CHANGE_HELP],
          href: clinicHref,
          hrefLabel: "View",
        };
      }
      const reportIn = vo2VisitHasReport(
        appointment,
        vo2Visits,
        vo2TestCreatedAts,
        latestVo2TestCreatedAt
      );
      if (!reportIn) {
        return {
          ...base,
          state: "awaiting_results",
          stateLabel: CLINIC_STAGE_LABEL.inReview,
          section: "action",
          details: [
            "Your assessment is complete. Results appear once your care team uploads the report.",
          ],
          href: clinicHref,
          hrefLabel: "View",
        };
      }
      return {
        ...base,
        state: "completed",
        stateLabel: CLINIC_STAGE_LABEL.ready,
        section: "past",
        href: MEMBER_ROUTES.vo2Report,
        hrefLabel: "View VO2 report",
        secondaryHref: clinicHref,
        secondaryHrefLabel: "Booking details",
      };
    }
    return { ...base, state: "completed", section: "past" };
  }

  // Open booking past the visit and the 10 minute leeway, still not closed.
  if (clinicBook) {
    return {
      ...base,
      kind: "reminder",
      id: `reminder:inc_ap_${appointment.id}`,
      state: "to_book",
      stateLabel: "Waiting for clinic",
      section: "action",
      details: [CLINIC_INCOMPLETE_ATTENDANCE_MESSAGE],
      href: MEMBER_ROUTES.careTeam,
      hrefLabel: "Message care team",
      secondaryHref: clinicHref,
      secondaryHrefLabel: dexa ? "Booking & referral" : "Booking details",
    };
  }
  return {
    ...base,
    kind: "reminder",
    id: `reminder:inc_ap_${appointment.id}`,
    state: "to_book",
    stateLabel: "Rebook",
    section: "action",
    details: [INCOMPLETE_REBOOK_MESSAGE],
    href: MEMBER_ROUTES.careTeam,
    hrefLabel: "Message care team",
  };
}

function reminderDraft(reminder: TimelineReminderInput, now: Date, timezone: string): Draft | null {
  const due = toDate(reminder.dueDate);
  if (!due) return null;
  const title = cleanText(reminder.title, 100) ?? "Reminder";
  const description = cleanText(
    (reminder.description ?? "")
      .replace(DEXA_FULFILMENT_MARKER, "")
      .replace(VO2_FULFILMENT_MARKER, "")
      .replace(DOCTOR_CONSULT_FULFILMENT_MARKER, "")
      .replace(NUTRITION_CONSULT_FULFILMENT_MARKER, "")
      .trim(),
    240
  );
  const dexa = isDexaReminderText(title, reminder.description);
  const vo2 = !dexa && isVo2ReminderText(title, reminder.description);
  const doctorConsult = !dexa && !vo2 && isDoctorConsultReminderText(title, reminder.description);
  const nutritionConsult = !dexa && !vo2 && !doctorConsult && isNutritionConsultReminderText(title, reminder.description);
  const clinicBook = dexa || vo2 || doctorConsult;
  const clinicNeedsBooking = dexa
    ? isDexaNeedsBookingReminder(title, reminder.description)
    : vo2
      ? isVo2NeedsBookingReminder(title, reminder.description)
      : doctorConsult && isDoctorConsultNeedsBookingReminder(title, reminder.description);

  // Booked visits already appear as the appointment. Closed reminders are the
  // reschedule trail, so Timeline keeps the service rather than each nudge.
  if (reminder.isCompleted || !reminder.isActive) return null;
  if (clinicBook && !clinicNeedsBooking) return null;

  const bookable = reminder.type === "TEST" || reminder.type === "APPOINTMENT";
  const overdue = dateKeyInZone(due, timezone) < dateKeyInZone(now, timezone);
  const href = dexa
    ? DEXA_BOOK_HREF
    : vo2
      ? VO2_BOOK_HREF
      : doctorConsult
        ? DOCTOR_CONSULT_BOOK_HREF
        : nutritionConsult
          ? NUTRITION_CONSULT_HREF
          : bookable
            ? reminder.type === "TEST"
              ? MEMBER_ROUTES.services
              : MEMBER_ROUTES.careTeam
            : null;
  const hrefLabel = clinicBook
    ? "Book"
    : nutritionConsult
      ? "Message care team"
      : bookable
        ? reminder.type === "TEST"
          ? "See testing options"
          : "Message care team"
        : null;
  return {
    id: `reminder:${reminder.id}`,
    kind: "reminder",
    title: clinicBook
      ? dexa
        ? "DEXA Body Composition and Bone Mineral Density"
        : vo2
          ? "VO2 Max & Physical Assessment"
          : "Doctor Consult"
      : nutritionConsult
        ? "Nutrition Consult"
        : title,
    allDay: true,
    at: due,
    state: "to_book",
    stateLabel: nutritionConsult ? "To do" : bookable || clinicBook ? TIMELINE_STATE_LABEL.to_book : "To do",
    section: "action",
    overdue,
    subtitle: dexa
      ? DEXA_BOOK_SUBTITLE
      : vo2
        ? VO2_BOOK_SUBTITLE
        : doctorConsult
          ? DOCTOR_CONSULT_BOOK_SUBTITLE
          : nutritionConsult
            ? NUTRITION_CONSULT_SUBTITLE
            : undefined,
    details: [description],
    href,
    hrefLabel,
  };
}

function healthCheckDraft(
  check: NonNullable<TimelineInput["healthChecks"]>[number],
  now: Date,
  timezone: string
): Draft | null {
  const purchased = toDate(check.purchasedAt);
  if (!purchased) return null;
  const resultsReady = Boolean(check.resultsHref);
  const reportReady = Boolean(check.doctorReportReady);
  const at = check.resultDateKey ? new Date(`${check.resultDateKey}T00:00:00.000Z`) : purchased;
  const overdue = !resultsReady && dateKeyInZone(purchased, timezone) < dateKeyInZone(now, timezone);
  return {
    id: `appointment:${check.id}`,
    kind: "appointment",
    title: check.packageName || "Sanative Health Check",
    allDay: true,
    at,
    state: reportReady ? "completed" : resultsReady ? "awaiting_results" : "booked",
    stateLabel: reportReady
      ? CLINIC_STAGE_LABEL.ready
      : resultsReady
        ? CLINIC_STAGE_LABEL.inReview
        : "In progress",
    section: reportReady ? "past" : "action",
    overdue,
    subtitle: resultsReady
      ? `Health test ${check.resultDateKey}`
      : "Follow the steps on your Health Check record.",
    details: [
      resultsReady
        ? "This record is linked to the dated health test."
        : "Your Health Check record opened at purchase.",
    ],
    href: check.recordHref || healthCheckRecordHref(check.id),
    hrefLabel: "View",
    hrefNeedsHealth: false,
    secondaryHref: reportReady ? check.resultsHref : null,
    secondaryHrefLabel: reportReady ? "View results" : null,
  };
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  return String(Math.round(value * 100) / 100);
}

function goalDraft(goal: TimelineGoalInput, now: Date, timezone: string): Draft | null {
  const target = toDate(goal.targetDate);
  if (!target) return null;
  const name = cleanText(goal.biomarkerName, 80) ?? "Health goal";
  const unit = cleanText(goal.unit, 20);
  const targetLine = `Target: ${formatNumber(goal.targetValue)}${unit ? ` ${unit}` : ""}`;
  const base = {
    id: `goal:${goal.id}`,
    kind: "goal" as const,
    title: `Goal: ${name}`,
    subtitle: targetLine,
    allDay: true,
    href: MEMBER_ROUTES.plans,
    hrefLabel: "Open Plans",
  };

  if (goal.status === "ACHIEVED") {
    return {
      ...base,
      at: toDate(goal.completedAt) ?? target,
      state: "completed",
      stateLabel: "Achieved",
      section: "past",
    };
  }
  if (goal.status !== "IN_PROGRESS") return null;

  const passed = dateKeyInZone(target, timezone) < dateKeyInZone(now, timezone);
  if (passed) {
    return {
      ...base,
      at: target,
      state: "past",
      stateLabel: "Target date passed",
      section: "past",
    };
  }
  return { ...base, at: target, state: "booked", stateLabel: "Target date", section: "upcoming" };
}

function panelDraft(panel: TimelinePanelInput): Draft | null {
  if (!isDateKey(panel.dateKey)) return null;
  const count = Math.max(0, Math.floor(panel.markerCount));
  if (count === 0) return null;
  return {
    id: `results:${panel.dateKey}`,
    kind: "results",
    state: "completed",
    stateLabel: "Results in",
    section: "past",
    title: "Blood test results",
    subtitle: count === 1 ? "1 biomarker" : `${count} biomarkers`,
    at: dateFromKey(panel.dateKey),
    allDay: true,
    dateKey: panel.dateKey,
    href: `${MEMBER_ROUTES.records}/${panel.dateKey}`,
    hrefLabel: "Open record",
    hrefNeedsHealth: true,
  };
}

/* ------------------------------------------------------------------ */
/* Assembling the timeline                                             */
/* ------------------------------------------------------------------ */

const byAtAscending = (a: TimelineEvent, b: TimelineEvent) =>
  a.at < b.at ? -1 : a.at > b.at ? 1 : a.id.localeCompare(b.id);

export function groupPastByMonth(events: readonly TimelineEvent[]): TimelineMonth[] {
  const months = new Map<string, TimelineEvent[]>();
  for (const event of [...events].sort((a, b) => byAtAscending(b, a))) {
    const key = event.dateKey.slice(0, 7);
    const bucket = months.get(key);
    if (bucket) bucket.push(event);
    else months.set(key, [event]);
  }
  return [...months.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([key, monthEvents]) => ({ key, label: formatMonthKey(key), events: monthEvents }));
}

export function buildMemberTimeline(input: TimelineInput): MemberTimeline {
  const now = input.now;
  const timezone = resolveTimelineTimezone(input.timezone);

  const panelKeys = (input.panels ?? [])
    .map((panel) => panel.dateKey)
    .filter(isDateKey)
    .sort();
  const latestPanelKey = panelKeys.length ? panelKeys[panelKeys.length - 1] : null;

  const latestDexaScanAt = input.latestDexaScanAt ?? null;
  const latestDexaScanCreatedAt = input.latestDexaScanCreatedAt ?? null;
  const dexaScanCreatedAts = (input.dexaScanCreatedAts ?? []).filter(
    (value): value is string => Boolean(value)
  );
  const latestVo2TestCreatedAt = input.latestVo2TestCreatedAt ?? null;
  const vo2TestCreatedAts = (input.vo2TestCreatedAts ?? []).filter(
    (value): value is string => Boolean(value)
  );
  const dexaVisits: DexaVisitRef[] = (input.appointments ?? [])
    .filter((appointment) => isDexaAppointmentTitle(appointment.title))
    .map((appointment) => ({
      id: appointment.id,
      scheduledAt: appointment.scheduledAt,
      status: appointment.status,
    }));
  const vo2Visits: Vo2VisitRef[] = (input.appointments ?? [])
    .filter((appointment) => isVo2AppointmentTitle(appointment.title))
    .map((appointment) => ({
      id: appointment.id,
      scheduledAt: appointment.scheduledAt,
      status: appointment.status,
    }));

  const bookings = input.bookings ?? [];
  const appointments = (input.appointments ?? []).filter((appointment) => {
    const consultLike =
      appointment.type === "CONSULTATION" ||
      appointment.type === "FOLLOW_UP" ||
      /consult|doctor review/i.test(appointment.title ?? "");
    if (!consultLike) return true;
    return !bookings.some((booking) => sameUtcMinute(appointment.scheduledAt, booking.scheduledAt));
  });

  const drafts: Array<Draft | null> = [
    ...bookings.map((booking) => bookingDraft(booking, now)),
    ...appointments.map((appointment) =>
      appointmentDraft(
        appointment,
        now,
        timezone,
        latestPanelKey,
        latestDexaScanAt,
        latestDexaScanCreatedAt,
        dexaScanCreatedAts,
        dexaVisits,
        latestVo2TestCreatedAt,
        vo2TestCreatedAts,
        vo2Visits
      )
    ),
    ...(input.reminders ?? []).map((reminder) => reminderDraft(reminder, now, timezone)),
    ...(input.goals ?? []).map((goal) => goalDraft(goal, now, timezone)),
    ...(input.panels ?? []).map(panelDraft),
    ...(input.healthChecks ?? []).map((check) => healthCheckDraft(check, now, timezone)),
  ];

  const seen = new Set<string>();
  const events: TimelineEvent[] = [];
  for (const draft of drafts) {
    if (!draft || seen.has(draft.id)) continue;
    seen.add(draft.id);
    events.push(finish(draft, timezone));
  }

  const action = events.filter((event) => event.section === "action").sort(byAtAscending);
  const upcoming = events.filter((event) => event.section === "upcoming").sort(byAtAscending);
  const pastEvents = events.filter((event) => event.section === "past");

  return {
    timezone,
    timezonePlace: timezonePlaceName(timezone),
    action,
    upcoming,
    past: groupPastByMonth(pastEvents),
    counts: { action: action.length, upcoming: upcoming.length, past: pastEvents.length },
  };
}

/** Every event in a timeline, for looking one up by id. */
export function flattenTimeline(timeline: MemberTimeline): TimelineEvent[] {
  return [...timeline.action, ...timeline.upcoming, ...timeline.past.flatMap((month) => month.events)];
}

/* ------------------------------------------------------------------ */
/* Deep links                                                          */
/* ------------------------------------------------------------------ */

export const EVENT_PARAM = "event";

const EVENT_ID = new RegExp(`^(${TIMELINE_KINDS.join("|")}):[A-Za-z0-9_-]{1,64}$`);

/** An event id safe to look up, or null when the address carries anything else. */
export function parseEventParam(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const id = raw.trim();
  return EVENT_ID.test(id) ? id : null;
}

/* ------------------------------------------------------------------ */
/* Add to calendar                                                     */
/* ------------------------------------------------------------------ */

/** Only a booked appointment with a real time is worth putting in a calendar. */
export function canAddToCalendar(event: TimelineEvent): boolean {
  return (
    event.state === "booked" &&
    !event.allDay &&
    (event.kind === "consultation" || event.kind === "blood_test" || event.kind === "appointment")
  );
}

function icsEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function icsStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Lines longer than 75 bytes are folded, as calendar apps expect. */
function icsFold(line: string): string {
  if (line.length <= 73) return line;
  const chunks: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    chunks.push(rest.slice(0, 73));
    rest = rest.slice(73);
  }
  chunks.push(rest);
  return chunks.join("\r\n ");
}

/**
 * A calendar file for one booked appointment, or null when the event should
 * not be exported. Times are written in UTC so every calendar places them
 * correctly. Nothing about the member's health goes in the file.
 */
export function buildCalendarFile(event: TimelineEvent, now: Date = new Date()): string | null {
  if (!canAddToCalendar(event)) return null;
  const start = toDate(event.at);
  if (!start) return null;
  const end = new Date(start.getTime() + (event.durationMinutes ?? 30) * 60_000);
  const uid = `${event.id.replace(/[^A-Za-z0-9_-]/g, "-")}@sanative.com.au`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sanative//Member timeline//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${icsStamp(now)}`,
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:${icsEscape(`Sanative: ${event.title}`)}`,
    ...(event.subtitle ? [`DESCRIPTION:${icsEscape(event.subtitle)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(icsFold).join("\r\n")}\r\n`;
}

export function calendarFileName(event: TimelineEvent): string {
  return `sanative-${event.kind.replace(/_/g, "-")}-${event.dateKey}.ics`;
}
