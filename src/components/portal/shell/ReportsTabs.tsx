"use client";

import { usePathname } from "next/navigation";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalContext } from "@/hooks/usePortalContext";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import { loopReportsTabs } from "@/lib/portal/health-discover";
import { REPORTS_TABS, resolveReportsTab, visibleReportsTabs } from "@/lib/portal/navigation";
import { SectionTabs } from "./SectionTabs";

/** Tabs across the top of every Reports page. */
export function ReportsTabs() {
  const pathname = usePathname() || "";
  const { data: portal } = usePortalContext();
  const loopLayout = useLoopLayout();
  const activeTab = resolveReportsTab(pathname);

  // Trends needs blood results, so it waits until we know the member has them.
  // The DEXA report and the VO2 report do not wait for blood results, so they are always offered.
  const allowed = visibleReportsTabs({ hasHealthResults: hasPortalFeature(portal, "biomarkerResults") });
  // A member already on a tab always sees the row, so there is a way back to Reports.
  const tabs = allowed.some((tab) => tab.id === activeTab) ? allowed : REPORTS_TABS;

  // One tab is not a choice, so the row is left out.
  if (tabs.length < 2) return null;
  return <SectionTabs label="Insights" tabs={loopReportsTabs(tabs, loopLayout)} activeId={activeTab} />;
}
