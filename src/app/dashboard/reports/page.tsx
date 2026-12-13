"use client";

import { BiomarkerHistoryView } from "@/components/dashboard/BiomarkerHistoryView";

/** Doctor-reviewed reports. Test history and trends live under Health. */
export default function ReportsPage() {
  return (
    <div className="space-y-8">
      <BiomarkerHistoryView pageTitle="Reports" sections={["reports"]} />
    </div>
  );
}
