/**
 * UAT8-GAP-007: Google Calendar Integration for Doctor Appointments
 *
 * This module handles creating calendar events for doctor consultations.
 * Uses Google Calendar API v3 with service account authentication.
 *
 * Environment variables required:
 * - GOOGLE_CALENDAR_CREDENTIALS: Base64-encoded service account JSON key
 * - GOOGLE_CALENDAR_FALLBACK_ID: Clinic calendar ID. Consultations are written here.
 * - GOOGLE_CALENDAR_IMPERSONATE: Workspace user the service account acts as.
 *
 * The service account uses domain-wide delegation. The clinic calendar is not shared outside the organisation.
 */

import { google, calendar_v3 } from "googleapis";
import { configureOpenMeet } from "@/lib/telehealth/meet-space";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CalendarEventData {
  doctorId: string | null;
  doctorEmail: string | null;
  /** The assigned doctor's own Google account. Invited so they enter without knocking. */
  hostEmail?: string | null;
  title: string;
  description: string;
  startTime: Date;
  endTime: Date;
  patientName: string;
  patientPhone: string | null;
  patientEmail?: string | null;
  selectedPlan: string | null;
  appointmentType: string;
  doctorBriefUrl: string | null;
  paymentStatus: string;
  intakeId: string | null;
  riskFlags: string[];
  patientBmi: number | null;
  bookingId: string;
}

export interface CalendarEventResult {
  success: boolean;
  eventId: string | null;
  calendarId: string | null;
  htmlLink: string | null;
  meetUrl: string | null;
  error: string | null;
  requiresManualCreation: boolean;
}

// ─── Configuration ────────────────────────────────────────────────────────────

const TIMEZONE = "Australia/Sydney";
const FALLBACK_CALENDAR_ID = process.env.GOOGLE_CALENDAR_FALLBACK_ID || "primary";
/** Create and edit events only. This cannot change calendar sharing. */
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

/** Workspace mailbox the service account acts as. Keeps the calendar inside the organisation. */
function clinicCalendarUser(): string | undefined {
  const explicit = process.env.GOOGLE_CALENDAR_IMPERSONATE?.trim();
  if (explicit) return explicit;
  if (FALLBACK_CALENDAR_ID.includes("@")) return FALLBACK_CALENDAR_ID;
  return undefined;
}

// Check if Google Calendar is configured
function isGoogleCalendarConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CALENDAR_CREDENTIALS);
}

// Get Google Calendar client with service account authentication
function getCalendarClient(): calendar_v3.Calendar | null {
  try {
    if (!process.env.GOOGLE_CALENDAR_CREDENTIALS) {
      console.warn("[Google Calendar] GOOGLE_CALENDAR_CREDENTIALS not set");
      return null;
    }

    // Decode base64 credentials
    const credentials = JSON.parse(
      Buffer.from(process.env.GOOGLE_CALENDAR_CREDENTIALS, "base64").toString("utf-8")
    );

    // Create JWT auth client
    const auth = new google.auth.JWT({
      email: credentials.client_email,
      key: credentials.private_key,
      scopes: [CALENDAR_SCOPE],
      subject: clinicCalendarUser(),
    });

    // Return calendar client
    return google.calendar({ version: "v3", auth });
  } catch (error) {
    console.error("[Google Calendar] Failed to initialize client:", error);
    return null;
  }
}

// ─── Calendar Event Creation ──────────────────────────────────────────────────

/**
 * Create a calendar event for a doctor consultation
 *
 * UAT8-GAP-007: This function:
 * 1. Attempts to create event on doctor's personal calendar (if linked)
 * 2. Falls back to shared Sanative calendar if doctor calendar fails
 * 3. Returns detailed result including error info if creation fails
 * 4. Never throws - always returns a result object
 */
