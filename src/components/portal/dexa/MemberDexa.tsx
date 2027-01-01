"use client";

import Link from "next/link";
import { Bone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalHome } from "@/hooks/usePortalHome";
import { assessmentPageTitle, notMeasuredCopy } from "@/lib/portal/health-discover";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { DexaScans } from "@/components/dexa/DexaScans";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { DexaScanView } from "@/lib/dexa/service";

const DESCRIPTION = "Body composition and bone density from your published DEXA scans.";

/** Health, DEXA: the member's scan reports. */
export function MemberDexa() {
  const { data, isLoading, error, refetch } = useApi<{ scans: DexaScanView[] }>("/api/portal/dexa");
  const { data: fulfilmentData, isLoading: fulfilmentLoading } = useApi<{ status: DexaFulfilmentStatus }>(
    "/api/portal/dexa/fulfilment"
  );
  const scans = data?.scans ?? null;
  const status = fulfilmentData?.status ?? null;
  // Loop layout: a plain page name, and a clearer empty state for a package without this scan.
  const loopLayout = useLoopLayout();
  const { data: home } = usePortalHome();
  const title = assessmentPageTitle("dexa", loopLayout, "DEXA");
  const notMeasured = loopLayout ? notMeasuredCopy("dexa", home?.loop?.planTier) : null;

  if ((isLoading && !scans) || (fulfilmentLoading && !status)) {
    return <ListPageSkeleton label="Loading your DEXA scans" />;
  }

  if (error || !scans) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title={title} description={DESCRIPTION} />
        <PortalErrorState title="We could not load your DEXA scans" onRetry={refetch} />
      </div>
    );
  }

  if (scans.length === 0) {
    const awaitingResults = Boolean(status?.purchased && status.scanCompleted && !status.reportReady);
    const openBooked =
      Boolean(status?.purchased) &&
      Boolean(status?.appointment) &&
      (status?.appointment?.status === "SCHEDULED" || status?.appointment?.status === "CONFIRMED");
    const needsBooking = Boolean(status?.purchased && status.needsBooking);

    const empty = awaitingResults
      ? {
          title: "Awaiting your DEXA results",
          message:
            "Your scan is complete. The numbers appear here once your care team publishes the results.",
          href: (status?.bookHref || MEMBER_ROUTES.dexaBook) as string | null,
          label: "Booking & referral" as string | null,
        }
      : openBooked
        ? {
            title: "No DEXA report on your file yet",
            message: "Your scan is booked. The results appear here after your care team publishes them.",
            href: status?.bookHref || MEMBER_ROUTES.dexaBook,
            label: "View your booking",
          }
        : needsBooking
          ? {
              title: "No DEXA report on your file yet",
              message: "Book your scan first. The results appear here after your care team publishes them.",
              href: MEMBER_ROUTES.dexaBook,
              label: "Book your DEXA scan",
            }
          : notMeasured
            ? notMeasured
            : {
              title: "No DEXA scan on your file yet",
              message: "After a DEXA scan is published, the numbers appear here.",
              href: `${MEMBER_ROUTES.services}/dexa-scan`,
              label: "View DEXA scan",
            };

    return (
      <div className="space-y-6">
        <PortalPageHeader title={title} description={DESCRIPTION} />
        <PortalEmptyState
          icon={Bone}
          title={empty.title}
          message={empty.message}
          action={
            empty.href && empty.label ? (
              <Button asChild className="rounded-full">
                <Link href={empty.href}>{empty.label}</Link>
              </Button>
            ) : undefined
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
            <Link href={MEMBER_ROUTES.dexaReport}>View DEXA report</Link>
          </Button>
        }
      />
      <DexaScans
        scans={scans}
        fileHref={(scan, index) => `/api/portal/dexa/${encodeURIComponent(scan.id)}/files/${index}`}
      />
    </div>
  );
}
