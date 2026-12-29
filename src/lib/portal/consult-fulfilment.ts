import { prisma } from "@/lib/prisma";
import {
  DOCTOR_CONSULT_BOOK_HREF,
  DOCTOR_CONSULT_BOOK_SUBTITLE,
  DOCTOR_CONSULT_FULFILMENT_MARKER,
  DOCTOR_CONSULT_REMINDER_TITLE,
  NUTRITION_CONSULT_FULFILMENT_MARKER,
  NUTRITION_CONSULT_HREF,
  NUTRITION_CONSULT_REMINDER_TITLE,
  NUTRITION_CONSULT_SUBTITLE,
  bookingFulfilsPaidDoctorConsult,
  invoicePaysDoctorConsult,
  isDoctorConsultNeedsBookingReminder,
  serviceIdsIncludeDoctorConsult,
  serviceIdsIncludeNutritionConsult,
  type ConsultFulfilmentStatus,
} from "@/lib/portal/consult-fulfilment-shared";

export * from "@/lib/portal/consult-fulfilment-shared";

const PAID_DOCTOR_CONSULT_BOOKING = [
  "BOOKING_CONFIRMED",
  "BOOKING_RESCHEDULED",
  "BOOKING_COMPLETED",
] as const;

function dueToday(): Date {
  const dueDate = new Date();
  dueDate.setUTCHours(12, 0, 0, 0);
  return dueDate;
}

async function findOpenReminders(userId: string, marker: string) {
  return prisma.reminder.findMany({
    where: {
      userId,
      isActive: true,
      isCompleted: false,
      description: { contains: marker },
    },
    select: { id: true, title: true, description: true },
    orderBy: { createdAt: "desc" },
  });
}

