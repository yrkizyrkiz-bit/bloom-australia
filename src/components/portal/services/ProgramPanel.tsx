"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrePaymentConsentCheckbox } from "@/components/legal/PrePaymentConsentCheckbox";
import { PortalPaymentForm } from "@/components/portal/PortalPaymentForm";
import { useAuth } from "@/contexts/AuthContext";
import { ensurePrePaymentConsentRecorded } from "@/lib/legal/ensure-pre-payment-consent";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { getProgramOffer } from "@/lib/programs/offers";
import type { DashboardProgramCard } from "@/lib/programs/catalog";
import { cn } from "@/lib/utils";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type SavedCard = { brand: string; last4: string };

type AuthChallenge = {
  clientSecret: string;
  paymentIntentId: string;
  dueTodayLabel: string;
  quizPath: string;
};

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => node.getClientRects().length > 0);
}

function ProgramIcon({ icon: Icon }: { icon: DashboardProgramCard["icon"] }) {
  return <Icon className="h-12 w-12 text-[#5c7a52]" />;
}

function cardLabel(card: SavedCard): string {
  const brand = card.brand ? card.brand.charAt(0).toUpperCase() + card.brand.slice(1) : "Card";
  return `${brand} ending ${card.last4}`;
}

export function ProgramPanel({
  card,
  onClose,
}: {
  card: DashboardProgramCard;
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
  const [consentChecked, setConsentChecked] = useState(false);
  const [charging, setCharging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [priceLabel, setPriceLabel] = useState(card.priceHint ?? "");
  const [recurringLabel, setRecurringLabel] = useState<string | null>(null);
  const [includedCare, setIncludedCare] = useState(false);
  const [pricingReady, setPricingReady] = useState(false);
  const [savedCard, setSavedCard] = useState<SavedCard | null>(null);
  const [cardReady, setCardReady] = useState(false);
  const [challenge, setChallenge] = useState<AuthChallenge | null>(null);

  const offer = getProgramOffer(card.key);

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
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/portal/program-pricing?programKey=${card.key}`)
      .then((response) => response.json())
      .then((data) => {
        if (cancelled) return;
        const term = (data.terms ?? []).find((item: { term?: string }) => item.term === "3m");
        if (term?.dueTodayLabel) setPriceLabel(term.dueTodayLabel);
        if (term?.recurringLabel) setRecurringLabel(term.recurringLabel);
        setIncludedCare(data.includedCare === true);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setPricingReady(true);
      });
    void fetch("/api/portal/checkout/saved-card")
      .then((response) => response.json())
      .then((data) => {
        if (cancelled) return;
        setSavedCard(data.card ?? null);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setCardReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [card.key]);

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

  async function purchase() {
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

      const response = await fetch("/api/portal/checkout/saved-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programKey: card.key,
          billingTerm: "3m",
          consentRecordId: consent.consentRecordId,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Could not complete the purchase");
      if (data.needsAuthentication && data.clientSecret && data.paymentIntentId) {
        setChallenge({
          clientSecret: data.clientSecret,
          paymentIntentId: data.paymentIntentId,
          dueTodayLabel: data.dueTodayLabel || priceLabel,
          quizPath: data.quizPath,
        });
        return;
      }
      if (data.quizPath) {
        router.push(data.quizPath);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the purchase");
    } finally {
      setCharging(false);
    }
  }

  const canPurchase =
    consentChecked && !charging && cardReady && pricingReady && (includedCare || Boolean(savedCard));
  const sections = [
    { label: "What it is", bullets: [card.tagline] },
    {
      label: "What's included",
      bullets: [offer.headline, "A doctor consultation is included"],
    },
    {
      label: "How it works",
      bullets: [
        includedCare
          ? "There is no charge today. Your membership covers the start of this program."
          : "Purchase uses the card saved with your membership.",
        "You then complete a short quiz.",
        "Your care team uses the quiz to prepare your consultation.",
      ],
    },
  ];

  return (
    <div ref={overlayRef} onKeyDown={trapTab}>
      <button
        type="button"
        className={cn(
          "fixed inset-0 z-50 bg-black/40 transition-opacity duration-300 motion-reduce:transition-none",
          entered ? "opacity-100" : "opacity-0"
        )}
        aria-label="Close program details"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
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
            {card.label}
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
          {card.image ? (
            <span className="relative block h-64 w-full overflow-hidden rounded-[14px]">
              <img
                src={card.image.src}
                alt={card.image.alt}
                style={{ objectPosition: card.image.objectPosition ?? "center" }}
                className="absolute inset-0 h-full w-full object-cover"
              />
            </span>
          ) : (
            <div className="flex h-64 w-full items-center justify-center rounded-[14px] bg-[#e6ebe3]" aria-hidden>
              <ProgramIcon icon={card.icon} />
            </div>
          )}
          <p className="mt-5 text-xl font-semibold leading-snug text-foreground">{offer.headline}</p>
          {priceLabel ? <p className="mt-3 text-lg font-semibold text-foreground">{priceLabel}</p> : null}
          {recurringLabel && recurringLabel !== priceLabel ? (
            <p className="mt-1 text-sm text-muted-foreground">{recurringLabel}</p>
          ) : null}

          <p className="mt-5 text-base leading-relaxed text-foreground">{card.tagline}</p>

          <div className="mt-6 space-y-6">
            {sections.map((section) => (
              <section key={section.label}>
                <h3 className="text-base font-semibold text-foreground">{section.label}</h3>
                <ul className="mt-2 space-y-2">
                  {section.bullets.map((bullet) => (
                    <li key={bullet} className="flex gap-2 text-base leading-relaxed">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-foreground" aria-hidden />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {challenge ? (
            <div className="mt-6">
              <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
                Your bank needs you to confirm the card saved with your membership.
              </p>
              <PortalPaymentForm
                clientSecret={challenge.clientSecret}
                paymentIntentId={challenge.paymentIntentId}
                amountLabel={challenge.dueTodayLabel}
                submitLabel="Confirm payment"
                userId={user?.id}
                customerEmail={user?.email}
                returnUrl={
                  typeof window === "undefined"
                    ? challenge.quizPath
                    : `${window.location.origin}${challenge.quizPath}`
                }
                onConfirmed={async (result) => {
                  const response = await fetch("/api/portal/checkout/confirm", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      paymentIntentId: result.paymentIntentId ?? challenge.paymentIntentId,
                      consentRecordId: result.consentRecordId,
                      programKey: card.key,
                      billingTerm: "3m",
                      answers: {},
                    }),
                  });
                  const data = await response.json().catch(() => ({}));
                  if (!response.ok) throw new Error(data?.error || "Could not confirm payment");
                  router.push(challenge.quizPath);
                }}
              />
            </div>
          ) : null}
        </div>

        {challenge ? null : (
          <div className="shrink-0 space-y-3 border-t border-border px-6 py-4">
            <p className="text-sm text-foreground">
              {includedCare
                ? "No charge today."
                : savedCard
                  ? `Card on file: ${cardLabel(savedCard)}`
                  : cardReady
                    ? "Add a card in Billing before purchasing this program."
                    : "Checking the card saved with your membership."}
            </p>
            {!includedCare && cardReady && !savedCard ? (
              <Link href={MEMBER_ROUTES.billing} className="text-sm font-medium text-primary underline">
                Open Billing
              </Link>
            ) : null}
            <PrePaymentConsentCheckbox checked={consentChecked} onCheckedChange={setConsentChecked} />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button
              type="button"
              className="h-14 w-full rounded-[14px] text-base"
              disabled={!canPurchase}
              onClick={() => void purchase()}
            >
              {charging ? <Loader2 className="h-4 w-4 animate-spin" /> : includedCare ? "Continue" : "Purchase"}
            </Button>
            <p className="text-center text-xs leading-relaxed text-muted-foreground">
              {includedCare
                ? "The quiz starts after you continue."
                : "This charges the card saved with your membership. The quiz starts after payment."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
