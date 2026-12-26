import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { createStaffConsultationBooking } from "@/lib/booking-manage";
import {
  adminBookingTypeLabel,
  classifyAdminBookingKind,
  formatAdminBookingLocation,
  formatAssignedStaffName,
  personDisplayName,
  type AdminBookingKind,
} from "@/lib/admin/booking-calendar";
import {
  isAppointmentIncomplete,
  isBookingIncomplete,
} from "@/lib/appointments/visit-window";
import { listGymLocations } from "@/lib/dexa/gym-locations";
import { CARE_PARTNER_ROSTER_STAFF_TYPE, DEXA_ROSTER_STAFF_TYPE } from "@/lib/dexa/roster";

type CalendarBooking = {
  id: string;
  userId: string;
  patientName: string;
  patientEmail: string;
  type: AdminBookingKind;
  typeLabel: string;
  title: string;
  scheduledAt: string;
  duration: number;
  location: string;
  online: boolean;
  status: string;
  notes?: string | null;
  program?: string | null;
  doctorName?: string | null;
  doctorId?: string | null;
  assignedName?: string | null;
  bookedBy?: string | null;
  bookedAt?: string | null;
  source: "appointment" | "consultation";
  incomplete?: boolean;
};

type StaffRecord = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  role: string | null;
};

function duplicateBookingKey(booking: CalendarBooking): string {
  const scheduledAt = new Date(booking.scheduledAt);
  scheduledAt.setSeconds(0, 0);
  return `${booking.userId}:${scheduledAt.toISOString()}`;
}

