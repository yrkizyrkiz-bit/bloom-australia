"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, Bone, ChevronLeft, ChevronRight, Download, HeartPulse, Loader2, Sparkles, Stethoscope, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrePaymentConsentCheckbox } from "@/components/legal/PrePaymentConsentCheckbox";
import { PortalPaymentForm } from "@/components/portal/PortalPaymentForm";
import { useAuth } from "@/contexts/AuthContext";
import { useApi } from "@/hooks/useApi";
import { ensurePrePaymentConsentRecorded } from "@/lib/legal/ensure-pre-payment-consent";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";
import type { HealthCheckRecordStatus } from "@/lib/health-check/fulfilment-shared";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  RESOURCE_ROW_COUNT,
  assistantLabel,
  formatServicePrice,
  resourceOverflow,
  servicePriceAud,
  serviceSavingAud,
  stepZoom,
  type ServiceOffering,
  type ServiceResource,
} from "@/lib/portal/service-catalogue";
import type { HealthCheckMembershipStatus } from "@/lib/portal/health-check-membership-shared";
import type { PlanPurchaseQuoteView } from "@/lib/portal/plan-upgrade";
import { cn } from "@/lib/utils";

function paidServiceHref(serviceId: string): string {
  if (serviceId === "dexa-scan") return MEMBER_ROUTES.dexaBook;
  if (serviceId === "vo2-max") return MEMBER_ROUTES.vo2Book;
  if (serviceId === "health-check") return MEMBER_ROUTES.healthCheckRecord;
  if (serviceId === "sanative-360" || serviceId === "sanative-360-plus") {
    return MEMBER_ROUTES.overview;
  }
  return MEMBER_ROUTES.services;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => {
    if (node.closest("[inert]")) return false;
    return node.getClientRects().length > 0;
  });
}

function ServiceImage({
  service,
  className,
}: {
  service: ServiceOffering;
  className: string;
}) {
  const Icon =
    service.id === "dexa-scan"
      ? Bone
      : service.id === "vo2-max"
        ? Activity
        : service.id === "health-check" || service.id === "sanative-360" || service.id === "sanative-360-plus"
          ? HeartPulse
          : Stethoscope;
  if (!service.image) {
    return (
      <div className={cn("flex items-center justify-center bg-[#e6ebe3]", className)} aria-hidden>
        <Icon className="h-12 w-12 text-[#5c7a52]" />
      </div>
    );
  }
  return (
    <span className={cn("relative block overflow-hidden", className)}>
      <img
        src={service.image.src}
        alt={service.image.alt}
        width={800}
        height={800}
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
    </span>
  );
}

