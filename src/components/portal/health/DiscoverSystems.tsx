"use client";

import { StatusBadge } from "@/components/portal/status/StatusBadge";
import { splitBodySystems, type BodySystemCard, type BodySystemInput } from "@/lib/portal/health-discover";
import { cn } from "@/lib/utils";

const BAR: Record<NonNullable<BodySystemCard["status"]>, string> = {
  optimal: "bg-emerald-500",
  suboptimal: "bg-amber-400",
  out_of_range: "bg-red-500",
};

function SystemGrid<Key extends string>({
  cards,
  activeKey,
  onOpen,
}: {
  cards: BodySystemCard[];
  activeKey: Key | null;
  onOpen: (key: Key) => void;
}) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => (
        <li key={card.key} className="min-w-0">
          <button
            type="button"
            onClick={() => onOpen(card.key as Key)}
            aria-pressed={activeKey === card.key}
            className={cn(
              "flex h-full w-full flex-col gap-2.5 rounded-xl border bg-card p-4 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-[#e10600]",
              activeKey === card.key ? "border-foreground" : "border-border"
            )}
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate text-base font-medium text-foreground">{card.name}</span>
              <span className="font-serif text-2xl text-foreground">{card.score ?? "—"}</span>
            </span>
            <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-muted">
              <span
                className={cn("block h-2 rounded-full", card.status ? BAR[card.status] : "bg-muted")}
                style={{ width: `${card.score ?? 0}%` }}
              />
            </span>
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">{card.countLabel}</span>
              {card.status ? <StatusBadge status={card.status} /> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Loop layout, Health: the member's organs, then the rest of the blood test.
 * Scores and counts come from the shared results summary. A card opens that
 * group's markers further down the same page.
 */
export function DiscoverSystems<Key extends string>({
  systems,
  activeKey,
  onOpen,
}: {
  systems: readonly (BodySystemInput & { key: Key })[];
  activeKey: Key | null;
  onOpen: (key: Key) => void;
}) {
  const { organs, more } = splitBodySystems(systems);
  return (
    <>
      {organs.length > 0 ? (
        <section aria-label="Your organs" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="font-serif text-xl text-foreground">Your organs</h2>
            <p className="text-sm text-muted-foreground">Scored from your blood markers. Open one for its markers.</p>
          </div>
          <SystemGrid cards={organs} activeKey={activeKey} onOpen={onOpen} />
        </section>
      ) : null}
      {more.length > 0 ? (
        <section aria-label="More from your blood test" className="space-y-3">
          <h2 className="font-serif text-xl text-foreground">More from your blood test</h2>
          <SystemGrid cards={more} activeKey={activeKey} onOpen={onOpen} />
        </section>
      ) : null}
    </>
  );
}
