import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { groupResultsByTestDay } from "@/lib/portal/records";
import { buildMemberTimeline } from "@/lib/portal/timeline";
import { loadPaidActionPlanServiceIds, syncPaidActionPlanServicesFromInvoices } from "@/lib/portal/action-plan-paid";
import { ensurePaidServiceFulfilment } from "@/lib/portal/consult-fulfilment";
import { loadMemberLoop } from "@/lib/portal/member-loop-service";

export const dynamic = "force-dynamic";

/** How far back the timeline reaches. Older history stays in Records. */
const HISTORY_YEARS = 5;

/**
 * GET /api/portal/timeline
 *
 * The signed-in member's own timeline: consultations, appointments,
 * reminders, goal dates and test results, sorted into what needs doing, what
 * is coming up and what has happened. Paid Clinic services open the same
 * booking reminders used after a Clinic purchase.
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

    const planSteps = await prisma.careJourneyStep.findMany({
      where: { journey: { userId }, lane: "LIVE", stepType: "ACTION_PLAN" },
      select: { serviceIds: true },
    });
    const planServiceIds = planSteps.flatMap((step) => step.serviceIds);
    const paidServiceIds = await syncPaidActionPlanServicesFromInvoices(userId, planServiceIds);
    await ensurePaidServiceFulfilment(userId, paidServiceIds.length > 0 ? paidServiceIds : await loadPaidActionPlanServiceIds(userId));

    const [member, bookings, appointments, reminders, goals, results, dexaScans, vo2Tests, healthChecks] =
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
          where: { userId, state: "published" },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        }),
        prisma.healthCheck
          ? prisma.healthCheck.findMany({
              where: { userId },
              orderBy: { purchasedAt: "desc" },
              select: {
                id: true,
                purchasedAt: true,
                packageName: true,
                resultDateKey: true,
                doctorReportApprovedAt: true,
              },
            })
          : Promise.resolve([]),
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
      healthChecks: healthChecks.map((check) => ({
        id: check.id,
        purchasedAt: check.purchasedAt.toISOString(),
        packageName: check.packageName,
        resultDateKey: check.resultDateKey,
        resultsHref: check.resultDateKey ? `/dashboard/health/records/${check.resultDateKey}` : null,
        doctorReportReady: Boolean(check.doctorReportApprovedAt && check.resultDateKey),
        recordHref: `/dashboard/services/health-check/record?id=${encodeURIComponent(check.id)}`,
      })),
    });

    const planLoop = await loadMemberLoop(userId).catch((error) => {
      console.error("[api/portal/timeline] plan-loop", error);
      return null;
    });

    return NextResponse.json(
      { timeline, plan: planLoop?.plan ?? null, loop: planLoop?.loop ?? null },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[api/portal/timeline] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
