"use client";

import { usePathname } from "next/navigation";
import { HEALTH_TABS, resolveHealthTab } from "@/lib/portal/navigation";
import { SectionTabs } from "./SectionTabs";

/** Tabs across the top of every Health page. */
export function HealthTabs() {
  const pathname = usePathname() || "";
  return <SectionTabs label="Health" tabs={HEALTH_TABS} activeId={resolveHealthTab(pathname)} />;
}
