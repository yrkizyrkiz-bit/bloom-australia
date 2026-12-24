import { Suspense } from "react";
import { Vo2BookView } from "@/components/portal/vo2/Vo2BookView";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";

export default function Vo2BookPage() {
  return (
    <Suspense fallback={<ListPageSkeleton label="Loading your assessment booking" />}>
      <Vo2BookView />
    </Suspense>
  );
}
