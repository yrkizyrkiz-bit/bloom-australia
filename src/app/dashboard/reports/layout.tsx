import { ReportsTabs } from "@/components/portal/shell/ReportsTabs";

/** Reports: one area with tabs for the doctor-reviewed reports and for trends. */
export default function ReportsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <ReportsTabs />
      {children}
    </div>
  );
}
