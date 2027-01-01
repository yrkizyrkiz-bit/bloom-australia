"use client";

import Link from "next/link";
import { Activity } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalHome } from "@/hooks/usePortalHome";
import { assessmentPageTitle, notMeasuredCopy } from "@/lib/portal/health-discover";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { Vo2Tests } from "@/components/vo2/Vo2Tests";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { Vo2TestView } from "@/lib/vo2/service";

const DESCRIPTION = "Your published VO2 max, thresholds and training zones.";

/** Health, VO2: the member's VO2 max test reports. */
export function MemberVo2() {
  const { data, isLoading, error, refetch } = useApi<{ tests: Vo2TestView[] }>("/api/portal/vo2");
  const { data: fulfilmentData, isLoading: fulfilmentLoading } = useApi<{ status: Vo2FulfilmentStatus }>(
    "/api/portal/vo2/fulfilment"
  );
  const tests = data?.tests ?? null;
  const status = fulfilmentData?.status ?? null;
  // Loop layout: a plain page name, and a clearer empty state for a package without this test.
  const loopLayout = useLoopLayout();
  const { data: home } = usePortalHome();
  const title = assessmentPageTitle("vo2", loopLayout, "VO2");
  const notMeasured = loopLayout ? notMeasuredCopy("vo2", home?.loop?.planTier) : null;

  if ((isLoading && !tests) || (fulfilmentLoading && !status)) {
    return <ListPageSkeleton label="Loading your VO2 max tests" />;
  }

  if (error || !tests) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title={title} description={DESCRIPTION} />
        <PortalErrorState title="We could not load your VO2 max tests" onRetry={refetch} />
      </div>
    );
  }

  if (tests.length === 0) {
    const awaitingResults = Boolean(status?.purchased && status.assessmentCompleted && !status.reportReady);
    const openBooked =
      Boolean(status?.purchased) &&
      Boolean(status?.appointment) &&
      (status?.appointment?.status === "SCHEDULED" || status?.appointment?.status === "CONFIRMED");
    const needsBooking = Boolean(status?.purchased && status.needsBooking);

    const empty = awaitingResults
      ? {
          title: "Awaiting your VO2 results",
          message:
            "Your assessment is complete. The numbers appear here once your care team publishes the results.",
          href: (status?.bookHref || MEMBER_ROUTES.vo2Book) as string | null,
          label: "Booking details" as string | null,
        }
      : openBooked
        ? {
            title: "No VO2 report on your file yet",
            message: "Your assessment is booked. The results appear here after your care team publishes them.",
            href: status?.bookHref || MEMBER_ROUTES.vo2Book,
            label: "View your booking",
          }
        : needsBooking
          ? {
              title: "No VO2 report on your file yet",
              message: "Book your assessment first. The results appear here after your care team publishes them.",
              href: MEMBER_ROUTES.vo2Book,
              label: "Book your assessment",
            }
          : notMeasured
            ? notMeasured
            : {
              title: "No VO2 max test on your file yet",
              message: "After a VO2 max test is published, the numbers appear here.",
              href: `${MEMBER_ROUTES.services}/vo2-max`,
              label: "View VO2 Max & Physical Assessment",
            };

    return (
      <div className="space-y-6">
        <PortalPageHeader title={title} description={DESCRIPTION} />
        <PortalEmptyState
          icon={Activity}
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
        title={title}
        description={DESCRIPTION}
        actions={
          <>
            <Button asChild variant="outline" className="rounded-full">
              <Link href={MEMBER_ROUTES.vo2Report}>View VO2 report</Link>
            </Button>
            {showBookingLink ? (
              <Button asChild variant="outline" className="rounded-full">
                <Link href={status?.bookHref || MEMBER_ROUTES.vo2Book}>Booking details</Link>
              </Button>
            ) : null}
          </>
        }
      />
      <Vo2Tests tests={tests} />
    </div>
  );
}
