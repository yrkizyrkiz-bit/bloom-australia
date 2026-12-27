import { prisma } from "@/lib/prisma";
import { sendAndLogSMS } from "@/lib/sms";
import { dexaBookHref } from "@/lib/dexa/fulfilment-shared";
import { vo2BookHref } from "@/lib/vo2/fulfilment-shared";
import { DEXA_PREPARE } from "@/lib/dexa/prepare-copy";
import { VO2_PREPARE } from "@/lib/vo2/prepare-copy";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";

export const CLINIC_SMS_ZONE = "Australia/Sydney";

export type ClinicSmsService = "dexa" | "vo2";
export type ClinicSmsKind =
  | "booked"
  | "rescheduled"
  | "night_before"
  | "hour_ahead"
  | "in_review"
  | "ready"
  | "missed"
  | "cancelled";

export type ClinicStageSmsInput = {
  userId: string;
  service: ClinicSmsService;
  kind: ClinicSmsKind;
  scheduledAt?: Date | string | null;
  location?: string | null;
  appointmentId?: string | null;
};

function portalBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_BASE_URL || "https://sanative.com.au").replace(/\/$/, "");
}

function serviceName(service: ClinicSmsService): string {
  return service === "dexa" ? "DEXA scan" : "VO2 Max & Physical Assessment";
}

function bookPath(service: ClinicSmsService, appointmentId?: string | null): string {
  return service === "dexa" ? dexaBookHref(appointmentId) : vo2BookHref(appointmentId);
}

function reportPath(service: ClinicSmsService): string {
  return service === "dexa" ? MEMBER_ROUTES.dexaReport : MEMBER_ROUTES.vo2Report;
}

function prepLines(service: ClinicSmsService): string[] {
  const prepare = service === "dexa" ? DEXA_PREPARE : VO2_PREPARE;
  return [prepare.arrival, ...prepare.steps];
}

/** Clinic visit time in the same confirmation style members already recognise. */
export function formatClinicSmsWhen(scheduledAt: Date | string, timeZone = CLINIC_SMS_ZONE): string {
  const at = scheduledAt instanceof Date ? scheduledAt : new Date(scheduledAt);
  if (Number.isNaN(at.getTime())) return "";
  const weekday = new Intl.DateTimeFormat("en-AU", { timeZone, weekday: "long" }).format(at);
  const day = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(at);
  const time = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(at);
  const offset =
    new Intl.DateTimeFormat("en-AU", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  return `${weekday}, ${day} at ${time}${offset ? ` ${offset}` : ""}`;
}

export function buildClinicStageSms(input: Omit<ClinicStageSmsInput, "userId">): string {
  const name = serviceName(input.service);
  const when = input.scheduledAt ? formatClinicSmsWhen(input.scheduledAt) : "";
  const location = input.location?.trim() || "";
  const bookUrl = `${portalBaseUrl()}${bookPath(input.service, input.appointmentId)}`;
  const reportUrl = `${portalBaseUrl()}${reportPath(input.service)}`;

  if (input.kind === "booked" || input.kind === "rescheduled") {
    const lead =
      input.kind === "rescheduled"
        ? `Your ${name} has been rescheduled. Here are the details:`
        : `Your ${name} has been confirmed. Here are the details:`;
    return [
      lead,
      "",
      when,
      location ? `\n${location}` : "",
      "",
      "Please review your preparation instructions in the Sanative app today. Some steps start the day before, and are critical to getting accurate results and keeping your appointment on track.",
      "",
      `Open: ${bookUrl}`,
    ]
      .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
      .join("\n")
      .trim();
  }

  if (input.kind === "night_before" || input.kind === "hour_ahead") {
    const lead =
      input.kind === "night_before"
        ? `Your ${name} is tomorrow.`
        : `Your ${name} is in about an hour.`;
    return [
      lead,
      "",
      when,
      location ? `\n${location}` : "",
      "",
      "Prep:",
      ...prepLines(input.service).map((step) => `- ${step}`),
      "",
      `Open: ${bookUrl}`,
    ]
      .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
      .join("\n")
      .trim();
  }

  if (input.kind === "in_review") {
    const done = input.service === "dexa" ? "Your DEXA scan is complete." : "Your assessment is complete.";
    return [
      done,
      "Your report is now in review.",
      when ? `\n${when}` : "",
      "",
      "Results will appear in the Sanative app once your care team uploads the report.",
      "",
      `Open: ${bookUrl}`,
    ]
      .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
      .join("\n")
      .trim();
  }

  if (input.kind === "ready") {
    const ready =
      input.service === "dexa"
        ? "Your DEXA scan results are ready to view."
        : "Your VO2 Max results are ready to view.";
    return [ready, "", `Open your report: ${reportUrl}`].join("\n");
  }

  if (input.kind === "missed") {
    return [
      `Your ${name} was marked as a missed visit.`,
      "Message your care team in the Sanative app to rebook.",
      "",
      `Open: ${bookUrl}`,
    ].join("\n");
  }

  return [
    `Your ${name} was cancelled.`,
    "Message your care team in the Sanative app if you need a new time.",
    "",
    `Open: ${bookUrl}`,
  ].join("\n");
}

/** Service SMS for a clinic stage change. Missing phone or send failure must not block the visit. */
export async function sendClinicStageSms(input: ClinicStageSmsInput): Promise<{ sent: boolean }> {
  try {
    const member = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { phone: true },
    });
    const phone = member?.phone?.trim();
    if (!phone) return { sent: false };

    const message = buildClinicStageSms(input);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const existing = await prisma.sMSNotification.findFirst({
      where: { recipientId: input.userId, message, status: "SENT", createdAt: { gte: since } },
      select: { id: true },
    });
    if (existing) return { sent: false };

    const result = await sendAndLogSMS(input.userId, phone, message);
    return { sent: result.success };
  } catch (error) {
    console.error("[clinic-stage-sms]", error);
    return { sent: false };
  }
}
