import { Suspense } from "react";
import { DexaBookView } from "@/components/portal/dexa/DexaBookView";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";

export default function DexaBookPage() {
  return (
    <Suspense fallback={<ListPageSkeleton label="Loading your DEXA booking" />}>
      <DexaBookView />
    </Suspense>
  );
}
