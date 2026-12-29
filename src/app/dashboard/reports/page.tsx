"use client";

import { Suspense } from "react";
import { BiomarkerHistoryView } from "@/components/dashboard/BiomarkerHistoryView";

/** Doctor-reviewed reports. Test history and trends are the next tab along. */
export default function ReportsPage() {
  return (
    <div className="space-y-8">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your report...</p>}>
        <BiomarkerHistoryView pageTitle="Insights" sections={["reports"]} />
      </Suspense>
    </div>
  );
}