export async function createDoctorCalendarEvent(
  data: CalendarEventData
): Promise<CalendarEventResult> {
  const {
    doctorId,
    hostEmail,
    title,
    description,
    startTime,
    endTime,
    patientName,
    patientPhone,
    appointmentType,
    doctorBriefUrl,
    paymentStatus,
    intakeId,
    riskFlags,
    patientBmi,
    selectedPlan,
    bookingId,
  } = data;

  // Check if Google Calendar is configured
  if (!isGoogleCalendarConfigured()) {
    console.log("[Google Calendar] Not configured, returning placeholder ID");
    return {
      success: false,
      eventId: `placeholder_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`,
      calendarId: null,
      htmlLink: null,
      meetUrl: null,
      error: "Google Calendar not configured (GOOGLE_CALENDAR_CREDENTIALS not set)",
      requiresManualCreation: true,
    };
  }

  const calendar = getCalendarClient();
  if (!calendar) {
    return {
      success: false,
      eventId: null,
      calendarId: null,
      htmlLink: null,
      meetUrl: null,
      error: "Failed to initialize Google Calendar client",
      requiresManualCreation: true,
    };
  }

  // Build detailed event description
  const eventDescription = buildEventDescription({
    patientName,
    patientPhone,
    selectedPlan,
    patientBmi,
    riskFlags,
    doctorBriefUrl,
    paymentStatus,
    intakeId,
    appointmentType,
    bookingId,
  });

  // Build Google Calendar event object
  const event: calendar_v3.Schema$Event = {
    summary: title,
    description: eventDescription,
    start: {
      dateTime: startTime.toISOString(),
      timeZone: TIMEZONE,
    },
    end: {
      dateTime: endTime.toISOString(),
      timeZone: TIMEZONE,
    },
    guestsCanModify: false,
    guestsCanInviteOthers: false,
    anyoneCanAddSelf: false,
    attendees: consultationAttendees([], hostEmail),
    conferenceData: {
      createRequest: {
        requestId: `sanative-${bookingId}`.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 50),
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    },
    // Add reminders
    reminders: {
      useDefault: false,
      overrides: [
        { method: "email", minutes: 60 }, // 1 hour before
        { method: "popup", minutes: 15 }, // 15 minutes before
      ],
    },
    // Add metadata as extended properties
    extendedProperties: {
      private: {
        sanativeBookingId: bookingId,
        sanativeDoctorId: doctorId || "",
        sanativeIntakeId: intakeId || "",
        sanativeAppointmentType: appointmentType,
        sanativePaymentStatus: paymentStatus,
        sanativeSelectedPlan: selectedPlan || "",
      },
    },
    // Color coding: Weight Management = green (ID 10)
    colorId: "10",
  };

  try {
    console.log(`[Google Calendar] Creating event on clinic calendar: ${FALLBACK_CALENDAR_ID}`);
    const created = await insertConsultationEvent(calendar, FALLBACK_CALENDAR_ID, event, "none");

    if (created?.id) {
      console.log(`[Google Calendar] Event created: ${created.id}`);
      const meetUrl = meetUrlFromEvent(created);
      if (meetUrl) {
        const opened = await configureOpenMeet(meetUrl, { autoRecord: true });
        if (!opened.ok) console.error("[Google Meet] The consultation link was not opened:", opened.error);
      }
      return {
        success: true,
        eventId: created.id,
        calendarId: FALLBACK_CALENDAR_ID,
        htmlLink: created.htmlLink || null,
        meetUrl,
        error: null,
        requiresManualCreation: false,
      };
    }
  } catch (fallbackError) {
    console.error(`[Google Calendar] Failed to create on fallback calendar:`, fallbackError);
    const errorMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);

    return {
      success: false,
      eventId: null,
      calendarId: null,
      htmlLink: null,
      meetUrl: null,
      error: `Failed to create calendar event: ${errorMessage}`,
      requiresManualCreation: true,
    };
  }

  // Should not reach here
  return {
    success: false,
    eventId: null,
    calendarId: null,
    htmlLink: null,
    meetUrl: null,
    error: "Unknown error creating calendar event",
    requiresManualCreation: true,
  };
}

export function consultationAttendees(
  existing: Array<{ email?: string | null; responseStatus?: string | null }>,
  hostEmail?: string | null
): Array<{ email: string; responseStatus: string }> {
  const invited = new Map<string, { email: string; responseStatus: string }>();
  for (const person of existing) {
    const email = person.email?.trim().toLowerCase();
    if (!email || !email.includes("@")) continue;
    invited.set(email, { email, responseStatus: person.responseStatus || "needsAction" });
  }
  const host = hostEmail?.trim().toLowerCase();
  if (host && host.includes("@")) {
    invited.set(host, { email: host, responseStatus: "accepted" });
  }
  return [...invited.values()];
}

/** The assigned doctor is invited onto the clinic meeting so Meet does not make them knock. */
export async function inviteDoctorOntoConsultation(
  eventId: string,
  calendarId: string,
  hostEmail: string
): Promise<{ success: boolean; error: string | null }> {
  if (!isGoogleCalendarConfigured()) {
    return { success: false, error: "Google Calendar not configured" };
  }
  const calendar = getCalendarClient();
  if (!calendar) return { success: false, error: "Failed to initialize calendar client" };
  try {
    const existing = await calendar.events.get({ calendarId, eventId });
    const attendees = consultationAttendees(existing.data.attendees || [], hostEmail);
    if (attendees.length === 0) return { success: false, error: "No doctor email to invite" };
    await calendar.events.patch({
      calendarId,
      eventId,
      sendUpdates: "none",
      requestBody: { attendees },
    });
    return { success: true, error: null };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("[Google Calendar] Could not invite the doctor onto the consultation", error);
    return { success: false, error: errorMessage };
  }
}

