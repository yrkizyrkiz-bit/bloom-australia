import { NextResponse } from "next/server";
import { CareJourneyError } from "@/lib/portal/care-journey";
import { loadMemberCareJourney } from "@/lib/portal/care-journey-service";
import { buildMemberDashboardStats } from "@/lib/dashboard/member-dashboard-stats";
import { getDexaFulfilmentStatus } from "@/lib/dexa/fulfilment";
import { getVo2FulfilmentStatus } from "@/lib/vo2/fulfilment";
import {
  ensurePaidServiceFulfilment,
  getDoctorConsultFulfilmentStatus,
  getNutritionConsultFulfilmentStatus,
} from "@/lib/portal/consult-fulfilment";
import { prisma } from "@/lib/prisma";
import { syncPaidActionPlanServicesFromInvoices } from "@/lib/portal/action-plan-paid";
import { getHealthCheckMembershipStatus } from "@/lib/portal/health-check-membership";
import { loadHomeGoals } from "@/lib/portal/home-goals";
import { loadMemberLoop } from "@/lib/portal/member-loop-service";
import { loadMemberLeadOverride } from "@/lib/portal/next-step-override-service";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * GET /api/portal/home: one payload for the member Home page.
 * Stats, the care journey, and DEXA / VO2 fulfilment used to be four
 * separate requests after login.
 */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const planSteps = await prisma.careJourneyStep.findMany({
      where: { journey: { userId: member.id }, lane: "LIVE", stepType: "ACTION_PLAN" },
      select: { serviceIds: true },
    });
    const paidServiceIds = await syncPaidActionPlanServicesFromInvoices(
      member.id,
      planSteps.flatMap((step) => step.serviceIds)
    );
    await ensurePaidServiceFulfilment(member.id, paidServiceIds).catch((error) => {
      console.error("[api/portal/home] fulfilment", error);
    });

    const [stats, journey, dexa, vo2, healthCheck, goals, doctorConsult, nutritionConsult, planLoop, nextStepOverride] = await Promise.all([
      buildMemberDashboardStats(member.id),
      loadMemberCareJourney(member.id).catch((error) => {
        if (error instanceof CareJourneyError) {
          console.error("[api/portal/home] journey", error.message);
          return null;
        }
        throw error;
      }),
      getDexaFulfilmentStatus(member.id).catch((error) => {
        console.error("[api/portal/home] dexa", error);
        return null;
      }),
      getVo2FulfilmentStatus(member.id).catch((error) => {
        console.error("[api/portal/home] vo2", error);
        return null;
      }),
      getHealthCheckMembershipStatus(member.id).catch((error) => {
        console.error("[api/portal/home] health-check", error);
        return null;
      }),
      loadHomeGoals(member.id).catch((error) => {
        console.error("[api/portal/home] goals", error);
        return [];
      }),
      getDoctorConsultFulfilmentStatus(member.id).catch((error) => {
        console.error("[api/portal/home] doctor-consult", error);
        return null;
      }),
      getNutritionConsultFulfilmentStatus(member.id).catch((error) => {
        console.error("[api/portal/home] nutrition-consult", error);
        return null;
      }),
      loadMemberLoop(member.id).catch((error) => {
        console.error("[api/portal/home] plan-loop", error);
        return null;
      }),
      loadMemberLeadOverride(member.id).catch((error) => {
        console.error("[api/portal/home] next-step-override", error);
        return null;
      }),
    ]);

    if (!stats) {
      return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json(
      {
        stats,
        journey,
        dexa,
        vo2,
        healthCheck,
        goals,
        doctorConsult,
        nutritionConsult,
        plan: planLoop?.plan ?? null,
        loop: planLoop?.loop ?? null,
        nextStepOverride,
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[api/portal/home] GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
