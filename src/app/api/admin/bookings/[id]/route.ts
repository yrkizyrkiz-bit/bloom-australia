import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  rescheduleConsultationBooking,
  rescheduleAppointmentBooking,
  cancelConsultationBooking,
  updateConsultationBookingStatus,
  assignDoctorToConsultationBooking,
  getBookingChangeHistory,
  findBookingById,
} from "@/lib/booking-manage";
import { classifyAdminBookingKind } from "@/lib/admin/booking-calendar";
import { isDexaAttendanceStatus, markDexaAttendance } from "@/lib/dexa/attendance";
import { confirmDexaBooking } from "@/lib/dexa/fulfilment";
import { isVo2AttendanceStatus, markVo2Attendance } from "@/lib/vo2/attendance";
import { confirmVo2Booking } from "@/lib/vo2/fulfilment";

const BOOKING_STAFF_ROLES = ["ADMIN", "CARE_PARTNER", "DEXA_CLINICIAN"] as const;
const APPOINTMENT_STATUSES = new Set(["SCHEDULED", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"]);

async function requireStaff() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });

  if (!user || !BOOKING_STAFF_ROLES.includes(user.role as (typeof BOOKING_STAFF_ROLES)[number])) {
    return { error: NextResponse.json({ error: "Access denied" }, { status: 403 }) };
  }

  return { user };
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaff();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const found = await findBookingById(id);
  if (!found) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  if (found.source === "appointment") {
    return NextResponse.json({ source: "appointment", history: [] });
  }

  const history = await getBookingChangeHistory(id);
  return NextResponse.json({ source: "consultation", history });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaff();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const body = await req.json();
  const { action, scheduledAt, slotId, reason, status, notifyMember, doctorId, location } = body;

  const actor = { userId: auth.user.id, role: auth.user.role };
  const isDexaClinician = auth.user.role === "DEXA_CLINICIAN";

  try {
    const found = await findBookingById(id);
    if (!found) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    if (found.source === "appointment") {
      const appointment = await prisma.appointment.findUnique({
        where: { id },
        select: {
          id: true,
          userId: true,
          doctorId: true,
          type: true,
          title: true,
          notes: true,
          description: true,
          location: true,
          scheduledAt: true,
        },
      });
      if (!appointment) {
        return NextResponse.json({ error: "Booking not found" }, { status: 404 });
      }

      const bookingKind = classifyAdminBookingKind({
        source: "appointment",
        type: appointment.type,
        title: appointment.title,
        notes: appointment.notes,
        description: appointment.description,
      });
      const isDexa = bookingKind === "DEXA_SCAN";
      const isVo2 = bookingKind === "PHYSICAL_TEST";

      if (isDexaClinician) {
        if (!isDexa || appointment.doctorId !== auth.user.id) {
          return NextResponse.json({ error: "Access denied" }, { status: 403 });
        }
        if (action !== "update_status") {
          return NextResponse.json(
            { error: "Clinicians can update booking status only" },
            { status: 403 }
          );
        }
      }

      if (action === "update_status" && status) {
        if (!APPOINTMENT_STATUSES.has(status)) {
          return NextResponse.json({ error: "Invalid appointment status" }, { status: 400 });
        }
        if (isDexa && isDexaAttendanceStatus(status)) {
          const updated = await markDexaAttendance({
            appointmentId: id,
            status,
            actorUserId: auth.user.id,
          });
          return NextResponse.json({ success: true, booking: updated, source: "appointment" });
        }
        if (isVo2 && isVo2AttendanceStatus(status)) {
          const updated = await markVo2Attendance({
            appointmentId: id,
            status,
            actorUserId: auth.user.id,
          });
          return NextResponse.json({ success: true, booking: updated, source: "appointment" });
        }
        const updated = await prisma.appointment.update({
          where: { id },
          data: { status },
        });
        return NextResponse.json({ success: true, booking: updated, source: "appointment" });
      }

      if (action === "reschedule") {
        if (!reason?.trim()) {
          return NextResponse.json({ error: "Reason is required for reschedule" }, { status: 400 });
        }
        if (!scheduledAt && !slotId) {
          return NextResponse.json({ error: "Valid scheduledAt or slotId is required" }, { status: 400 });
        }
        if (isDexa) {
          const booking = await confirmDexaBooking({
            userId: appointment.userId,
            appointmentId: id,
            scheduledAt: scheduledAt || "",
            location: typeof location === "string" ? location : appointment.location,
            notifyMember: notifyMember !== false,
          });
          await prisma.activityLog.create({
            data: {
              userId: actor.userId,
              action: "BOOKING_RESCHEDULED",
              entity: "appointment",
              entityId: id,
              details: {
                reason: reason.trim(),
                previousAt: appointment.scheduledAt.toISOString(),
                newAt: booking.scheduledAt.toISOString(),
                changedByRole: actor.role,
                kind: "DEXA_SCAN",
              },
            },
          });
          return NextResponse.json({ success: true, booking, source: "appointment" });
        }
        if (isVo2) {
          const booking = await confirmVo2Booking({
            userId: appointment.userId,
            appointmentId: id,
            scheduledAt: scheduledAt || "",
            location: typeof location === "string" ? location : appointment.location,
            notifyMember: notifyMember !== false,
          });
          await prisma.activityLog.create({
            data: {
              userId: actor.userId,
              action: "BOOKING_RESCHEDULED",
              entity: "appointment",
              entityId: id,
              details: {
                reason: reason.trim(),
                previousAt: appointment.scheduledAt.toISOString(),
                newAt: booking.scheduledAt.toISOString(),
                changedByRole: actor.role,
                kind: "PHYSICAL_TEST",
              },
            },
          });
          return NextResponse.json({ success: true, booking, source: "appointment" });
        }
        const booking = await rescheduleAppointmentBooking(id, actor, {
          scheduledAt,
          slotId,
          reason: reason.trim(),
          notifyMember: notifyMember !== false,
        });
        return NextResponse.json({ success: true, booking, source: "appointment" });
      }

      if (action === "cancel") {
        if (isDexa) {
          const updated = await markDexaAttendance({
            appointmentId: id,
            status: "CANCELLED",
            actorUserId: auth.user.id,
          });
          return NextResponse.json({ success: true, booking: updated, source: "appointment" });
        }
        if (isVo2) {
          const updated = await markVo2Attendance({
            appointmentId: id,
            status: "CANCELLED",
            actorUserId: auth.user.id,
          });
          return NextResponse.json({ success: true, booking: updated, source: "appointment" });
        }
        const updated = await prisma.appointment.update({
          where: { id },
          data: { status: "CANCELLED" },
        });
        return NextResponse.json({ success: true, booking: updated, source: "appointment" });
      }

      return NextResponse.json({ error: "Invalid action for appointment" }, { status: 400 });
    }

    if (isDexaClinician) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    if (action === "reschedule") {
      if (!reason?.trim()) {
        return NextResponse.json({ error: "Reason is required for reschedule" }, { status: 400 });
      }
      const booking = await rescheduleConsultationBooking(id, actor, {
        scheduledAt,
        slotId,
        reason: reason.trim(),
        notifyMember: notifyMember !== false,
      });
      return NextResponse.json({ success: true, booking, source: "consultation" });
    }

    if (action === "cancel") {
      if (!reason?.trim()) {
        return NextResponse.json({ error: "Reason is required for cancellation" }, { status: 400 });
      }
      const booking = await cancelConsultationBooking(id, actor, {
        reason: reason.trim(),
        notifyMember: notifyMember !== false,
      });
      return NextResponse.json({ success: true, booking, source: "consultation" });
    }

    if (action === "update_status") {
      if (!status) {
        return NextResponse.json({ error: "Status is required" }, { status: 400 });
      }
      const booking = await updateConsultationBookingStatus(id, actor, {
        status,
        reason: reason?.trim(),
      });
      return NextResponse.json({ success: true, booking, source: "consultation" });
    }

    if (action === "assign_doctor") {
      if (!doctorId) {
        return NextResponse.json({ error: "doctorId is required" }, { status: 400 });
      }
      const booking = await assignDoctorToConsultationBooking(id, doctorId, actor);
      return NextResponse.json({ success: true, booking, source: "consultation" });
    }

    return NextResponse.json(
      { error: "Invalid action. Use reschedule, cancel, update_status, or assign_doctor" },
      { status: 400 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update booking";
    console.error("[Admin Bookings PATCH]", error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
