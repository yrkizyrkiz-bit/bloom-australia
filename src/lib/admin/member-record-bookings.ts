import { prisma } from "@/lib/prisma";
import {
  adminBookingTypeLabel,
  classifyAdminBookingKind,
  formatAdminBookingLocation,
  formatAssignedStaffName,
  type AdminBookingKind,
} from "@/lib/admin/booking-calendar";
import { listGymLocations } from "@/lib/dexa/gym-locations";
import { CARE_PARTNER_ROSTER_STAFF_TYPE, DEXA_ROSTER_STAFF_TYPE } from "@/lib/dexa/roster";

export type MemberRecordStaff = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  role: string | null;
};

export type MemberRecordConsult = {
  id: string;
  status: string;
  scheduledAt: Date;
  doctorName: string | null;
  bookingType: string;
  duration: number;
  doctorId: string | null;
  appointmentType: string;
  createdAt?: Date;
};

export type MemberRecordAppointment = {
  id: string;
  type: string;
  title: string;
  description: string | null;
  scheduledAt: Date;
  duration: number;
  location: string | null;
  status: string;
  notes: string | null;
  doctorId: string | null;
  carePartnerId: string | null;
  createdAt?: Date;
};

export type MemberRecordBooking = {
  id: string;
  status: string;
  scheduledAt: string | null;
  doctorName: string | null;
  bookingType: string;
  duration: number;
  source: "appointment" | "consultation";
  type: AdminBookingKind;
  typeLabel: string;
  title: string;
  location: string;
  online: boolean;
  assignedName: string | null;
  bookedBy: string | null;
  bookedAt: string | null;
};

function minuteKey(scheduledAt: Date): string {
  const value = new Date(scheduledAt);
  value.setSeconds(0, 0);
  return value.toISOString();
}

export function buildMemberRecordBookings(input: {
  consultations: readonly MemberRecordConsult[];
  appointments: readonly MemberRecordAppointment[];
  staffById: ReadonlyMap<string, MemberRecordStaff>;
  rosterLocationByStaffId: ReadonlyMap<string, string>;
  memberGymLocation?: string | null;
  patientName?: string | null;
  locations: ReadonlyArray<{ id: string; label: string }>;
}): MemberRecordBooking[] {
  const patientName = input.patientName?.trim() || null;
  const consultations = input.consultations.map((booking) => {
    const kind = classifyAdminBookingKind({
      source: "consultation",
      type: booking.bookingType,
      title: booking.appointmentType,
    });
    const doctor = booking.doctorId ? input.staffById.get(booking.doctorId) : undefined;
    const assignedName = formatAssignedStaffName({
      firstName: doctor?.firstName,
      lastName: doctor?.lastName,
      role: doctor?.role,
      storedName: booking.doctorName,
    });
    const formattedLocation = formatAdminBookingLocation({
      kind,
      location: booking.appointmentType,
      locations: input.locations,
    });

    return {
      id: booking.id,
      status: booking.status,
      scheduledAt: booking.scheduledAt.toISOString(),
      doctorName: assignedName,
      bookingType: booking.bookingType,
      duration: booking.duration,
      source: "consultation" as const,
      type: kind,
      typeLabel: adminBookingTypeLabel(kind),
      title: booking.appointmentType || "Doctor Consult",
      location: formattedLocation.location,
      online: formattedLocation.online,
      assignedName,
      bookedBy: patientName,
      bookedAt: booking.createdAt?.toISOString() ?? null,
    };
  });

  const consultationMinutes = new Set(
    input.consultations.map((booking) => minuteKey(booking.scheduledAt))
  );

  const appointments = input.appointments
    .filter((appointment) => !consultationMinutes.has(minuteKey(appointment.scheduledAt)))
    .map((appointment) => {
      const kind = classifyAdminBookingKind({
        source: "appointment",
        type: appointment.type,
        title: appointment.title,
        notes: appointment.notes,
        description: appointment.description,
      });
      const assigned =
        kind === "PHYSICAL_TEST" || kind === "BLOOD_DRAW"
          ? input.staffById.get(appointment.carePartnerId || "") ||
            input.staffById.get(appointment.doctorId || "")
          : input.staffById.get(appointment.doctorId || "") ||
            input.staffById.get(appointment.carePartnerId || "");
      const assignedName = formatAssignedStaffName({
        firstName: assigned?.firstName,
        lastName: assigned?.lastName,
        role: assigned?.role,
      });
      const formattedLocation = formatAdminBookingLocation({
        kind,
        location: appointment.location,
        memberGymLocation: input.memberGymLocation,
        rosterClinicLocation:
          input.rosterLocationByStaffId.get(appointment.carePartnerId || "") ||
          input.rosterLocationByStaffId.get(appointment.doctorId || "") ||
          null,
        locations: input.locations,
      });

      return {
        id: appointment.id,
        status: appointment.status,
        scheduledAt: appointment.scheduledAt.toISOString(),
        doctorName: assignedName,
        bookingType: appointment.type,
        duration: appointment.duration,
        source: "appointment" as const,
        type: kind,
        typeLabel: adminBookingTypeLabel(kind),
        title: appointment.title,
        location: formattedLocation.location,
        online: formattedLocation.online,
        assignedName,
        bookedBy: patientName,
        bookedAt: appointment.createdAt?.toISOString() ?? null,
      };
    });

  return [...appointments, ...consultations].sort(
    (a, b) => new Date(b.scheduledAt || 0).getTime() - new Date(a.scheduledAt || 0).getTime()
  );
}

export async function loadMemberRecordBookings(input: {
  memberGymLocation?: string | null;
  patientName?: string | null;
  consultations: readonly MemberRecordConsult[];
  appointments: readonly MemberRecordAppointment[];
}): Promise<MemberRecordBooking[]> {
  const staffIds = [
    ...input.appointments.flatMap((appointment) =>
      [appointment.doctorId, appointment.carePartnerId].filter((id): id is string => Boolean(id))
    ),
    ...input.consultations
      .map((booking) => booking.doctorId)
      .filter((id): id is string => Boolean(id)),
  ];
  const uniqueStaffIds = [...new Set(staffIds)];

  const [locations, staffRows, rosterRows] = await Promise.all([
    listGymLocations(),
    uniqueStaffIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: uniqueStaffIds } },
          select: { id: true, firstName: true, lastName: true, role: true },
        })
      : Promise.resolve([]),
    uniqueStaffIds.length > 0
      ? prisma.doctorAvailability.findMany({
          where: {
            staffType: { in: [DEXA_ROSTER_STAFF_TYPE, CARE_PARTNER_ROSTER_STAFF_TYPE] },
            doctorId: { in: uniqueStaffIds },
          },
          select: { doctorId: true, clinicLocation: true },
        })
      : Promise.resolve([]),
  ]);

  const rosterLocationByStaffId = new Map<string, string>();
  for (const row of rosterRows) {
    if (row.clinicLocation && !rosterLocationByStaffId.has(row.doctorId)) {
      rosterLocationByStaffId.set(row.doctorId, row.clinicLocation);
    }
  }

  return buildMemberRecordBookings({
    consultations: input.consultations,
    appointments: input.appointments,
    staffById: new Map(staffRows.map((row) => [row.id, row])),
    rosterLocationByStaffId,
    memberGymLocation: input.memberGymLocation,
    patientName: input.patientName,
    locations,
  });
}
