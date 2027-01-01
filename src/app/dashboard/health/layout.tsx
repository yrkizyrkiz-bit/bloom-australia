import { DiscoverHeader } from "@/components/portal/health/DiscoverHeader";
import { HealthTabs } from "@/components/portal/shell/HealthTabs";

/** Health: one area with tabs for biomarkers, organs and trends. */
export default function HealthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <HealthTabs />
      <DiscoverHeader />
      {children}
    </div>
  );
}
