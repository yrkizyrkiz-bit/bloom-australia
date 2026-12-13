import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AppSessionProviders } from "@/components/AppSessionProviders";
import { parseSidebarCookie, SIDEBAR_COOKIE } from "@/lib/portal/sidebar-preference";
import { privateSurfaceMetadata } from "@/lib/seo/site";
import { isWearablesConfigured } from "@/lib/wearables/config";
import DashboardLayoutClient from "./DashboardLayoutClient";

export const metadata: Metadata = privateSurfaceMetadata("Member Portal | Sanative");

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Draw the sidebar at the width this device last used, so the page does not
  // shift once the browser takes over. These pages already read the session
  // cookie on every request, so this adds no extra work.
  const cookieStore = await cookies();
  const initialSidebarCollapsed = parseSidebarCookie(cookieStore.get(SIDEBAR_COOKIE)?.value);

  return (
    <AppSessionProviders>
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#fdfbf7] via-white to-[#f0f7f4]">
            <p className="text-[#5c7a52] text-sm">Loading your health data...</p>
          </div>
        }
      >
        <DashboardLayoutClient
          initialSidebarCollapsed={initialSidebarCollapsed}
          wearablesEnabled={isWearablesConfigured()}
        >
          {children}
        </DashboardLayoutClient>
      </Suspense>
    </AppSessionProviders>
  );
}