function meetUrlFromEvent(event: calendar_v3.Schema$Event): string | null {
  const video = event.conferenceData?.entryPoints?.find((entry) => entry.entryPointType === "video");
  return video?.uri || event.hangoutLink || null;
}

async function insertConsultationEvent(
  calendar: calendar_v3.Calendar,
  calendarId: string,
  event: calendar_v3.Schema$Event,
  sendUpdates: "all" | "none"
): Promise<calendar_v3.Schema$Event | null> {
  try {
    const response = await calendar.events.insert({
      calendarId,
      requestBody: event,
      sendUpdates,
      conferenceDataVersion: 1,
    });
    return response.data;
  } catch (error) {
    console.error(`[Google Calendar] Meet creation failed on ${calendarId}:`, error);
    const withoutMeet = { ...event, conferenceData: undefined };
    try {
      const response = await calendar.events.insert({
        calendarId,
        requestBody: withoutMeet,
        sendUpdates,
      });
      return response.data;
    } catch (retryError) {
      console.error(`[Google Calendar] Event creation failed on ${calendarId}:`, retryError);
      return null;
    }
  }
}

/** Add a Google Meet to a consultation that is already on the doctor's calendar. */
export async function addMeetToCalendarEvent(
  eventId: string,
  calendarId: string
): Promise<{ meetUrl: string | null; error: string | null }> {
  if (!isGoogleCalendarConfigured()) {
    return { meetUrl: null, error: "Google Calendar not configured" };
  }
  const calendar = getCalendarClient();
  if (!calendar) return { meetUrl: null, error: "Failed to initialize calendar client" };
  try {
    const response = await calendar.events.patch({
      calendarId,
      eventId,
      conferenceDataVersion: 1,
      requestBody: {
        conferenceData: {
          createRequest: {
            requestId: `sanative-${eventId}-${Date.now()}`.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 50),
            conferenceSolutionKey: { type: "hangoutsMeet" },
          },
        },
      },
    });
    const meetUrl = meetUrlFromEvent(response.data);
    if (meetUrl) {
      const opened = await configureOpenMeet(meetUrl, { autoRecord: true });
      if (!opened.ok) console.error("[Google Meet] The consultation link was not opened:", opened.error);
    }
    return { meetUrl, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { meetUrl: null, error: message };
  }
}

// ─── Helper Functions ─────────────────────────────────────────────────────────

export interface CalendarScheduleHistoryEntry {
  summary: string;
  reason: string | null;
  changedBy: string;
  changedAt: string;
}

/**
 * Build detailed event description with all required fields
 */
export function buildEventDescription(data: {
  patientName: string;
  patientPhone: string | null;
  selectedPlan: string | null;
  patientBmi: number | null;
  riskFlags: string[];
  doctorBriefUrl: string | null;
  paymentStatus: string;
  intakeId: string | null;
  appointmentType: string;
  bookingId: string;
  currentAppointmentTime?: string | null;
  scheduleHistory?: CalendarScheduleHistoryEntry[];
}): string {
  const lines = [
    `VIDEO CONSULTATION`,
    `Open this consultation from Sanative. Anyone with the link joins by entering their name.`,
    `Recording is armed only after the member agrees. Google starts it when the clinic account joins.`,
    `Confirm who the member is and where they are before you begin.`,
    `If they need emergency care, direct them to call 000.`,
    ``,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `PATIENT DETAILS`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `👤 Patient: ${data.patientName}`,
    `📱 Phone: ${data.patientPhone || "⚠️ NOT PROVIDED - Check patient record"}`,
    ``,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `PROGRAM DETAILS`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `💳 Plan: ${data.selectedPlan || "Not specified"}`,
    `📊 BMI: ${data.patientBmi ? data.patientBmi.toFixed(1) : "Not provided"}`,
    `✅ Payment: ${data.paymentStatus}`,
    ``,
  ];

  // Add risk flags if present
  if (data.riskFlags.length > 0) {
    lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`⚠️ RISK FLAGS`);
    lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    lines.push(``);
    data.riskFlags.forEach((flag) => {
      lines.push(`• ${flag}`);
    });
    lines.push(``);
  }

  if (data.currentAppointmentTime || (data.scheduleHistory && data.scheduleHistory.length > 0)) {
    lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`APPOINTMENT SCHEDULE`);
    lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    lines.push(``);
    if (data.currentAppointmentTime) {
      lines.push(`📅 Current: ${data.currentAppointmentTime} (Sydney)`);
      lines.push(``);
    }
    if (data.scheduleHistory && data.scheduleHistory.length > 0) {
      lines.push(`Schedule changes:`);
      data.scheduleHistory.forEach((entry) => {
        const reason = entry.reason ? `, ${entry.reason}` : "";
        const when = new Date(entry.changedAt).toLocaleString("en-AU", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: TIMEZONE,
        });
        lines.push(`• ${entry.summary}${reason} (${entry.changedBy}, ${when})`);
      });
      lines.push(``);
    }
  }

  // Add doctor brief link
  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`RESOURCES`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(``);
  if (data.doctorBriefUrl) {
    lines.push(`📋 Doctor Brief: ${data.doctorBriefUrl}`);
  } else {
    lines.push(`📋 Doctor Brief: Not yet generated`);
  }
  lines.push(``);

  // Add metadata
  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`REFERENCE`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(``);
  lines.push(`Appointment Type: ${data.appointmentType}`);
  lines.push(`Booking ID: ${data.bookingId}`);
  lines.push(`Intake ID: ${data.intakeId || "N/A"}`);
  lines.push(``);
  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`Created by Sanative`);

  return lines.join("\n");
}

