"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PrePaymentConsentCheckbox } from "@/components/legal/PrePaymentConsentCheckbox";
import { PortalPaymentForm } from "@/components/portal/PortalPaymentForm";
import { useAuth } from "@/contexts/AuthContext";
import { ensurePrePaymentConsentRecorded } from "@/lib/legal/ensure-pre-payment-consent";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { formatServicePrice, quoteServices } from "@/lib/portal/service-catalogue";
import { serviceIdsIncludeDexa } from "@/lib/dexa/fulfilment-shared";
import { serviceIdsIncludeVo2 } from "@/lib/vo2/fulfilment-shared";

type PlanService = { id: string; name: string; priceLabel: string; paid: boolean };

/** Pay for the unpaid ticked services on the published action plan. */
export function ActionPlanPurchase({
  services,
  serviceIds,
  totalLabel,
  title = "Action plan",
  tagline = null,
}: {
  services: PlanService[];
  serviceIds: string[];
  totalLabel: string | null;
  /** The plan's name for this member. */
  title?: string;
  tagline?: string | null;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const unpaidServices = services.filter((service) => !service.paid);
  const unpaidIds = unpaidServices.map((service) => service.id);
  const planKey = `${serviceIds.join(",")}|${unpaidIds.join(",")}`;
  const [selectedIds, setSelectedIds] = useState<string[]>(unpaidIds);
  const [consentChecked, setConsentChecked] = useState(false);
  const [savedCard, setSavedCard] = useState<{ brand: string; last4: string } | null>(null);
  const [cardReady, setCardReady] = useState(false);
  const [charging, setCharging] = useState(false);
  const [paid, setPaid] = useState(unpaidIds.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<{ clientSecret: string; paymentIntentId: string } | null>(null);

  useEffect(() => {
    setSelectedIds(unpaidIds);
    setPaid(unpaidIds.length === 0);
    setChallenge(null);
    // unpaidIds is derived from planKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/portal/checkout/saved-card", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as {
          card?: { brand: string; last4: string } | null;
        };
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

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedQuote = quoteServices(selectedIds);
  const selectedTotalLabel = selectedQuote ? formatServicePrice(selectedQuote.amountAud) : null;
  const payTotalLabel = selectedTotalLabel ?? (selectedIds.length === unpaidIds.length ? totalLabel : null);
  const allPaid = unpaidIds.length === 0 || paid;

  function toggleService(id: string, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return unpaidIds.filter((serviceId) => next.has(serviceId));
    });
  }

  async function afterPaid(ids: string[]) {
    setPaid(true);
    if (serviceIdsIncludeDexa(ids)) {
      router.push(MEMBER_ROUTES.dexaBook);
      return;
    }
    if (serviceIdsIncludeVo2(ids)) {
      router.push(MEMBER_ROUTES.vo2Book);
      return;
    }
    router.refresh();
  }

  async function purchasePlan() {
    if (charging || allPaid || !payTotalLabel || selectedIds.length === 0) return;
    setCharging(true);
    setError(null);
    try {
      const consent = await ensurePrePaymentConsentRecorded({
        consentChecked,
        sourcePage: MEMBER_ROUTES.journey,
        email: user?.email,
        userId: user?.id,
      });
      if (!consent.ok) throw new Error(consent.error);
      const response = await fetch("/api/portal/checkout/service", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceIds: selectedIds, consentRecordId: consent.consentRecordId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Could not complete the purchase");
      if (data.needsAuthentication && data.clientSecret && data.paymentIntentId) {
        setChallenge({ clientSecret: data.clientSecret, paymentIntentId: data.paymentIntentId });
        return;
      }
      await afterPaid(selectedIds);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the purchase");
    } finally {
      setCharging(false);
    }
  }

  const cardLine = allPaid
    ? "Paid. These services are on your Health Journey."
    : savedCard
      ? `Card on file: ${savedCard.brand ? savedCard.brand.charAt(0).toUpperCase() + savedCard.brand.slice(1) : "Card"} ending ${savedCard.last4}`
      : cardReady
        ? "Add a card in Billing before paying for this plan."
        : "Checking the card saved with your membership.";

  return (
    <div id="action-plan" className="scroll-mt-24 rounded-xl border border-border bg-card p-5">
      <h2 className="font-serif text-xl text-foreground">{title}</h2>
      {tagline ? <p className="mt-1 text-sm font-medium text-foreground">{tagline}</p> : null}
      <p className="mt-1 text-sm text-muted-foreground">
        {allPaid
          ? "These services are paid. Open them on your Health Journey."
          : "Untick any service you do not want, then pay for the selected services. Payment does not create clinical advice."}
      </p>
      <ul className="mt-4 divide-y divide-border">
        {services.map((service) => {
          const checked = service.paid || selectedSet.has(service.id);
          const checkboxId = `action-plan-${service.id}`;
          return (
            <li key={service.id} className="flex items-center gap-3 py-3">
              {service.paid ? (
                <span className="w-4 text-center text-sm font-medium text-foreground" aria-hidden>
                  ✓
                </span>
              ) : (
                <Checkbox
                  id={checkboxId}
                  checked={checked}
                  disabled={allPaid || charging}
                  onCheckedChange={(value) => toggleService(service.id, value === true)}
                  aria-label={service.name}
                />
              )}
              <label htmlFor={service.paid ? undefined : checkboxId} className="min-w-0 flex-1 cursor-pointer">
                <p className="font-medium text-foreground">{service.name}</p>
                <p className="text-sm text-muted-foreground">{service.paid ? "Paid" : service.priceLabel}</p>
              </label>
            </li>
          );
        })}
      </ul>
      {challenge ? (
        <div className="mt-4">
          <p className="mb-3 text-sm text-muted-foreground">
            Your bank needs you to confirm the card saved with your membership.
          </p>
          <PortalPaymentForm
            clientSecret={challenge.clientSecret}
            paymentIntentId={challenge.paymentIntentId}
            amountLabel={payTotalLabel ?? ""}
            submitLabel="Confirm payment"
            userId={user?.id}
            customerEmail={user?.email}
            returnUrl={
              typeof window === "undefined"
                ? MEMBER_ROUTES.journey
                : `${window.location.origin}${MEMBER_ROUTES.journey}`
            }
            onConfirmed={async (result) => {
              const consent = await ensurePrePaymentConsentRecorded({
                consentChecked: true,
                sourcePage: MEMBER_ROUTES.journey,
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
              await afterPaid(selectedIds);
            }}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-foreground">{cardLine}</p>
          {!allPaid && cardReady && !savedCard ? (
            <button
              type="button"
              className="text-sm font-medium text-primary underline"
              onClick={() => router.push(MEMBER_ROUTES.billing)}
            >
              Open Billing
            </button>
          ) : null}
          {allPaid || !payTotalLabel ? null : (
            <PrePaymentConsentCheckbox
              id="journey-plan-consent"
              checked={consentChecked}
              onCheckedChange={setConsentChecked}
            />
          )}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {!allPaid && selectedIds.length === 0 ? (
            <p className="text-sm text-muted-foreground">Select at least one service to pay.</p>
          ) : null}
          {allPaid ? null : payTotalLabel ? (
            <Button
              type="button"
              className="h-12 w-full rounded-[14px]"
              disabled={charging || !consentChecked || !savedCard}
              onClick={() => void purchasePlan()}
            >
              {charging ? <Loader2 className="h-4 w-4 animate-spin" /> : `Pay for the plan ${payTotalLabel}`}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
