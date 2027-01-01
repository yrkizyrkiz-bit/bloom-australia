"use client";

import { useState, useMemo, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { calculateAllHealthTestScores } from "@/lib/healthTestScoring";
import { useSeedBiomarkerSummary } from "@/contexts/BiomarkerSummaryProvider";
import type { BiomarkerSummary } from "@/lib/biomarkers/status";
import { OverviewSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { OverviewLead } from "@/components/portal/overview/OverviewLead";
import type { BiomarkerResult, HealthScore } from "@/types";
import { EnhancedAIReportDialog } from "@/components/dashboard/EnhancedAIReportDialog";
import { usePortalHome } from "@/hooks/usePortalHome";
import type { PortalHomeStats } from "@/lib/portal/home-client-cache";
import type { MemberCareJourney } from "@/lib/portal/care-journey";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";
import type { HealthCheckMembershipStatus } from "@/lib/portal/health-check-membership-shared";
import type { ConsultFulfilmentStatus } from "@/lib/portal/consult-fulfilment-shared";
import type { HomeGoalCard } from "@/lib/portal/home-client-cache";
import type { MemberLoop } from "@/lib/portal/member-loop";
import type { LeadKey } from "@/lib/portal/next-step-override";

export default function DashboardPage() {
  const { user } = useAuth();
  const { data: home, isLoading, error } = usePortalHome();

  return (
    <>
      <DashboardPageContent
        user={user}
        dashboardData={home?.stats ?? null}
        journey={home?.journey ?? null}
        dexaStatus={home?.dexa ?? null}
        vo2Status={home?.vo2 ?? null}
        healthCheckStatus={home?.healthCheck ?? null}
        doctorConsultStatus={home?.doctorConsult ?? null}
        nutritionConsultStatus={home?.nutritionConsult ?? null}
        goals={home?.goals ?? []}
        loop={home?.loop ?? null}
        leadOverrideKey={home?.nextStepOverride?.leadKey ?? null}
        isLoading={isLoading}
        error={error}
      />
    </>
  );
}

function DashboardPageContent({
  user,
  dashboardData,
  journey,
  dexaStatus,
  vo2Status,
  healthCheckStatus,
  doctorConsultStatus,
  nutritionConsultStatus,
  goals,
  loop,
  leadOverrideKey,
  isLoading,
  error,
}: {
  user: ReturnType<typeof useAuth>["user"];
  dashboardData: PortalHomeStats | null;
  journey: MemberCareJourney | null;
  dexaStatus: DexaFulfilmentStatus | null;
  vo2Status: Vo2FulfilmentStatus | null;
  healthCheckStatus: HealthCheckMembershipStatus | null;
  doctorConsultStatus: ConsultFulfilmentStatus | null;
  nutritionConsultStatus: ConsultFulfilmentStatus | null;
  goals: HomeGoalCard[];
  loop: MemberLoop | null;
  leadOverrideKey: LeadKey | null;
  isLoading: boolean;
  error: string | null;
}) {

  const [showAIReport, setShowAIReport] = useState(false);
  const seedSummary = useSeedBiomarkerSummary();

  const gender = user?.gender === "female" ? "female" : "male";

  // Map API data to component format - NO mock data fallback for real users
  const biomarkerResults: BiomarkerResult[] = useMemo(() => {
    if (dashboardData?.biomarkerResults && dashboardData.biomarkerResults.length > 0) {
      return dashboardData.biomarkerResults.map((r: {
        id: string;
        biomarkerId: string;
        userId: string;
        value: number;
        status?: string;
        testedAt: string;
        uploadedAt: string;
        uploadedBy?: string | null;
      }) => ({
        id: r.id,
        biomarkerId: r.biomarkerId,
        userId: r.userId,
        value: r.value,
        status: (r.status?.toLowerCase() || "normal") as BiomarkerResult["status"],
        testedAt: r.testedAt,
        uploadedAt: r.uploadedAt,
        uploadedBy: r.uploadedBy ?? undefined,
      }));
    }
    // Return empty array for real users - no mock data
    return [];
  }, [dashboardData]);

  // Calculate health score from the 6 health test categories
  const healthTestScores = useMemo(() => {
    if (biomarkerResults.length === 0) return null;
    return calculateAllHealthTestScores(gender, biomarkerResults);
  }, [biomarkerResults, gender]);

  // Build the healthScore object from the 6 health test categories
  const healthScore: HealthScore = useMemo(() => {
    // If we have calculated health test scores, use them
    if (healthTestScores) {
      return {
        overall: healthTestScores.overall,
        biologicalAge: dashboardData?.biologicalAge?.biologicalAge || null,
        chronologicalAge: dashboardData?.biologicalAge?.chronologicalAge || null,
        categories: healthTestScores.categories.map(c => ({
          category: c.id, // Use the test ID (e.g., "liver", "heart") to match categoryInfo keys
          score: c.score,
          optimal: c.optimal,
          normal: c.normal,
          outOfRange: c.outOfRange,
        })),
        lastUpdated: healthTestScores.lastUpdated,
      };
    }

    // Fallback to API health score if available
    if (dashboardData?.healthScore) {
      const hs = dashboardData.healthScore;
      return {
        overall: hs.overall || 0,
        // Biological age is always the live figure, never the saved snapshot.
        biologicalAge: dashboardData.biologicalAge?.biologicalAge ?? null,
        chronologicalAge: dashboardData.biologicalAge?.chronologicalAge ?? null,
        categories: (hs.categoryScores || []).map((c: { category?: string; score?: number; optimal?: number; normal?: number; outOfRange?: number }) => ({
          category: c.category || "",
          score: c.score || 0,
          optimal: c.optimal || 0,
          normal: c.normal || 0,
          outOfRange: c.outOfRange || 0,
        })),
        lastUpdated: hs.calculatedAt || new Date().toISOString(),
      };
    }

    // No data at all - return empty health score
    return {
      overall: 0,
      biologicalAge: null,
      chronologicalAge: null,
      categories: [],
      lastUpdated: new Date().toISOString(),
    };
  }, [healthTestScores, dashboardData]);

  // Every count on this page is read from the one server-computed summary,
  // the same object the Biomarkers page reads. Nothing is recounted here.
  const summary: BiomarkerSummary | null =
    (dashboardData?.biomarkerSummary as BiomarkerSummary | undefined) ?? null;

  useEffect(() => {
    if (summary) seedSummary(summary);
  }, [summary, seedSummary]);

  const testedCount = summary?.counts.tested ?? 0;

  const hasHealthScoreData = Boolean(
    healthTestScores?.categories.some((category) => category.hasData)
  );

  // Skeleton in the shape of the page, rather than a spinner.
  if (isLoading) {
    return <OverviewSkeleton />;
  }

  const displayName = user?.firstName || dashboardData?.user?.firstName || "there";

  return (
    <div className="min-w-0 space-y-6">
      <OverviewLead
        firstName={displayName}
        healthScore={hasHealthScoreData ? healthScore.overall : null}
        testedCount={testedCount}
        hasHealthScore={hasHealthScoreData}
        biologicalAge={healthScore.biologicalAge}
        chronologicalAge={healthScore.chronologicalAge}
        categoryScores={(healthTestScores?.categories ?? [])
          .filter((category) => category.id !== "hormones")
          .slice(0, 4)
          .map((category) => ({
          id: category.id,
          name: category.name,
          score: category.score,
          hasData: Boolean(category.hasData),
          trend: category.trend,
          color: category.color,
        }))}
        journey={journey}
        journeyLoading={false}
        dexaStatus={dexaStatus}
        vo2Status={vo2Status}
        healthCheckStatus={healthCheckStatus}
        doctorConsultStatus={doctorConsultStatus}
        nutritionConsultStatus={nutritionConsultStatus}
        goals={goals}
        loop={loop}
        leadOverrideKey={leadOverrideKey}
        promptReviewCount={summary?.counts.promptReview ?? 0}
        suboptimalCount={summary?.counts.suboptimal ?? 0}
      />
      {error ? <p className="text-xs text-[#5c7a52]">Showing the last results we could load.</p> : null}

      {/* Enhanced AI Report Dialog */}
      <EnhancedAIReportDialog
        userId={user?.id || ""}
        userName={user?.firstName || "Member"}
        open={showAIReport}
        onOpenChange={setShowAIReport}
      />
    </div>
  );
}