async function loadStaffById(ids: string[]): Promise<Map<string, StaffRecord>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const rows = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, firstName: true, lastName: true, role: true },
  });
  return new Map(rows.map((row) => [row.id, row]));
}

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (
      !session?.user?.id ||
      !["admin", "ADMIN", "CARE_PARTNER", "DOCTOR", "DEXA_CLINICIAN"].includes(session.user.role)
    ) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const start = searchParams.get("start");
    const end = searchParams.get("end");
    const status = searchParams.get("status");
    const userId = searchParams.get("userId");
    const isDoctor = session.user.role === "DOCTOR";
    const isDexaClinician = session.user.role === "DEXA_CLINICIAN";
    const locations = await listGymLocations();

    const where: Record<string, unknown> = {};

    // Date range filter
    if (start && end) {
      where.scheduledAt = {
        gte: new Date(start),
        lte: new Date(end),
      };
    }

    // Status filter
    if (status && status !== "all") {
      where.status = status;
    }

    // User filter
    if (userId) {
      where.userId = userId;
    }

    if (isDoctor || isDexaClinician) {
      where.doctorId = session.user.id;
    }

    // Fetch appointments (legacy consultations table)
    let appointmentBookings: CalendarBooking[] = [];

    try {
      const appointments = await prisma.appointment.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              gymLocation: true,
            },
          },
        },
        orderBy: {
          scheduledAt: "asc",
        },
        take: 100,
      });

      const staffIds = appointments.flatMap((apt) =>
        [apt.doctorId, apt.carePartnerId].filter((id): id is string => Boolean(id))
      );
      const staffById = await loadStaffById(staffIds);
      const dexaDoctorIds = appointments
        .filter((apt) =>
          classifyAdminBookingKind({
            source: "appointment",
            type: apt.type,
            title: apt.title,
            notes: apt.notes,
            description: apt.description,
          }) === "DEXA_SCAN"
        )
        .map((apt) => apt.doctorId)
        .filter((id): id is string => Boolean(id));

      const vo2StaffIds = appointments
        .filter((apt) =>
          classifyAdminBookingKind({
            source: "appointment",
            type: apt.type,
            title: apt.title,
            notes: apt.notes,
            description: apt.description,
          }) === "PHYSICAL_TEST"
        )
        .map((apt) => apt.carePartnerId || apt.doctorId)
        .filter((id): id is string => Boolean(id));

      const [dexaRoster, vo2Roster] = await Promise.all([
        dexaDoctorIds.length > 0
          ? prisma.doctorAvailability.findMany({
              where: {
                staffType: DEXA_ROSTER_STAFF_TYPE,
                doctorId: { in: [...new Set(dexaDoctorIds)] },
              },
              select: { doctorId: true, clinicLocation: true },
            })
          : Promise.resolve([]),
        vo2StaffIds.length > 0
          ? prisma.doctorAvailability.findMany({
              where: {
                staffType: CARE_PARTNER_ROSTER_STAFF_TYPE,
                doctorId: { in: [...new Set(vo2StaffIds)] },
              },
              select: { doctorId: true, clinicLocation: true },
            })
          : Promise.resolve([]),
      ]);
      const rosterLocationByDoctor = new Map<string, string>();
      for (const row of [...dexaRoster, ...vo2Roster]) {
        if (row.clinicLocation && !rosterLocationByDoctor.has(row.doctorId)) {
          rosterLocationByDoctor.set(row.doctorId, row.clinicLocation);
        }
      }

      appointmentBookings = appointments
        .filter((apt) => apt.user !== null)
        .map((apt) => {
          const kind = classifyAdminBookingKind({
            source: "appointment",
            type: apt.type,
            title: apt.title,
            notes: apt.notes,
            description: apt.description,
          });
          const assigned =
            kind === "PHYSICAL_TEST" || kind === "BLOOD_DRAW"
              ? staffById.get(apt.carePartnerId || "") || staffById.get(apt.doctorId || "")
              : staffById.get(apt.doctorId || "") || staffById.get(apt.carePartnerId || "");
          const assignedName = formatAssignedStaffName({
            firstName: assigned?.firstName,
            lastName: assigned?.lastName,
            role: assigned?.role,
          });
          const formattedLocation = formatAdminBookingLocation({
            kind,
            location: apt.location,
            memberGymLocation: apt.user.gymLocation,
            rosterClinicLocation:
              rosterLocationByDoctor.get(apt.carePartnerId || "") ||
              rosterLocationByDoctor.get(apt.doctorId || "") ||
              null,
            locations,
          });
          const patientName =
            personDisplayName(apt.user.firstName, apt.user.lastName, "Unknown");

          return {
            id: apt.id,
            userId: apt.userId,
            patientName,
            patientEmail: apt.user.email || "",
            type: kind,
            typeLabel: adminBookingTypeLabel(kind),
            title: apt.title || "Consultation",
            scheduledAt: apt.scheduledAt.toISOString(),
            duration: apt.duration || 30,
            location: formattedLocation.location,
            online: formattedLocation.online,
            status: apt.status || "SCHEDULED",
            notes: apt.notes,
            doctorName: assignedName,
            doctorId: apt.doctorId,
            assignedName,
            bookedBy: patientName,
            bookedAt: apt.createdAt.toISOString(),
            source: "appointment" as const,
            incomplete: isAppointmentIncomplete(apt.status, apt.scheduledAt, apt.duration),
          };
        });
    } catch (e) {
      console.log("Appointment lookup skipped:", e);
    }

    // Also fetch consultation bookings if they exist
    let consultationBookings: CalendarBooking[] = [];

    try {
      if (isDexaClinician) {
        consultationBookings = [];
      } else {
      const now = new Date();
      const bookings = await prisma.consultationBooking.findMany({
        where: {
          ...(start && end
            ? {
                scheduledAt: {
                  gte: new Date(start),
                  lte: new Date(end),
                },
              }
            : {}),
          ...(isDoctor ? { doctorId: session.user.id } : {}),
          OR: [
            { status: "BOOKING_CONFIRMED" },
            { status: "BOOKING_COMPLETED" },
            { status: "BOOKING_RESCHEDULED" },
            { status: "SLOT_HELD", holdExpiresAt: { gt: now } },
          ],
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              subscriptionTier: true,
            },
          },
        },
        orderBy: {
          scheduledAt: "asc",
        },
        take: 100,
      });

      const staffById = await loadStaffById(
        bookings.map((booking) => booking.doctorId).filter((id): id is string => Boolean(id))
      );
      const createdLogs =
        bookings.length > 0
          ? await prisma.bookingChangeLog.findMany({
              where: {
                bookingId: { in: bookings.map((booking) => booking.id) },
                action: "CREATED",
              },
              include: {
                changedBy: {
                  select: { firstName: true, lastName: true },
                },
              },
              orderBy: { createdAt: "asc" },
            })
          : [];
      const createdByBooking = new Map<string, (typeof createdLogs)[number]>();
      for (const log of createdLogs) {
        if (!createdByBooking.has(log.bookingId)) createdByBooking.set(log.bookingId, log);
      }

      // GAP-012: Filter out bookings without users and handle nullable user
      consultationBookings = bookings
        .filter((booking) => booking.user !== null)
        .map((booking) => {
          const kind = classifyAdminBookingKind({
            source: "consultation",
            type: booking.bookingType,
            title: booking.appointmentType,
          });
          const doctor = staffById.get(booking.doctorId || "");
          const assignedName = formatAssignedStaffName({
            firstName: doctor?.firstName,
            lastName: doctor?.lastName,
            role: doctor?.role,
            storedName: booking.doctorName,
          });
          const formattedLocation = formatAdminBookingLocation({
            kind,
            location: booking.appointmentType,
            locations,
          });
          const patientName = booking.user
            ? personDisplayName(booking.user.firstName, booking.user.lastName, "Unknown")
            : "Unknown";
          const created = createdByBooking.get(booking.id);
          const bookedBy = created?.changedBy
            ? personDisplayName(created.changedBy.firstName, created.changedBy.lastName, patientName)
            : patientName;

          return {
            id: booking.id,
            userId: booking.userId || "",
            patientName,
            patientEmail: booking.user?.email || "",
            type: kind,
            typeLabel: adminBookingTypeLabel(kind),
            title: `${booking.user?.subscriptionTier || "Weight Management"} Consultation`,
            scheduledAt: booking.scheduledAt.toISOString(),
            duration: booking.duration || 30,
            location: formattedLocation.location,
            online: formattedLocation.online,
            status: booking.status || "SCHEDULED",
            notes: booking.notes,
            program: booking.user?.subscriptionTier || null,
            doctorName: assignedName,
            doctorId: booking.doctorId || null,
            assignedName,
            bookedBy,
            bookedAt: booking.createdAt.toISOString(),
            source: "consultation" as const,
            incomplete: isBookingIncomplete(booking.status, booking.scheduledAt, booking.duration),
          };
        });
      }
    } catch (e) {
      // ConsultationBooking table may not exist
      console.log("ConsultationBooking lookup skipped:", e);
    }

    // Prefer ConsultationBooking over legacy Appointment when both represent
    // the same patient at the same minute. Triage creates a legacy appointment
    // for older workflows, but the real calendar item is ConsultationBooking.
    const consultationKeys = new Set(consultationBookings.map(duplicateBookingKey));
    const dedupedAppointmentBookings = appointmentBookings.filter(
      (booking) => !consultationKeys.has(duplicateBookingKey(booking))
    );

    // Combine and sort all bookings
    const allBookings = [...dedupedAppointmentBookings, ...consultationBookings].sort(
      (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
    );

    return NextResponse.json({
      bookings: allBookings,
      total: allBookings.length,
    });
  } catch (error) {
    console.error("Error fetching bookings:", error);
    return NextResponse.json(
      { error: "Failed to fetch bookings" },
      { status: 500 }
    );
  }
}

