"use client";

import { usePathname } from "next/navigation";
import { ReportsTabs } from "@/components/portal/shell/ReportsTabs";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";

/** Reports: one area with tabs for the doctor-reviewed reports and for trends. */
export default function ReportsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const documentView = pathname.startsWith(MEMBER_ROUTES.dexaReport);
  return (
    <div className={documentView ? undefined : "space-y-6"}>
      {documentView ? null : <ReportsTabs />}
      {children}
    </div>
  );
}