async function findDoctorConsultPaidAt(userId: string): Promise<Date | null> {
  const invoices = await prisma.invoice.findMany({
    where: { userId, status: "PAID" },
    select: { description: true, paidAt: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  const match = invoices.find((row) => invoicePaysDoctorConsult(row.description));
  return match ? (match.paidAt ?? match.createdAt) : null;
}

async function findBookingForPaidDoctorConsult(userId: string) {
  const paidAt = await findDoctorConsultPaidAt(userId);
  if (!paidAt) return null;

  const bookings = await prisma.consultationBooking.findMany({
    where: {
      userId,
      status: { in: [...PAID_DOCTOR_CONSULT_BOOKING] },
      createdAt: { gte: paidAt },
    },
    select: { id: true, createdAt: true, status: true },
    orderBy: { createdAt: "desc" },
  });
  return bookings.find((row) => bookingFulfilsPaidDoctorConsult(row, paidAt)) ?? null;
}

/** After a paid Doctor Consult, open a Timeline reminder to book, same as Clinic scans. */
export async function ensureDoctorConsultFulfilmentAfterPurchase(input: {
  userId: string;
  serviceIds: readonly string[];
}): Promise<{ created: boolean; reminderId: string | null }> {
  if (!serviceIdsIncludeDoctorConsult(input.serviceIds)) {
    return { created: false, reminderId: null };
  }

  const paidBooking = await findBookingForPaidDoctorConsult(input.userId);
  if (paidBooking) {
    await completeDoctorConsultBookReminder(input.userId);
    return { created: false, reminderId: null };
  }

  const existing = await findOpenReminders(input.userId, DOCTOR_CONSULT_FULFILMENT_MARKER);
  const openBookReminder = existing.find((row) =>
    isDoctorConsultNeedsBookingReminder(row.title, row.description)
  );
  if (openBookReminder) return { created: false, reminderId: openBookReminder.id };

  const reminder = await prisma.reminder.create({
    data: {
      userId: input.userId,
      type: "APPOINTMENT",
      title: DOCTOR_CONSULT_REMINDER_TITLE,
      description: `${DOCTOR_CONSULT_BOOK_SUBTITLE}\n${DOCTOR_CONSULT_FULFILMENT_MARKER}`,
      dueDate: dueToday(),
      frequency: "ONCE",
      isCompleted: false,
      isActive: true,
    },
    select: { id: true },
  });

  await prisma.notification.create({
    data: {
      userId: input.userId,
      type: "INFO",
      title: "Book your Doctor Consult",
      message: DOCTOR_CONSULT_BOOK_SUBTITLE,
      category: "APPOINTMENT",
      actionUrl: DOCTOR_CONSULT_BOOK_HREF,
    },
  });

  return { created: true, reminderId: reminder.id };
}

/** After a paid Nutrition Consult, open a Timeline reminder for the care team to arrange. */
export async function ensureNutritionConsultFulfilmentAfterPurchase(input: {
  userId: string;
  serviceIds: readonly string[];
}): Promise<{ created: boolean; reminderId: string | null }> {
  if (!serviceIdsIncludeNutritionConsult(input.serviceIds)) {
    return { created: false, reminderId: null };
  }

  const existing = await findOpenReminders(input.userId, NUTRITION_CONSULT_FULFILMENT_MARKER);
  if (existing[0]) return { created: false, reminderId: existing[0].id };

  const reminder = await prisma.reminder.create({
    data: {
      userId: input.userId,
      type: "APPOINTMENT",
      title: NUTRITION_CONSULT_REMINDER_TITLE,
      description: `${NUTRITION_CONSULT_SUBTITLE}\n${NUTRITION_CONSULT_FULFILMENT_MARKER}`,
      dueDate: dueToday(),
      frequency: "ONCE",
      isCompleted: false,
      isActive: true,
    },
    select: { id: true },
  });

  await prisma.notification.create({
    data: {
      userId: input.userId,
      type: "INFO",
      title: "Nutrition Consult paid",
      message: NUTRITION_CONSULT_SUBTITLE,
      category: "APPOINTMENT",
      actionUrl: NUTRITION_CONSULT_HREF,
    },
  });

  return { created: true, reminderId: reminder.id };
}

export async function completeDoctorConsultBookReminder(userId: string): Promise<void> {
  await prisma.reminder.updateMany({
    where: {
      userId,
      isActive: true,
      isCompleted: false,
      description: { contains: DOCTOR_CONSULT_FULFILMENT_MARKER },
    },
    data: { isCompleted: true, completedAt: new Date() },
  });
}

export async function getDoctorConsultFulfilmentStatus(userId: string): Promise<ConsultFulfilmentStatus> {
  const [reminders, paidBooking] = await Promise.all([
    findOpenReminders(userId, DOCTOR_CONSULT_FULFILMENT_MARKER),
    findBookingForPaidDoctorConsult(userId),
  ]);
  const reminder = reminders.find((row) => isDoctorConsultNeedsBookingReminder(row.title, row.description)) ?? null;
  return {
    purchased: Boolean(reminder || paidBooking),
    needsBooking: Boolean(reminder && !paidBooking),
    reminderId: reminder?.id ?? null,
    bookHref: DOCTOR_CONSULT_BOOK_HREF,
    title: DOCTOR_CONSULT_REMINDER_TITLE,
  };
}

export async function getNutritionConsultFulfilmentStatus(userId: string): Promise<ConsultFulfilmentStatus> {
  const reminders = await findOpenReminders(userId, NUTRITION_CONSULT_FULFILMENT_MARKER);
  return {
    purchased: Boolean(reminders[0]),
    needsBooking: Boolean(reminders[0]),
    reminderId: reminders[0]?.id ?? null,
    bookHref: NUTRITION_CONSULT_HREF,
    title: NUTRITION_CONSULT_REMINDER_TITLE,
  };
}

/** Run the same post-purchase Clinic fulfilment for services already paid. */
export async function ensurePaidServiceFulfilment(
  userId: string,
  serviceIds: readonly string[]
): Promise<void> {
  if (serviceIds.length === 0) return;
  const { ensureDexaFulfilmentAfterPurchase } = await import("@/lib/dexa/fulfilment");
  const { ensureVo2FulfilmentAfterPurchase } = await import("@/lib/vo2/fulfilment");
  await ensureDexaFulfilmentAfterPurchase({ userId, serviceIds });
  await ensureVo2FulfilmentAfterPurchase({ userId, serviceIds });
  await ensureDoctorConsultFulfilmentAfterPurchase({ userId, serviceIds });
  await ensureNutritionConsultFulfilmentAfterPurchase({ userId, serviceIds });
}
