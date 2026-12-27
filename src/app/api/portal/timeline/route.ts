import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { groupResultsByTestDay } from "@/lib/portal/records";
import { buildMemberTimeline } from "@/lib/portal/timeline";

export const dynamic = "force-dynamic";

/** How far back the timeline reaches. Older history stays in Records. */
const HISTORY_YEARS = 5;

/**
 * GET /api/portal/timeline
 *
 * The signed-in member's own timeline: consultations, appointments,
 * reminders, goal dates and test results, sorted into what needs doing, what
 * is coming up and what has happened. Read-only.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;
    const now = new Date();
    const since = new Date(now);
    since.setUTCFullYear(since.getUTCFullYear() - HISTORY_YEARS);

    const [member, bookings, appointments, reminders, goals, results, dexaScans, vo2Tests] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, gender: true, timezone: true },
        }),
        prisma.consultationBooking.findMany({
          where: { userId, scheduledAt: { gte: since } },
          select: {
            id: true,
            scheduledAt: true,
            duration: true,
            status: true,
            doctorName: true,
            appointmentType: true,
            bookingType: true,
          },
          orderBy: { scheduledAt: "desc" },
          take: 200,
        }),
        prisma.appointment.findMany({
          where: { userId, scheduledAt: { gte: since } },
          select: {
            id: true,
            type: true,
            title: true,
            scheduledAt: true,
            createdAt: true,
            duration: true,
            status: true,
            location: true,
          },
          orderBy: { scheduledAt: "desc" },
          take: 200,
        }),
        prisma.reminder.findMany({
          where: { userId, dueDate: { gte: since } },
          select: {
            id: true,
            type: true,
            title: true,
            description: true,
            dueDate: true,
            isCompleted: true,
            completedAt: true,
            isActive: true,
          },
          orderBy: { dueDate: "desc" },
          take: 200,
        }),
        prisma.healthGoal.findMany({
          where: { userId, targetDate: { gte: since } },
          select: {
            id: true,
            targetValue: true,
            targetDate: true,
            status: true,
            completedAt: true,
            biomarker: { select: { name: true, unit: true } },
          },
          orderBy: { targetDate: "desc" },
          take: 100,
        }),
        prisma.biomarkerResult.findMany({
          where: { userId, testedAt: { gte: since } },
          select: { id: true, biomarkerId: true, value: true, testedAt: true },
        }),
        prisma.dexaScan.findMany({
          where: { userId, state: "published" },
          orderBy: { createdAt: "desc" },
          select: { scanDate: true, createdAt: true },
        }),
        prisma.vo2Test.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        }),
      ]);

    if (!member) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const panels = groupResultsByTestDay(results, member.gender).map((day) => ({
      dateKey: day.dateKey,
      markerCount: day.results.length,
    }));

    const timeline = buildMemberTimeline({
      now,
      timezone: member.timezone,
      bookings,
      appointments,
      reminders,
      goals: goals.map((goal) => ({
        id: goal.id,
        biomarkerName: goal.biomarker?.name ?? "Health goal",
        unit: goal.biomarker?.unit ?? null,
        targetValue: goal.targetValue,
        targetDate: goal.targetDate,
        status: goal.status,
        completedAt: goal.completedAt,
      })),
      panels,
      latestDexaScanAt: dexaScans[0]?.scanDate.toISOString() ?? null,
      latestDexaScanCreatedAt: dexaScans[0]?.createdAt.toISOString() ?? null,
      dexaScanCreatedAts: dexaScans.map((scan) => scan.createdAt.toISOString()),
      latestVo2TestCreatedAt: vo2Tests[0]?.createdAt.toISOString() ?? null,
      vo2TestCreatedAts: vo2Tests.map((test) => test.createdAt.toISOString()),
    });

    return NextResponse.json({ timeline }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[api/portal/timeline] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
