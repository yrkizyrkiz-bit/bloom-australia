"use client";

import { BiomarkerHistoryView } from "@/components/dashboard/BiomarkerHistoryView";

/** Doctor-reviewed reports. Test history and trends are the next tab along. */
export default function ReportsPage() {
  return (
    <div className="space-y-8">
      <BiomarkerHistoryView pageTitle="Reports" sections={["reports"]} />
    </div>
  );
}
