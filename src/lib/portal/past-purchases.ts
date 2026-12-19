import { DEXA_APPOINTMENT_TITLE, isDexaAppointmentTitle } from "@/lib/dexa/fulfilment-shared";
import { VO2_APPOINTMENT_TITLE, isVo2AppointmentTitle } from "@/lib/vo2/fulfilment-shared";
import { EVENT_PARAM } from "@/lib/portal/timeline";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";

export type PastPurchaseRow = {
  id: string;
  serviceName: string;
  date: string;
  status: "Completed";
  timelineHref: string;
};

export function timelineEventHref(eventId: string): string {
  return `${MEMBER_ROUTES.timelinePast}?${EVENT_PARAM}=${encodeURIComponent(eventId)}`;
}

function pastPurchaseRow(
  row: {
    id: string;
    title: string | null;
    scheduledAt: Date | string;
  },
  fallbackTitle: string
): PastPurchaseRow {
  return {
    id: row.id,
    serviceName: row.title?.trim() || fallbackTitle,
    date: new Date(row.scheduledAt).toISOString(),
    status: "Completed",
    timelineHref: timelineEventHref(`appointment:${row.id}`),
  };
}

/** Completed DEXA visits become past-purchase rows, newest first. */
export function pastPurchasesFromDexaAppointments(
  appointments: ReadonlyArray<{
    id: string;
    title: string | null;
    scheduledAt: Date | string;
    status: string;
  }>
): PastPurchaseRow[] {
  return appointments
    .filter((row) => row.status === "COMPLETED" && isDexaAppointmentTitle(row.title))
    .map((row) => pastPurchaseRow(row, DEXA_APPOINTMENT_TITLE))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Completed DEXA and VO2 visits become past-purchase rows, newest first. */
export function pastPurchasesFromClinicAppointments(
  appointments: ReadonlyArray<{
    id: string;
    title: string | null;
    scheduledAt: Date | string;
    status: string;
  }>
): PastPurchaseRow[] {
  return appointments
    .filter(
      (row) =>
        row.status === "COMPLETED" &&
        (isDexaAppointmentTitle(row.title) || isVo2AppointmentTitle(row.title))
    )
    .map((row) =>
      pastPurchaseRow(row, isVo2AppointmentTitle(row.title) ? VO2_APPOINTMENT_TITLE : DEXA_APPOINTMENT_TITLE)
    )
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