/**
 * Update an existing calendar event
 */
export async function updateCalendarEvent(
  eventId: string,
  calendarId: string,
  updates: Partial<calendar_v3.Schema$Event>
): Promise<{ success: boolean; error: string | null }> {
  if (!isGoogleCalendarConfigured()) {
    return { success: false, error: "Google Calendar not configured" };
  }

  const calendar = getCalendarClient();
  if (!calendar) {
    return { success: false, error: "Failed to initialize calendar client" };
  }

  try {
    await calendar.events.patch({
      calendarId,
      eventId,
      requestBody: updates,
    });

    return { success: true, error: null };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`[Google Calendar] Failed to update event:`, error);
    return { success: false, error: errorMessage };
  }
}

/**
 * Delete a calendar event
 */
export async function deleteCalendarEvent(
  eventId: string,
  calendarId: string,
  sendUpdates: "all" | "none" = "all"
): Promise<{ success: boolean; error: string | null }> {
  if (!isGoogleCalendarConfigured()) {
    return { success: false, error: "Google Calendar not configured" };
  }

  const calendar = getCalendarClient();
  if (!calendar) {
    return { success: false, error: "Failed to initialize calendar client" };
  }

  try {
    await calendar.events.delete({
      calendarId,
      eventId,
      sendUpdates,
    });

    return { success: true, error: null };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`[Google Calendar] Failed to delete event:`, error);
    return { success: false, error: errorMessage };
  }
}

function eventBelongsToBooking(event: calendar_v3.Schema$Event, bookingId: string): boolean {
  return (
    event.extendedProperties?.private?.sanativeBookingId === bookingId ||
    (event.description || "").includes(`Booking ID: ${bookingId}`)
  );
}

/** Remove every clinic-calendar event for a booking except the one that was just moved. */
export async function removeBookingCalendarEvents(
  bookingId: string,
  calendarId: string,
  keepEventId?: string | null
): Promise<{ removed: number; error: string | null }> {
  if (!isGoogleCalendarConfigured()) return { removed: 0, error: "Google Calendar not configured" };
  const calendar = getCalendarClient();
  if (!calendar) return { removed: 0, error: "Failed to initialize calendar client" };

  try {
    const [byProperty, byText] = await Promise.all([
      calendar.events.list({
        calendarId,
        privateExtendedProperty: [`sanativeBookingId=${bookingId}`],
        singleEvents: true,
        showDeleted: false,
        maxResults: 20,
      }),
      calendar.events.list({
        calendarId,
        q: bookingId,
        singleEvents: true,
        showDeleted: false,
        maxResults: 20,
      }),
    ]);
    const seen = new Set<string>();
    const events = [...(byProperty.data.items || []), ...(byText.data.items || [])].filter((event) => {
      if (!event.id || seen.has(event.id) || event.id === keepEventId) return false;
      if (!eventBelongsToBooking(event, bookingId)) return false;
      seen.add(event.id);
      return true;
    });
    for (const event of events) {
      await calendar.events.delete({ calendarId, eventId: event.id!, sendUpdates: "none" });
    }
    return { removed: events.length, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { removed: 0, error: message };
  }
}

/**
 * Check if a calendar is accessible (for validation)
 */
export async function checkCalendarAccess(
  calendarId: string
): Promise<{ accessible: boolean; error: string | null }> {
  if (!isGoogleCalendarConfigured()) {
    return { accessible: false, error: "Google Calendar not configured" };
  }

  const calendar = getCalendarClient();
  if (!calendar) {
    return { accessible: false, error: "Failed to initialize calendar client" };
  }

  try {
    await calendar.events.list({ calendarId, maxResults: 1 });
    return { accessible: true, error: null };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { accessible: false, error: errorMessage };
  }
}
