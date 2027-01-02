"use client";

import { Suspense } from "react";
import { BiomarkerHistoryView } from "@/components/dashboard/BiomarkerHistoryView";
import { InsightFindings } from "@/components/portal/insights/InsightFindings";
import { useLoopLayout } from "@/hooks/useLoopLayout";

/** Doctor-reviewed reports. Test history and trends are the next tab along. */
export default function ReportsPage() {
  const loopLayout = useLoopLayout();
  const report = (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your report...</p>}>
      <BiomarkerHistoryView pageTitle="Insights" sections={["reports"]} embedded={loopLayout} />
    </Suspense>
  );
  return (
    <div className="space-y-8">
      <Suspense fallback={null}>
        <InsightFindings />
      </Suspense>
      {loopLayout ? (
        // Loop layout: the findings lead. The full report is one press away, for the same test.
        <details className="group rounded-xl border border-border bg-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-5 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]">
            <span>
              <span className="block font-serif text-xl text-foreground">Your doctor's full report</span>
              <span className="mt-1 block text-sm text-muted-foreground">
                The written summary, priorities, organs, patterns and actions for this test.
              </span>
            </span>
            <span className="shrink-0 text-sm font-medium text-primary group-open:hidden">Open</span>
            <span className="hidden shrink-0 text-sm font-medium text-primary group-open:inline">Close</span>
          </summary>
          <div className="border-t border-border p-3 sm:p-5">{report}</div>
        </details>
      ) : (
        report
      )}
    </div>
  );
}
