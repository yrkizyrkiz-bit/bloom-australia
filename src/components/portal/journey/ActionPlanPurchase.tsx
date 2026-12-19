"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrePaymentConsentCheckbox } from "@/components/legal/PrePaymentConsentCheckbox";
import { PortalPaymentForm } from "@/components/portal/PortalPaymentForm";
import { useAuth } from "@/contexts/AuthContext";
import { ensurePrePaymentConsentRecorded } from "@/lib/legal/ensure-pre-payment-consent";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { servicePath } from "@/lib/portal/service-catalogue";
import { serviceIdsIncludeDexa } from "@/lib/dexa/fulfilment-shared";
import { serviceIdsIncludeVo2 } from "@/lib/vo2/fulfilment-shared";

type PlanService = { id: string; name: string; priceLabel: string };

/** Pay for one published service, or for every service on the action plan. */
export function ActionPlanPurchase({
  services,
  serviceIds,
  totalLabel,
}: {
  services: PlanService[];
  serviceIds: string[];
  totalLabel: string | null;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [consentChecked, setConsentChecked] = useState(false);
  const [savedCard, setSavedCard] = useState<{ brand: string; last4: string } | null>(null);
  const [cardReady, setCardReady] = useState(false);
  const [charging, setCharging] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<{ clientSecret: string; paymentIntentId: string } | null>(null);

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

  async function purchasePlan() {
    if (charging || paid || !totalLabel) return;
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
        body: JSON.stringify({ serviceIds, consentRecordId: consent.consentRecordId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Could not complete the purchase");
      if (data.needsAuthentication && data.clientSecret && data.paymentIntentId) {
        setChallenge({ clientSecret: data.clientSecret, paymentIntentId: data.paymentIntentId });
        return;
      }
      setPaid(true);
      if (serviceIdsIncludeDexa(serviceIds)) {
        router.push(MEMBER_ROUTES.dexaBook);
        return;
      }
      if (serviceIdsIncludeVo2(serviceIds)) {
        router.push(MEMBER_ROUTES.vo2Book);
        return;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the purchase");
    } finally {
      setCharging(false);
    }
  }

  const cardLine = paid
    ? "Paid. Your care team will arrange these services."
    : savedCard
      ? `Card on file: ${savedCard.brand ? savedCard.brand.charAt(0).toUpperCase() + savedCard.brand.slice(1) : "Card"} ending ${savedCard.last4}`
      : cardReady
        ? "Add a card in Billing before paying for this plan."
        : "Checking the card saved with your membership.";

  return (
    <div id="action-plan" className="rounded-xl border border-border bg-card p-5">
      <h2 className="font-serif text-xl text-foreground">Action plan</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Purchase one service, or pay for every service on this plan. Payment does not create clinical advice.
      </p>
      <ul className="mt-4 divide-y divide-border">
        {services.map((service) => (
          <li key={service.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium text-foreground">{service.name}</p>
              <p className="text-sm text-muted-foreground">{service.priceLabel}</p>
            </div>
            <Link href={servicePath(service.id)} className="shrink-0 text-sm font-medium text-primary">
              Purchase
            </Link>
          </li>
        ))}
      </ul>
      {challenge ? (
        <div className="mt-4">
          <p className="mb-3 text-sm text-muted-foreground">
            Your bank needs you to confirm the card saved with your membership.
          </p>
          <PortalPaymentForm
            clientSecret={challenge.clientSecret}
            paymentIntentId={challenge.paymentIntentId}
            amountLabel={totalLabel ?? ""}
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
              setPaid(true);
              if (serviceIdsIncludeDexa(serviceIds)) {
                router.push(MEMBER_ROUTES.dexaBook);
              } else if (serviceIdsIncludeVo2(serviceIds)) {
                router.push(MEMBER_ROUTES.vo2Book);
              }
            }}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-foreground">{cardLine}</p>
          {!paid && cardReady && !savedCard ? (
            <button
              type="button"
              className="text-sm font-medium text-primary underline"
              onClick={() => router.push(MEMBER_ROUTES.billing)}
            >
              Open Billing
            </button>
          ) : null}
          {paid || !totalLabel ? null : (
            <PrePaymentConsentCheckbox
              id="journey-plan-consent"
              checked={consentChecked}
              onCheckedChange={setConsentChecked}
            />
          )}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {totalLabel ? (
            <Button
              type="button"
              className="h-12 w-full rounded-[14px]"
              disabled={paid || charging || !consentChecked || !savedCard}
              onClick={() => void purchasePlan()}
            >
              {charging ? <Loader2 className="h-4 w-4 animate-spin" /> : paid ? "Paid" : `Pay for the plan ${totalLabel}`}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
