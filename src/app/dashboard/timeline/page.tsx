"use client";

import { Suspense } from "react";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { TimelineView } from "@/components/portal/timeline/TimelineView";

/** Timeline, Now: what needs booking and what is coming up. */
export default function TimelinePage() {
  return (
    <Suspense fallback={<ListPageSkeleton label="Loading your health journey" />}>
      <TimelineView view="now" />
    </Suspense>
  );
}
