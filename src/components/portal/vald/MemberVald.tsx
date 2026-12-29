"use client";

import Link from "next/link";
import { Dumbbell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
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

  if (isLoading && !reports) return <ListPageSkeleton label="Loading your VALD reports" />;

  if (error || !reports) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="VALD" description={DESCRIPTION} />
        <PortalErrorState title="We could not load your VALD reports" onRetry={refetch} />
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="VALD" description={DESCRIPTION} />
        <PortalEmptyState
          icon={Dumbbell}
          title="No VALD report on your file yet"
          message="After a strength and balance test is published, the numbers appear here."
          action={
            <Button asChild className="rounded-full">
              <Link href={MEMBER_ROUTES.services}>See tests in The Clinic</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PortalPageHeader
        title="VALD"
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
