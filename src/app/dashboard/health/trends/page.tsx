"use client";

import { BiomarkerHistoryView } from "@/components/dashboard/BiomarkerHistoryView";

/** Test history, trends and test-to-test comparison. */
export default function HealthTrendsPage() {
  return (
    <div className="space-y-8">
      <BiomarkerHistoryView pageTitle="Trends and compare" sections={["history", "trends"]} />
    </div>
  );
}