// Create a new booking
export async function POST(req: NextRequest) {
  try {
    const auth = await requireClinicalStaff();
    if (auth.error) return auth.error;
    if (auth.role === "DOCTOR") {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const data = await req.json();
    const {
      userId,
      type,
      scheduledAt,
      slotId,
      duration,
      location,
      notes,
      doctorId,
      notifyMember,
    } = data;

    if (!userId || !(scheduledAt || slotId)) {
      return NextResponse.json(
        { error: "Member and appointment time are required" },
        { status: 400 }
      );
    }

    const booking = await createStaffConsultationBooking(
      { userId: auth.userId, role: auth.role },
      {
        userId,
        scheduledAt,
        slotId,
        bookingType: type,
        appointmentType: location === "Video" ? "VIDEO_CONSULT" : "PHONE_CONSULT",
        duration,
        notes,
        doctorId: doctorId || undefined,
        notifyMember: notifyMember !== false,
      }
    );

    return NextResponse.json({
      booking: {
        id: booking.id,
        userId: booking.userId,
        type: "DOCTOR_CONSULT",
        typeLabel: "Doctor Consult",
        title: "Consultation",
        scheduledAt: booking.scheduledAt.toISOString(),
        duration: booking.duration,
        location: "Online",
        online: true,
        status: booking.status,
        notes: booking.notes,
        doctorId: booking.doctorId,
        doctorName: booking.doctorName,
        assignedName: booking.doctorName,
        bookedAt: booking.createdAt.toISOString(),
        source: "consultation",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create booking";
    console.error("Error creating booking:", error);
    return NextResponse.json(
      { error: message },
      { status: message === "Failed to create booking" ? 500 : 400 }
    );
  }
}

// Update booking status
export async function PATCH(req: NextRequest) {
  try {
    const data = await req.json();
    const { id, status, notes } = data;

    if (!id) {
      return NextResponse.json(
        { error: "Booking id is required" },
        { status: 400 }
      );
    }

    const updateData: Record<string, unknown> = {};
    if (status) updateData.status = status;
    if (notes !== undefined) updateData.notes = notes;

    const appointment = await prisma.appointment.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({
      booking: appointment,
    });
  } catch (error) {
    console.error("Error updating booking:", error);
    return NextResponse.json(
      { error: "Failed to update booking" },
      { status: 500 }
    );
  }
}
