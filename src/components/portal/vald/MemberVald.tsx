"use client";

import Link from "next/link";
import { Dumbbell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalHome } from "@/hooks/usePortalHome";
import { assessmentPageTitle, notMeasuredCopy } from "@/lib/portal/health-discover";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { ValdReports } from "@/components/vald/ValdReports";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { ValdReportView } from "@/lib/vald/service";

const DESCRIPTION = "Your published strength, power and balance results.";

/** Health, VALD: the member's VALD test reports. */
export function MemberVald() {
  const { data, isLoading, error, refetch } = useApi<{ reports: ValdReportView[] }>("/api/portal/vald");
  const reports = data?.reports ?? null;
  // Loop layout: a plain page name, and a clearer empty state for a package without this test.
  // Strength is tested in the cardio fitness visit, so a member who has bought that visit keeps today's wording.
  const loopLayout = useLoopLayout();
  const { data: home } = usePortalHome();
  const title = assessmentPageTitle("vald", loopLayout, "VALD");
  const notMeasured =
    loopLayout && !home?.vo2?.purchased ? notMeasuredCopy("vald", home?.loop?.planTier) : null;

  if (isLoading && !reports) return <ListPageSkeleton label="Loading your VALD reports" />;

  if (error || !reports) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title={title} description={DESCRIPTION} />
        <PortalErrorState title="We could not load your VALD reports" onRetry={refetch} />
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title={title} description={DESCRIPTION} />
        <PortalEmptyState
          icon={Dumbbell}
          title={notMeasured ? notMeasured.title : "No VALD report on your file yet"}
          message={
            notMeasured
              ? notMeasured.message
              : "After a strength and balance test is published, the numbers appear here."
          }
          action={
            <Button asChild className="rounded-full">
              <Link href={notMeasured ? notMeasured.href : MEMBER_ROUTES.services}>
                {notMeasured ? notMeasured.label : "See tests in The Clinic"}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PortalPageHeader
        title={title}
        description={DESCRIPTION}
        actions={
          <Button asChild variant="outline" className="rounded-full">
            <Link href={MEMBER_ROUTES.valdReport}>View VALD report</Link>
          </Button>
        }
      />
      <ValdReports
        reports={reports}
        fileHref={(report, index) => `/api/portal/vald/${encodeURIComponent(report.id)}/files/${index}`}
      />
    </div>
  );
}
