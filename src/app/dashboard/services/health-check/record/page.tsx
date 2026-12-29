import { Suspense } from "react";
import { HealthCheckRecordView } from "@/components/portal/health-check/HealthCheckRecordView";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";

export default function HealthCheckRecordPage() {
  return (
    <Suspense fallback={<ListPageSkeleton label="Loading your Health Check record" />}>
      <HealthCheckRecordView />
    </Suspense>
  );
}
