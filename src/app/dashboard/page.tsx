"use client";

import { useState, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useDashboardStats } from "@/hooks/useApi";
import { calculateAllHealthTestScores } from "@/lib/healthTestScoring";
import { useBiomarkerSummary } from "@/contexts/BiomarkerSummaryProvider";
import type { BiomarkerSummary } from "@/lib/biomarkers/status";
import { OverviewSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { OverviewLead } from "@/components/portal/overview/OverviewLead";
import type { BiomarkerResult, HealthScore } from "@/types";
import { EnhancedAIReportDialog } from "@/components/dashboard/EnhancedAIReportDialog";

export default function DashboardPage() {
  const { user } = useAuth();
  const { data: dashboardData, isLoading, error } = useDashboardStats();

  return (
    <>
      <DashboardPageContent
        user={user}
        dashboardData={dashboardData}
        isLoading={isLoading}
        error={error}
      />
    </>
  );
}

function DashboardPageContent({
  user,
  dashboardData,
  isLoading,
  error,
}: {
  user: ReturnType<typeof useAuth>["user"];
  dashboardData: ReturnType<typeof useDashboardStats>["data"];
  isLoading: boolean;
  error: string | null;
}) {

  const [showAIReport, setShowAIReport] = useState(false);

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
        status: r.status?.toLowerCase() || "normal",
        testedAt: r.testedAt,
        uploadedAt: r.uploadedAt,
        uploadedBy: r.uploadedBy,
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
  const { summary: liveSummary } = useBiomarkerSummary();
  const summary: BiomarkerSummary | null =
    liveSummary ?? (dashboardData?.biomarkerSummary as BiomarkerSummary | undefined) ?? null;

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
