"use client";

import Link from "next/link";
import { Bone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { DexaScans } from "@/components/dexa/DexaScans";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { DexaScanView } from "@/lib/dexa/service";

const DESCRIPTION = "Body composition and bone density from your DEXA scans.";

/** Health, DEXA: the member's scan reports. */
export function MemberDexa() {
  const { data, isLoading, error, refetch } = useApi<{ scans: DexaScanView[] }>("/api/portal/dexa");
  const { data: fulfilmentData, isLoading: fulfilmentLoading } = useApi<{ status: DexaFulfilmentStatus }>(
    "/api/portal/dexa/fulfilment"
  );
  const scans = data?.scans ?? null;
  const status = fulfilmentData?.status ?? null;

  if ((isLoading && !scans) || (fulfilmentLoading && !status)) {
    return <ListPageSkeleton label="Loading your DEXA scans" />;
  }

  if (error || !scans) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="DEXA" description={DESCRIPTION} />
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
            "Your scan is complete. Your care team will add the report here once it is uploaded.",
          href: MEMBER_ROUTES.dexaBook as string | null,
          label: "Booking & referral" as string | null,
        }
      : openBooked
        ? {
            title: "No DEXA report on your file yet",
            message: "Your scan is booked. The report appears here after your appointment.",
            href: MEMBER_ROUTES.dexaBook,
            label: "View your booking",
          }
        : needsBooking
          ? {
              title: "No DEXA report on your file yet",
              message: "Book your scan first. The report appears here after your care team uploads it.",
              href: MEMBER_ROUTES.dexaBook,
              label: "Book your DEXA scan",
            }
          : {
              title: "No DEXA scan on your file yet",
              message: "After a DEXA scan, your care team adds the report here.",
              href: `${MEMBER_ROUTES.services}/dexa-scan`,
              label: "View DEXA scan",
            };

    return (
      <div className="space-y-6">
        <PortalPageHeader title="DEXA" description={DESCRIPTION} />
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

  const showBookingLink = Boolean(status?.purchased);

  return (
    <div className="space-y-6">
      <PortalPageHeader
        title="DEXA"
        description={DESCRIPTION}
        actions={
          showBookingLink ? (
            <Button asChild variant="outline" className="rounded-full">
              <Link href={MEMBER_ROUTES.dexaBook}>Booking & referral</Link>
            </Button>
          ) : undefined
        }
      />
      <DexaScans
        scans={scans}
        fileHref={(scan, index) => `/api/portal/dexa/${scan.id}/files/${index}`}
      />
    </div>
  );
}
