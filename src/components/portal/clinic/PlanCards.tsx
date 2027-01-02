"use client";

import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import { planCards, planIntro, tiersToQuote } from "@/lib/portal/plan-cards";
import type { PlanTier } from "@/lib/portal/plan-level";
import type { PlanPurchaseQuoteView } from "@/lib/portal/plan-upgrade";
import { cn } from "@/lib/utils";

type Quote = { quote: PlanPurchaseQuoteView };

/**
 * Loop layout, top of The Clinic: the three packages as one row, with the
 * member's own marked and the upgrade price on the ones above it. Opening a
 * card's action goes to that package's panel, where the payment is made.
 */
export function PlanCards({
  currentTier,
  virginActiveMember,
  onRememberScroll,
}: {
  currentTier: PlanTier | null;
  virginActiveMember: boolean;
  onRememberScroll: () => void;
}) {
  const wanted = tiersToQuote(currentTier);
  const { data: quote360 } = useApi<Quote>(
    wanted.includes("SANATIVE_360") ? "/api/portal/checkout/plan-quote?serviceId=sanative-360" : null
  );
  const { data: quotePlus } = useApi<Quote>(
    wanted.includes("SANATIVE_360_PLUS") ? "/api/portal/checkout/plan-quote?serviceId=sanative-360-plus" : null
  );
  const cards = planCards({
    currentTier,
    virginActiveMember,
    quotes: { SANATIVE_360: quote360?.quote ?? null, SANATIVE_360_PLUS: quotePlus?.quote ?? null },
  });

  return (
    <section aria-labelledby="your-plan-heading" className="mt-6">
      <h2 id="your-plan-heading" className="font-serif text-xl text-foreground">
        Your plan
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{planIntro(currentTier)}</p>
      <ul className="mt-4 grid gap-3 lg:grid-cols-3">
        {cards.map((card) => (
          <li
            key={card.tier}
            className={cn(
              "flex flex-col gap-3 rounded-xl border bg-card p-5",
              card.role === "current" ? "border-foreground" : "border-border"
            )}
          >
            <div>
              {card.badge ? (
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{card.badge}</p>
              ) : null}
              <h3 className="mt-1 font-serif text-xl text-foreground">{card.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{card.tagline}</p>
            </div>
            <ul className="flex flex-wrap gap-1.5" aria-label="Stages covered">
              {card.stages.map((stage) => (
                <li
                  key={stage.id}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs",
                    stage.covered
                      ? "border-foreground font-medium text-foreground"
                      : "border-dashed border-border text-muted-foreground"
                  )}
                >
                  {stage.name}
                  <span className="sr-only">{stage.covered ? " covered" : " not covered"}</span>
                </li>
              ))}
            </ul>
            <ul className="space-y-1 text-sm text-foreground">
              {card.includes.map((line) => (
                <li key={line} className="flex gap-2">
                  <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted-foreground" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto space-y-2 pt-2">
              {card.priceLine ? <p className="text-base font-medium text-foreground">{card.priceLine}</p> : null}
              {card.action ? (
                <Link
                  href={card.action.href}
                  scroll={false}
                  onClick={onRememberScroll}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]",
                    card.role === "next"
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-card text-foreground hover:bg-accent"
                  )}
                >
                  {card.action.label}
                </Link>
              ) : (
                <p className="text-sm text-muted-foreground">Included in your plan</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {currentTier && currentTier !== "SANATIVE_360_PLUS" ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Upgrade and pay only the difference. Your results, your doctor's notes and your history carry over, and your
          access end date stays the same.
        </p>
      ) : null}
    </section>
  );
}
