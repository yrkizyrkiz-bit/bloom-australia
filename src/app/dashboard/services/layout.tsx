"use client";

import { ServiceCatalogue } from "@/components/portal/services/ServiceCatalogue";

/**
 * The catalogue lives in the layout so the list stays mounted, and keeps its
 * scroll position, when a service panel changes the URL.
 */
export default function ServicesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl">
      <ServiceCatalogue />
      {children}
    </div>
  );
}
