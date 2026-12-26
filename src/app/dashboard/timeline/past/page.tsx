"use client";

import { Suspense } from "react";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { TimelineView } from "@/components/portal/timeline/TimelineView";

/** Timeline, Past: what has happened, grouped by month. */
export default function TimelinePastPage() {
  return (
    <Suspense fallback={<ListPageSkeleton label="Loading your health journey" />}>
      <TimelineView view="past" />
    </Suspense>
  );
}
