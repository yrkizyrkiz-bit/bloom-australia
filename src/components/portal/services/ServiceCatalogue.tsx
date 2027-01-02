"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Activity, Bone, HeartPulse, Search, Stethoscope } from "lucide-react";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  HEALTH_CHECK_SERVICE_ID,
  SERVICE_CATALOGUE,
  SERVICE_FILTERS,
  filterServices,
  formatServicePrice,
  serviceById,
  serviceIdFromPath,
  servicePath,
  servicePriceAud,
  serviceSavingAud,
  type ServiceFilter,
  type ServiceOffering,
} from "@/lib/portal/service-catalogue";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalContext } from "@/hooks/usePortalContext";
import { usePortalHome } from "@/hooks/usePortalHome";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import { PlanCards } from "@/components/portal/clinic/PlanCards";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/utils";
import { CatalogueIcon, CatalogueRow } from "@/components/portal/services/CatalogueRow";
import { MembershipRows } from "@/components/portal/services/MembershipRows";
import { PastPurchasesTable } from "@/components/portal/services/PastPurchasesTable";
import { ServicePanel } from "@/components/portal/services/ServicePanel";
import type { HealthCheckMembershipStatus } from "@/lib/portal/health-check-membership-shared";

export function ServiceCatalogue() {
  const pathname = usePathname();
  const router = useRouter();
  const pendingScroll = useRef<number | null>(null);
  const [category, setCategory] = useState<ServiceFilter>("all");
  const [query, setQuery] = useState("");
  const { data: portal } = usePortalContext();
  const virginActiveMember = Boolean(portal?.virginActiveMember);
  const openId = serviceIdFromPath(pathname);
  const openService = serviceById(openId);
  // Loop layout: the three packages are shown as "Your plan" above the list, so the list holds single services.
  const loopLayout = useLoopLayout();
  const { data: home } = usePortalHome();
  const showPlanCards = loopLayout && Boolean(portal) && hasPortalFeature(portal, "biomarkerResults") && Boolean(home);
  const visible = filterServices(SERVICE_CATALOGUE, category, query).filter(
    (service) => !(showPlanCards && service.category === "packages")
  );
  const { data: healthCheckStatus, isLoading: healthCheckStatusLoading } = useApi<{
    status: HealthCheckMembershipStatus;
  }>("/api/portal/health-check/status");

  useLayoutEffect(() => {
    if (pendingScroll.current == null) return;
    const y = pendingScroll.current;
    pendingScroll.current = null;
    window.scrollTo(0, y);
  }, [pathname]);

  function rememberScroll() {
    pendingScroll.current = window.scrollY;
  }

  function closePanel() {
    pendingScroll.current = window.scrollY;
    router.push(MEMBER_ROUTES.services, { scroll: false });
  }

  return (
    <section aria-labelledby="services-heading">
      <h1 id="services-heading" className="font-serif text-2xl text-[#2c3628] sm:text-3xl">
        The Clinic
      </h1>
      <p className="mt-2 text-[#5c7a52]">Health packages, consults, scans, nutrition sessions and membership programs.</p>

      {showPlanCards ? (
        <>
          <PlanCards
            currentTier={home?.loop?.planTier ?? null}
            virginActiveMember={virginActiveMember}
            onRememberScroll={rememberScroll}
          />
          <h2 className="mt-8 font-serif text-xl text-foreground">Or add one service</h2>
        </>
      ) : null}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter services">
          {SERVICE_FILTERS.filter((filter) => !(showPlanCards && filter.id === "packages")).map((filter) => {
            const active = filter.id === category;
            return (
              <button
                key={filter.id}
                type="button"
                aria-pressed={active}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-accent"
                )}
                onClick={() => setCategory(filter.id)}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
        <label className="relative sm:ml-auto">
          <span className="sr-only">Search services</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            className="h-10 w-full rounded-full border border-border bg-card pl-9 pr-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-56"
          />
        </label>
      </div>

      {visible.length > 0 ? (
        <ul className="mt-6 space-y-4">
          {visible.map((service) => (
            <ServiceCard
              key={service.id}
              service={service}
              virginActiveMember={virginActiveMember}
              onRememberScroll={rememberScroll}
              actionLabel={
                service.id === HEALTH_CHECK_SERVICE_ID
                  ? healthCheckStatusLoading
                    ? "Checking"
                    : healthCheckStatus?.status?.actionLabel ?? "Purchase"
                  : "Purchase"
              }
            />
          ))}
        </ul>
      ) : null}

      {category === "all" ? (
        <MembershipRows query={query} servicesEmpty={visible.length === 0} />
      ) : visible.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">No services match that search.</p>
      ) : null}

      <PastPurchasesTable />

      {openService ? (
        <ServicePanel
          service={openService}
          virginActiveMember={virginActiveMember}
          healthCheckStatus={healthCheckStatus?.status ?? null}
          onClose={closePanel}
        />
      ) : null}
    </section>
  );
}

function servicePlaceholderIcon(id: string) {
  if (id === "dexa-scan") return Bone;
  if (id === "vo2-max") return Activity;
  if (id === "health-check" || id === "sanative-360" || id === "sanative-360-plus") return HeartPulse;
  return Stethoscope;
}

function cataloguePriceLabel(service: ServiceOffering, virginActiveMember: boolean): string {
  const price = formatServicePrice(servicePriceAud(service, virginActiveMember));
  const saving = serviceSavingAud(service);
  if (virginActiveMember && saving) {
    return `${price} Virgin Active · Save ${formatServicePrice(saving)}`;
  }
  if (saving) {
    return `${price} · Virgin Active ${formatServicePrice(service.virginActivePriceAud ?? 0)}`;
  }
  return price;
}

function ServiceCard({
  service,
  virginActiveMember,
  onRememberScroll,
  actionLabel = "Purchase",
}: {
  service: ServiceOffering;
  virginActiveMember: boolean;
  onRememberScroll: () => void;
  actionLabel?: string;
}) {
  return (
    <CatalogueRow
      href={servicePath(service.id)}
      scroll={false}
      onNavigate={onRememberScroll}
      media={
        service.image ? (
          <img
            src={service.image.src}
            alt={service.image.alt}
            width={192}
            height={192}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          <CatalogueIcon icon={servicePlaceholderIcon(service.id)} />
        )
      }
      title={service.name}
      description={service.cardDescription}
      tag={service.categoryLabel}
      price={cataloguePriceLabel(service, virginActiveMember)}
      action={actionLabel}
    />
  );
}
