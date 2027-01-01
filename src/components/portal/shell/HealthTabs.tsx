"use client";

import { usePathname } from "next/navigation";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { loopHealthTabs } from "@/lib/portal/health-discover";
import { HEALTH_TABS, resolveHealthTab } from "@/lib/portal/navigation";
import { SectionTabs } from "./SectionTabs";

/** Tabs across the top of every Health page. */
export function HealthTabs() {
  const pathname = usePathname() || "";
  // Loop layout: plain names for the three physical assessments. Ids and addresses do not change.
  const loopLayout = useLoopLayout();
  return (
    <SectionTabs label="Health" tabs={loopHealthTabs(HEALTH_TABS, loopLayout)} activeId={resolveHealthTab(pathname)} />
  );
}
