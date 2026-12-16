import { prisma } from "@/lib/prisma";
import {
  addMeetToCalendarEvent,
  createDoctorCalendarEvent,
  inviteDoctorOntoConsultation,
} from "@/lib/google-calendar";
import { configureOpenMeet, personMeetName } from "@/lib/telehealth/meet-space";

export type MeetJoin = {
  meetUrl: string;
  displayName: string;
  opened: boolean;
  notice: string | null;
};

const FALLBACK_CALENDAR_ID = process.env.GOOGLE_CALENDAR_FALLBACK_ID || "primary";

function calendarIdFor(): string {
  return FALLBACK_CALENDAR_ID;
}

async function note(userId: string, authorId: string, bookingId: string, content: string) {
  await prisma.internalNote.create({
    data: {
      userId,
      authorId,
      title: "Telehealth consultation",
      content,
      category: "MEDICAL",
      isPinned: false,
    },
  });
  await prisma.activityLog.create({
    data: {
      userId,
      action: "TELEHEALTH_CONSULTATION",
      entity: "consultation_booking",
      entityId: bookingId,
      details: { content, authorId },
    },
  });
}

/** A booked consultation is a video consult. Create the Meet if it does not have one yet. */
export async function attachConsultationMeet(bookingId: string): Promise<string> {
  await prisma.consultationBooking.updateMany({
    where: { id: bookingId, status: "BOOKING_CONFIRMED" },
    data: { appointmentType: "VIDEO_CONSULT" },
  });
  return ensureMeet(bookingId);
}

/** Create the Meet if this booking does not have one yet. */
async function ensureMeet(bookingId: string): Promise<string> {
  const booking = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    include: { user: { select: { firstName: true, lastName: true, email: true, phone: true } } },
  });
  if (!booking || booking.status !== "BOOKING_CONFIRMED") {
    throw new Error("This consultation is not ready to start");
  }
  if (booking.meetUrl) return booking.meetUrl;

  if (booking.calendarEventId) {
    const calendarId = calendarIdFor();
    const added = await addMeetToCalendarEvent(booking.calendarEventId, calendarId);
    if (!added.meetUrl) throw new Error(added.error || "Google Meet could not be added to this consultation");
    await prisma.consultationBooking.update({
      where: { id: booking.id },
      data: { meetUrl: added.meetUrl },
    });
    return added.meetUrl;
  }

  const patientName = booking.user
    ? `${booking.user.firstName} ${booking.user.lastName}`.trim()
    : "Member";
  const end = new Date(booking.scheduledAt.getTime() + booking.duration * 60 * 1000);
  const doctorAccount = booking.doctorId
    ? await prisma.user.findUnique({
        where: { id: booking.doctorId },
        select: { email: true },
      })
    : null;
  const created = await createDoctorCalendarEvent({
    doctorId: booking.doctorId,
    doctorEmail: calendarIdFor(),
    hostEmail: doctorAccount?.email,
    title: `Sanative video consult, ${patientName}`,
    description: "",
    startTime: booking.scheduledAt,
    endTime: end,
    patientName,
    patientPhone: booking.patientPhone || booking.user?.phone || null,
    patientEmail: booking.user?.email || null,
    selectedPlan: booking.selectedPlan,
    appointmentType: booking.appointmentType,
    doctorBriefUrl: booking.doctorBriefUrl,
    paymentStatus: booking.paymentIntentId ? "PAID" : "PENDING",
    intakeId: booking.intakeId,
    riskFlags: booking.riskFlags,
    patientBmi: booking.patientBmi,
    bookingId: booking.id,
  });
  if (!created.meetUrl || !created.eventId) {
    throw new Error(created.error || "Google Meet could not be created");
  }
  await prisma.consultationBooking.update({
    where: { id: booking.id },
    data: { meetUrl: created.meetUrl, calendarEventId: created.eventId },
  });
  return created.meetUrl;
}

/** The doctor opens the consultation. The Meet link lets either person join by typing their name. */
export async function startDoctorMeet(
  bookingId: string,
  actor: { userId: string; role: string },
  options?: { record?: boolean }
): Promise<MeetJoin> {
  const booking = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    select: { id: true, userId: true, doctorId: true, doctorStartedAt: true, status: true },
  });
  if (!booking || booking.status !== "BOOKING_CONFIRMED") {
    throw new Error("This consultation is not ready to start");
  }
  if (actor.role === "DOCTOR" && booking.doctorId && booking.doctorId !== actor.userId) {
    throw new Error("This consultation is assigned to another doctor");
  }
  const meetUrl = await ensureMeet(bookingId);
  const started = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    select: { calendarEventId: true, doctorId: true },
  });
  const hostId = started?.doctorId || (actor.role === "DOCTOR" ? actor.userId : null);
  if (started?.calendarEventId && hostId) {
    const host = await prisma.user.findUnique({
      where: { id: hostId },
      select: { email: true },
    });
    if (host?.email) {
      await inviteDoctorOntoConsultation(
        started.calendarEventId,
        calendarIdFor(),
        host.email
      ).catch(() => undefined);
    }
  }
  if (!booking.doctorStartedAt) {
    await prisma.consultationBooking.update({
      where: { id: booking.id },
      data: { doctorStartedAt: new Date(), ...(booking.doctorId ? {} : { doctorId: actor.userId }) },
    });
    if (booking.userId) {
      await note(
        booking.userId,
        actor.userId,
        booking.id,
        "The doctor started the video consultation. The member can join from their account."
      );
    }
  }
  if (options?.record) {
    if (!booking.userId) throw new Error("This consultation has no member record for a recording agreement");
    await prisma.consultationBooking.update({
      where: { id: booking.id },
      data: { recordingConsentAt: new Date() },
    });
    await note(
      booking.userId,
      actor.userId,
      booking.id,
      "The member agreed to a recording of this video consultation. Google starts it when the clinic account joins."
    );
  }
  const actorUser = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { firstName: true, lastName: true },
  });
  const opened = await configureOpenMeet(meetUrl, { autoRecord: options?.record === true });
  if (!opened.ok) console.error("[Google Meet] The consultation link was not opened:", opened.error);
  return {
    meetUrl,
    displayName: personMeetName(actorUser ?? {}, actor.role === "DOCTOR" ? "doctor" : "member"),
    opened: opened.ok,
    notice: opened.error,
  };
}

/** The member opens the meeting from Meet your doctor. */
export async function openMemberMeet(bookingId: string, memberId: string): Promise<MeetJoin> {
  const booking = await prisma.consultationBooking.findFirst({
    where: { id: bookingId, userId: memberId, status: "BOOKING_CONFIRMED" },
    select: {
      id: true,
      meetUrl: true,
      memberJoinedAt: true,
      user: { select: { firstName: true, lastName: true } },
    },
  });
  if (!booking?.meetUrl) {
    throw new Error("Your consultation link is not ready yet");
  }
  if (!booking.memberJoinedAt) {
    await prisma.consultationBooking.update({
      where: { id: booking.id },
      data: { memberJoinedAt: new Date() },
    });
    await note(memberId, memberId, booking.id, "The member opened the video consultation.");
  }
  return {
    meetUrl: booking.meetUrl,
    displayName: personMeetName(booking.user ?? {}, "member"),
    opened: true,
    notice: null,
  };
}
