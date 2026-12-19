import { DEXA_FULFILMENT_MARKER, isDexaAppointmentTitle } from "@/lib/dexa/fulfilment-shared";
import { VO2_FULFILMENT_MARKER, isVo2AppointmentTitle } from "@/lib/vo2/fulfilment-shared";
import { gymLocationLabel, type GymLocationOption } from "@/lib/dexa/gym-locations";
import {
  DEXA_DEFAULT_CLINIC_LOCATION,
  parseDexaClinicLocation,
} from "@/lib/dexa/roster";

export const ADMIN_BOOKING_KINDS = [
  "DOCTOR_CONSULT",
  "DEXA_SCAN",
  "BLOOD_DRAW",
  "PHYSICAL_TEST",
] as const;

export type AdminBookingKind = (typeof ADMIN_BOOKING_KINDS)[number];

export const ADMIN_BOOKING_TYPE_LABEL: Record<AdminBookingKind, string> = {
  DOCTOR_CONSULT: "Doctor Consult",
  DEXA_SCAN: "DEXA scan",
  BLOOD_DRAW: "Blood Draw",
  PHYSICAL_TEST: "Physical test - care partner",
};

export const ADMIN_BOOKING_ONLINE_LOCATION = "Online";

export type AdminBookingClassifyInput = {
  source: "appointment" | "consultation";
  type?: string | null;
  title?: string | null;
  notes?: string | null;
  description?: string | null;
};

function bookingText(input: AdminBookingClassifyInput): string {
  return [input.title, input.notes, input.description, input.type].filter(Boolean).join("\n");
}

export function classifyAdminBookingKind(input: AdminBookingClassifyInput): AdminBookingKind {
  if (input.source === "consultation") return "DOCTOR_CONSULT";

  const text = bookingText(input);
  if (
    isDexaAppointmentTitle(input.title) ||
    (input.notes ?? "").includes(DEXA_FULFILMENT_MARKER) ||
    (input.description ?? "").includes(DEXA_FULFILMENT_MARKER)
  ) {
    return "DEXA_SCAN";
  }
  if (input.type === "BLOOD_TEST" || /blood\s*(draw|test)/i.test(text)) {
    return "BLOOD_DRAW";
  }
  if (
    isVo2AppointmentTitle(input.title) ||
    (input.notes ?? "").includes(VO2_FULFILMENT_MARKER) ||
    (input.description ?? "").includes(VO2_FULFILMENT_MARKER) ||
    /physical\s*test|vo2|vald|physical assessment/i.test(text)
  ) {
    return "PHYSICAL_TEST";
  }
  return "DOCTOR_CONSULT";
}

export function adminBookingTypeLabel(kind: AdminBookingKind): string {
  return ADMIN_BOOKING_TYPE_LABEL[kind];
}

function matchClinicLabel(
  value: string | null | undefined,
  locations: readonly GymLocationOption[]
): string | null {
  if (!value?.trim()) return null;
  const raw = value.trim();
  const byId = gymLocationLabel(raw, locations);
  if (byId) return byId;
  const byLabel = locations.find((location) => location.label.toLowerCase() === raw.toLowerCase());
  if (byLabel) return byLabel.label;
  const parsed = parseDexaClinicLocation(raw);
  if (parsed) return gymLocationLabel(parsed, locations) ?? locations.find((l) => l.id === parsed)?.label ?? null;
  return null;
}

export function formatAdminBookingLocation(input: {
  kind: AdminBookingKind;
  location?: string | null;
  memberGymLocation?: string | null;
  rosterClinicLocation?: string | null;
  locations: readonly GymLocationOption[];
}): { location: string; online: boolean } {
  if (input.kind === "DOCTOR_CONSULT") {
    return { location: ADMIN_BOOKING_ONLINE_LOCATION, online: true };
  }

  const storedIsLegacyPartner = /partner dexa/i.test(input.location ?? "");
  const storedLabel = storedIsLegacyPartner
    ? null
    : matchClinicLabel(input.location, input.locations);
  const resolved =
    storedLabel ||
    matchClinicLabel(input.rosterClinicLocation, input.locations) ||
    matchClinicLabel(input.location, input.locations) ||
    matchClinicLabel(input.memberGymLocation, input.locations) ||
    gymLocationLabel(DEXA_DEFAULT_CLINIC_LOCATION, input.locations) ||
    input.locations[0]?.label ||
    "Syd - Bondi Junction";

  return { location: resolved, online: false };
}

export function personDisplayName(
  firstName?: string | null,
  lastName?: string | null,
  fallback = ""
): string {
  const name = [firstName, lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  return name || fallback;
}

export function formatAssignedStaffName(input: {
  firstName?: string | null;
  lastName?: string | null;
  role?: string | null;
  storedName?: string | null;
}): string | null {
  if (input.storedName?.trim()) return input.storedName.trim();
  const name = personDisplayName(input.firstName, input.lastName);
  if (!name) return null;
  if (input.role === "DOCTOR" && !/^dr\.?\s/i.test(name)) return `Dr. ${name}`;
  return name;
}
