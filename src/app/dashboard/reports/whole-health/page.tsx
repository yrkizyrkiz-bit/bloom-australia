"use client";

import { Suspense } from "react";
import { WholeHealthReportPanel } from "@/components/whole-health/WholeHealthReportPanel";

/** Reports, Whole health report: every result on file read together across the health areas. */
export default function WholeHealthReportPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your report...</p>}>
      <WholeHealthReportPanel />
    </Suspense>
  );
}
