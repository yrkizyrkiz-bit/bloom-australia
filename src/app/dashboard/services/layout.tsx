"use client";

import { usePathname } from "next/navigation";
import { ServiceCatalogue } from "@/components/portal/services/ServiceCatalogue";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";

/**
 * The catalogue lives in the layout so the list stays mounted, and keeps its
 * scroll position, when a service panel changes the URL. Booking screens
 * under Services replace the catalogue.
 */
export default function ServicesLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const bookingScreen =
    pathname === MEMBER_ROUTES.dexaBook ||
    pathname.startsWith(`${MEMBER_ROUTES.dexaBook}/`) ||
    pathname === MEMBER_ROUTES.vo2Book ||
    pathname.startsWith(`${MEMBER_ROUTES.vo2Book}/`) ||
    pathname === MEMBER_ROUTES.healthCheckRecord ||
    pathname.startsWith(`${MEMBER_ROUTES.healthCheckRecord}/`);

  return (
    <div className="mx-auto max-w-5xl">
      {bookingScreen ? children : (
        <>
          <ServiceCatalogue />
          {children}
        </>
      )}
    </div>
  );
}
