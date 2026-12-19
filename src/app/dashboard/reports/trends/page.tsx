"use client";

import { BiomarkerHistoryView } from "@/components/dashboard/BiomarkerHistoryView";

/** Reports, Trends and compare: test history, trends and test-to-test comparison. */
export default function ReportsTrendsPage() {
  return (
    <div className="space-y-8">
      <BiomarkerHistoryView pageTitle="Trends and compare" sections={["history", "trends"]} />
    </div>
  );
}
