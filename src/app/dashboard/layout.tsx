import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AppSessionProviders } from "@/components/AppSessionProviders";
import { parseSidebarCookie, SIDEBAR_COOKIE } from "@/lib/portal/sidebar-preference";
import { PORTAL_STYLE_COOKIE } from "@/lib/portal/overview-style";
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
  const portalStyle = cookieStore.get(PORTAL_STYLE_COOKIE)?.value === "dark" ? "dark" : "light";

  return (
    <AppSessionProviders>
      <script
        dangerouslySetInnerHTML={{
          __html: `(function(){try{var style=${JSON.stringify(portalStyle)};var hasCookie=/(?:^|; )sanative_portal_style=/.test(document.cookie);if(!hasCookie){for(var i=0;i<localStorage.length;i++){var key=localStorage.key(i);if(key&&key.indexOf("sanative.portal.overview-style")===0&&localStorage.getItem(key)==="dark"){style="dark";break;}}}if(style==="dark")document.documentElement.dataset.portalStyle="dark";else delete document.documentElement.dataset.portalStyle;}catch(e){}})();`,
        }}
      />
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