export function ServicePanel({
  service,
  virginActiveMember = false,
  healthCheckStatus = null,
  onClose,
}: {
  service: ServiceOffering;
  virginActiveMember?: boolean;
  healthCheckStatus?: HealthCheckMembershipStatus | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [entered, setEntered] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [savedCard, setSavedCard] = useState<{ brand: string; last4: string } | null>(null);
  const [cardReady, setCardReady] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [charging, setCharging] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<{ clientSecret: string; paymentIntentId: string } | null>(null);
  // Sanative 360 and 360 plus are priced by the server: a member who already holds a lower package pays the difference.
  const isPlanPackage = service.id === "sanative-360" || service.id === "sanative-360-plus";
  const {
    data: planQuoteData,
    isLoading: planQuoteLoading,
    error: planQuoteError,
  } = useApi<{ quote: PlanPurchaseQuoteView }>(
    isPlanPackage ? `/api/portal/checkout/plan-quote?serviceId=${service.id}` : null
  );
  const planQuote = isPlanPackage ? (planQuoteData?.quote ?? null) : null;
  const planQuotePending = isPlanPackage && !planQuote && planQuoteLoading;
  const planQuoteFailed = isPlanPackage && !planQuote && !planQuoteLoading && Boolean(planQuoteError);
  const priceLabel = planQuote
    ? planQuote.priceLabel
    : formatServicePrice(servicePriceAud(service, virginActiveMember));
  const savingAud = serviceSavingAud(service);
  const { data: dexaFulfilment, isLoading: dexaFulfilmentLoading } = useApi<{ status: DexaFulfilmentStatus }>(
    service.id === "dexa-scan" ? "/api/portal/dexa/fulfilment" : null
  );
  const dexaStatusPending = service.id === "dexa-scan" && dexaFulfilmentLoading && !dexaFulfilment;
  const dexaInProgress =
    service.id === "dexa-scan" &&
    Boolean(dexaFulfilment?.status?.purchased || paid) &&
    !dexaFulfilment?.status?.reportReady;
  const { data: vo2Fulfilment, isLoading: vo2FulfilmentLoading } = useApi<{ status: Vo2FulfilmentStatus }>(
    service.id === "vo2-max" ? "/api/portal/vo2/fulfilment" : null
  );
  const { data: loadedHealthCheck, isLoading: healthCheckStatusLoading } = useApi<{
    status: HealthCheckMembershipStatus;
  }>(service.id === "health-check" && !healthCheckStatus ? "/api/portal/health-check/status" : null);
  const { data: healthCheckFulfilment, isLoading: healthCheckFulfilmentLoading } = useApi<{
    status: HealthCheckRecordStatus;
  }>(service.id === "health-check" ? "/api/portal/health-check/fulfilment" : null);
  const healthCheckRecordPending =
    service.id === "health-check" && healthCheckFulfilmentLoading && !healthCheckFulfilment;
  const healthCheckInProgress =
    service.id === "health-check" &&
    Boolean(healthCheckFulfilment?.status?.purchased || paid) &&
    !healthCheckFulfilment?.status?.doctorReportReady;
  const resolvedHealthCheck = healthCheckStatus ?? loadedHealthCheck?.status ?? null;
  const healthCheckAction = service.id === "health-check" ? resolvedHealthCheck?.action ?? "purchase" : "purchase";
  const healthCheckActionLabel =
    service.id === "health-check"
      ? healthCheckStatusLoading && !resolvedHealthCheck
        ? "Checking"
        : resolvedHealthCheck?.actionLabel ?? "Purchase"
      : "Purchase";
  const vo2StatusPending = service.id === "vo2-max" && vo2FulfilmentLoading && !vo2Fulfilment;
  const vo2InProgress =
    service.id === "vo2-max" &&
    Boolean(vo2Fulfilment?.status?.purchased || paid) &&
    !vo2Fulfilment?.status?.reportReady;

  useEffect(() => {
    let cancelled = false;
    fetch("/api/portal/checkout/saved-card", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as { card?: { brand: string; last4: string } | null };
        if (!cancelled) setSavedCard(body.card ?? null);
      })
      .catch(() => {
        if (!cancelled) setSavedCard(null);
      })
      .finally(() => {
        if (!cancelled) setCardReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function purchase() {
    if (charging || paid) return;
    setCharging(true);
    setError(null);
    try {
      const consent = await ensurePrePaymentConsentRecorded({
        consentChecked,
        sourcePage: "/dashboard/services",
        email: user?.email,
        userId: user?.id,
      });
      if (!consent.ok) throw new Error(consent.error);
      const response = await fetch("/api/portal/checkout/service", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceIds: [service.id], consentRecordId: consent.consentRecordId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Could not complete the purchase");
      if (data.needsAuthentication && data.clientSecret && data.paymentIntentId) {
        setChallenge({ clientSecret: data.clientSecret, paymentIntentId: data.paymentIntentId });
        return;
      }
      setPaid(true);
      if (
        service.id === "dexa-scan" ||
        service.id === "vo2-max" ||
        service.id === "sanative-360" ||
        service.id === "sanative-360-plus"
      ) {
        router.push(paidServiceHref(service.id));
        return;
      }
      if (service.id === "health-check") {
        router.push(paidServiceHref(service.id));
        return;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the purchase");
    } finally {
      setCharging(false);
    }
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (viewerIndex !== null) {
        setViewerIndex(null);
        setZoom(1);
        return;
      }
      if (galleryOpen) {
        setGalleryOpen(false);
        return;
      }
      onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [galleryOpen, onClose, viewerIndex]);

  function trapTab(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || !overlayRef.current) return;
    const nodes = focusableIn(overlayRef.current);
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function openViewer(index: number) {
    setZoom(1);
    setViewerIndex(index);
  }

  const overflow = resourceOverflow(service.resources.length);
  const row = service.resources.slice(0, RESOURCE_ROW_COUNT);
  const viewing = viewerIndex !== null ? service.resources[viewerIndex] : null;

  return (
    <div ref={overlayRef} onKeyDown={trapTab}>
      <button
        type="button"
        className={cn(
          "fixed inset-0 z-50 bg-black/40 transition-opacity duration-300 motion-reduce:transition-none",
          entered ? "opacity-100" : "opacity-0"
        )}
        aria-label="Close service details"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        inert={galleryOpen ? true : undefined}
        className={cn(
          "fixed z-[51] flex flex-col bg-card shadow-xl transition-transform duration-300 ease-out motion-reduce:transition-none",
          "inset-0 md:inset-auto md:bottom-6 md:right-6 md:top-6 md:w-[544px] md:rounded-[20px]",
          entered ? "translate-x-0" : "translate-x-full"
        )}
      >
        <div
          className={cn(
            "flex shrink-0 items-center justify-between gap-3 px-6 py-4",
            scrolled && "border-b border-border"
          )}
        >
          <h2 id={titleId} className="text-lg font-semibold text-foreground">
            {service.name}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground hover:bg-accent"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          ref={bodyRef}
          className="min-h-0 flex-1 overflow-y-auto px-6 pb-6"
          onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
        >
          <ServiceImage
            service={service}
            className="h-64 w-full rounded-[14px]"
          />
          <p className="mt-5 text-xl font-semibold leading-snug text-foreground">{service.headline}</p>
          <div className="mt-3 space-y-1">
            <p className="text-lg font-semibold text-foreground">{planQuotePending ? "Checking your price" : priceLabel}</p>
            {planQuote?.explanation ? (
              <p className="text-sm text-muted-foreground">{planQuote.explanation}</p>
            ) : savingAud ? (
              <p className="text-sm text-muted-foreground">
                {virginActiveMember
                  ? `Virgin Active upfront price. Public price ${formatServicePrice(service.priceAud)}. Member saving ${formatServicePrice(savingAud)}.`
                  : `Public price. Virgin Active members pay ${formatServicePrice(service.virginActivePriceAud ?? 0)} upfront and save ${formatServicePrice(savingAud)}.`}
              </p>
            ) : null}
          </div>

          {service.showAssistantRow && (
            <Link
              href={MEMBER_ROUTES.careTeam}
              className="mt-4 flex items-center gap-3 rounded-xl bg-muted px-4 py-3 text-sm text-foreground hover:bg-accent"
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">{assistantLabel(service.name)}</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
            </Link>
          )}

          <p className="mt-5 text-base leading-relaxed text-foreground">{service.intro}</p>

          <div className="mt-6 space-y-6">
            {service.sections.map((section) => (
              <section key={section.label}>
                <h3 className="text-base font-semibold text-foreground">{section.label}</h3>
                <ul className="mt-2 space-y-2">
                  {section.bullets.map((bullet) => (
                    <li key={`${section.label}-${bullet.text}`} className="flex gap-2 text-base leading-relaxed">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-foreground" aria-hidden />
                      <span>
                        {bullet.lead ? <span className="font-semibold">{bullet.lead}: </span> : null}
                        {bullet.text}{" "}
                        {bullet.href && bullet.hrefLabel ? (
                          <Link href={bullet.href} className="font-medium text-primary underline underline-offset-2">
                            {bullet.hrefLabel}
                          </Link>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {service.note ? (
            <p className="mt-6 text-base leading-relaxed">
              <span className="font-semibold">Please note. </span>
              {service.note}
            </p>
          ) : null}

          {service.resources.length > 0 && (
            <section className="mt-8">
              <h3 className="text-base font-semibold">Additional Resources</h3>
              <div className="mt-3 flex items-start gap-3">
                {row.map((resource, index) => (
                  <ResourceTile
                    key={resource.src}
                    resource={resource}
                    onOpen={() => openViewer(index)}
                  />
                ))}
                {overflow > 0 && (
                  <button
                    type="button"
                    className="flex h-[88px] w-12 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-border text-xs"
                    onClick={() => setGalleryOpen(true)}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden />
                    <span>+{overflow} more</span>
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        {challenge ? (
          <div className="shrink-0 border-t border-border px-6 py-4">
            <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
              Your bank needs you to confirm the card saved with your membership.
            </p>
            <PortalPaymentForm
              clientSecret={challenge.clientSecret}
              paymentIntentId={challenge.paymentIntentId}
              amountLabel={priceLabel}
              submitLabel="Confirm payment"
              userId={user?.id}
              customerEmail={user?.email}
              returnUrl={
                typeof window === "undefined"
                  ? paidServiceHref(service.id)
                  : `${window.location.origin}${paidServiceHref(service.id)}`
              }
              onConfirmed={async (result) => {
                const consent = await ensurePrePaymentConsentRecorded({
                  consentChecked: true,
                  sourcePage: "/dashboard/services",
                  email: user?.email,
                  userId: user?.id,
                });
                if (!consent.ok) throw new Error(consent.error);
                const response = await fetch("/api/portal/checkout/service", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    paymentIntentId: result.paymentIntentId ?? challenge.paymentIntentId,
                    consentRecordId: consent.consentRecordId,
                  }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data?.error || "Could not confirm payment");
                setChallenge(null);
                setPaid(true);
                router.push(paidServiceHref(service.id));
              }}
            />
          </div>
        ) : dexaStatusPending || vo2StatusPending || healthCheckRecordPending ? (
          <div className="shrink-0 space-y-3 border-t border-border px-6 py-4">
            <p className="text-sm text-muted-foreground">
              {vo2StatusPending
                ? "Checking your VO2 purchase…"
                : healthCheckRecordPending
                  ? "Checking your Health Check…"
                  : "Checking your DEXA purchase…"}
            </p>
          </div>
        ) : healthCheckInProgress ? (
          <div className="shrink-0 space-y-3 border-t border-border px-6 py-4">
            <p className="text-sm text-foreground">
              {paid
                ? "Paid. Opening your Health Check record…"
                : healthCheckFulfilment?.status?.resultsReady
                  ? "Your results are on file. Open the record for progress and the doctor report."
                  : "You have a Sanative Health Check in progress. Open your record."}
            </p>
            {paid ? null : (
              <Button asChild className="h-14 w-full rounded-[14px] text-base">
                <Link href={healthCheckFulfilment?.status?.recordHref || MEMBER_ROUTES.healthCheckRecord}>
                  Health Check record
                </Link>
              </Button>
            )}
          </div>
        ) : vo2InProgress ? (
          <div className="shrink-0 space-y-3 border-t border-border px-6 py-4">
            <p className="text-sm text-foreground">
              {paid
                ? "Paid. Opening your assessment booking…"
                : vo2Fulfilment?.status?.assessmentCompleted
                  ? "Your assessment is on file. Open the record for progress."
                  : "You have a VO2 Max & Physical Assessment in progress. Open your booking record."}
            </p>
            {paid ? null : (
              <Button asChild className="h-14 w-full rounded-[14px] text-base">
                <Link href={vo2Fulfilment?.status?.bookHref || MEMBER_ROUTES.vo2Book}>Booking details</Link>
              </Button>
            )}
          </div>
        ) : dexaInProgress ? (
          <div className="shrink-0 space-y-3 border-t border-border px-6 py-4">
            <p className="text-sm text-foreground">
              {paid
                ? "Paid. Opening your DEXA booking…"
                : dexaFulfilment?.status?.scanCompleted
                  ? "Your scan is on file. Open the record for your referral and progress."
                  : "You have a DEXA scan in progress. Open your booking record for the referral."}
            </p>
            {paid ? null : (
              <Button asChild className="h-14 w-full rounded-[14px] text-base">
                <Link href={dexaFulfilment?.status?.bookHref || MEMBER_ROUTES.dexaBook}>Booking & referral</Link>
              </Button>
            )}
          </div>
        ) : (
          <div className="shrink-0 space-y-3 border-t border-border px-6 py-4">
            <p className="text-sm text-foreground">
              {paid
                ? service.id === "dexa-scan"
                  ? "Paid. Opening your DEXA booking…"
                  : service.id === "vo2-max"
                    ? "Paid. Opening your assessment booking…"
                    : service.id === "sanative-360" || service.id === "sanative-360-plus"
                      ? "Paid. Opening your next steps…"
                      : service.id === "health-check"
                        ? "Paid. Opening your Health Check record…"
                        : "Paid. Your care team will arrange this."
                : savedCard
                  ? `Card on file: ${savedCard.brand ? savedCard.brand.charAt(0).toUpperCase() + savedCard.brand.slice(1) : "Card"} ending ${savedCard.last4}`
                  : cardReady
                    ? "Add a card in Billing before purchasing this service."
                    : "Checking the card saved with your membership."}
            </p>
            {!paid && cardReady && !savedCard ? (
              <button type="button" className="text-sm font-medium text-primary underline" onClick={() => router.push(MEMBER_ROUTES.billing)}>
                Open Billing
              </button>
            ) : null}
            {paid ? null : <PrePaymentConsentCheckbox checked={consentChecked} onCheckedChange={setConsentChecked} />}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            {planQuoteFailed ? (
              <p className="text-sm text-destructive">
                We could not work out your price for this package. Please try again, or message your care team.
              </p>
            ) : null}
            <Button
              type="button"
              className="h-14 w-full rounded-[14px] text-base"
              disabled={
                paid ||
                charging ||
                !consentChecked ||
                !savedCard ||
                (isPlanPackage && !planQuote) ||
                (service.id === "health-check" && !resolvedHealthCheck)
              }
              onClick={() => void purchase()}
            >
              {charging ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : paid ? (
                "Paid"
              ) : (
                planQuotePending ? "Checking" : `${planQuote ? planQuote.actionLabel : healthCheckActionLabel} ${priceLabel}`
              )}
            </Button>
            <p className="text-center text-xs leading-relaxed text-muted-foreground">
              {paid
                ? "A receipt is on your billing page."
                : `This charges ${priceLabel} to the card saved with your membership.`}
            </p>
          </div>
        )}
      </div>

      {galleryOpen && (
        <ResourceGallery
          serviceName={service.name}
          resources={service.resources}
          onClose={() => setGalleryOpen(false)}
          onOpen={openViewer}
        />
      )}
      {viewing && viewerIndex !== null && (
        <ResourceViewer
          resource={viewing}
          zoom={zoom}
          onZoom={(direction) => setZoom((current) => stepZoom(current, direction))}
          onBack={() => {
            setViewerIndex(null);
            setZoom(1);
          }}
          onClose={() => {
            setViewerIndex(null);
            setGalleryOpen(false);
            setZoom(1);
          }}
        />
      )}
    </div>
  );
}

function ResourceTile({
  resource,
  onOpen,
  large = false,
}: {
  resource: ServiceResource;
  onOpen: () => void;
  large?: boolean;
}) {
  return (
    <button type="button" className="min-w-0 flex-1 text-left" onClick={onOpen}>
      <img
        src={resource.src}
        alt=""
        className={cn(
          "w-full rounded-[14px] object-cover object-center",
          large ? "h-[165px]" : "h-[88px]"
        )}
      />
      <span className="mt-1 block text-xs text-muted-foreground">{resource.title}</span>
    </button>
  );
}

function ResourceGallery({
  serviceName,
  resources,
  onClose,
  onOpen,
}: {
  serviceName: string;
  resources: ServiceResource[];
  onClose: () => void;
  onOpen: (index: number) => void;
}) {
  const titleId = useId();
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6">
      <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close gallery" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-[61] max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-[20px] bg-card p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-lg font-semibold">
              {serviceName} — Learn more
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {resources.length} {resources.length === 1 ? "resource" : "resources"}
            </p>
          </div>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {resources.map((resource, index) => (
            <ResourceTile key={resource.src} resource={resource} large onOpen={() => onOpen(index)} />
          ))}
        </div>
      </div>
    </div>
  );
}

function ResourceViewer({
  resource,
  zoom,
  onZoom,
  onBack,
  onClose,
}: {
  resource: ServiceResource;
  zoom: number;
  onZoom: (direction: "in" | "out") => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border"
            aria-label="Back"
            onClick={onBack}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h2 id={titleId} className="truncate text-base font-semibold">
            {resource.title}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border"
            aria-label="Zoom out"
            onClick={() => onZoom("out")}
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border"
            aria-label="Zoom in"
            onClick={() => onZoom("in")}
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <a
            href={resource.src}
            download
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border"
            aria-label="Download"
          >
            <Download className="h-4 w-4" />
          </a>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <img
          src={resource.src}
          alt={resource.alt}
          style={{ transform: `scale(${zoom})` }}
          className="max-h-full max-w-full object-contain"
        />
      </div>
      {resource.notForDiagnosticUse ? (
        <p className="border-t border-border px-4 py-3 text-center text-sm text-muted-foreground">
          Images not for diagnostic use
        </p>
      ) : null}
    </div>
  );
}
