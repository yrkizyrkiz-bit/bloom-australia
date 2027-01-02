"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import { usePortalHome } from "@/hooks/usePortalHome";
import type { Checkups } from "@/lib/portal/checkups";
import { optimisePanel, preventPanel, type StagePanel } from "@/lib/portal/journey-panels";
import { formatDateKey } from "@/lib/portal/timeline";
import { cn } from "@/lib/utils";

const STATE_LABEL = { complete: "Complete", in_progress: "In progress", not_started: "To come" } as const;

/**
 * One stage panel, as on the approved concept page: a small label, a serif
 * title, a sentence, numbered rows, and a filled button. A stage outside the
 * member's package is drawn with dashed lines on the page background.
 */
function Panel({ panel, wide = false, children }: { panel: StagePanel; wide?: boolean; children?: ReactNode }) {
  const [first, ...rest] = panel.actions;
  return (
    <section
      aria-label={panel.title}
      className={cn(
        "rounded-[28px] border p-6 sm:p-8",
        panel.locked ? "border-dashed border-muted-foreground/60 bg-transparent" : "border-border bg-card"
      )}
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{panel.eyebrow}</p>
      <h2 className="mt-3 font-serif text-3xl text-foreground">{panel.title}</h2>
      <p className={cn("mt-3 text-base text-muted-foreground", wide ? "max-w-3xl" : null)}>{panel.body}</p>
      {panel.bullets.length > 0 ? (
        <ol className={cn("mt-5 grid gap-3", wide ? "sm:grid-cols-3" : null)}>
          {panel.bullets.map((bullet, index) => (
            <li
              key={bullet}
              className={cn(
                "rounded-2xl border px-5 py-4 text-base text-foreground",
                panel.locked ? "border-dashed border-muted-foreground/60" : "border-border"
              )}
            >
              {String(index + 1).padStart(2, "0")} · {bullet}
            </li>
          ))}
        </ol>
      ) : null}
      {children}
      {first ? (
        <p className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link
            href={first.href}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]"
          >
            {first.label}
          </Link>
          {rest.map((action) => (
            <Link
              key={action.label}
              href={action.href}
              className="text-sm font-semibold text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]"
            >
              {action.label}
            </Link>
          ))}
        </p>
      ) : null}
    </section>
  );
}

/** Loop layout, Journey, right-hand column: the Optimise panel. */
export function JourneyOptimisePanel() {
  const { data: home } = usePortalHome();
  if (!home) return null;
  const panel = optimisePanel({
    planTier: home.loop?.planTier ?? null,
    actionPlanServices: (home.journey?.actionPlan?.services ?? []).map((service) => service.name),
  });
  return panel ? <Panel panel={panel} /> : null;
}

/**
 * Loop layout, Journey, full width: the Prevent panel. A package with more
 * than one check-up lists them here, which is where the member is measured again.
 */
export function JourneyPreventPanel() {
  const { data: home } = usePortalHome();
  const { data } = useApi<{ checkups: Checkups }>("/api/portal/checkups");
  if (!home) return null;
  const checkups = data?.checkups ?? null;
  const panel = preventPanel({ planTier: home.loop?.planTier ?? null, checkups });
  if (!panel) return null;

  return (
    <Panel panel={panel} wide>
      {checkups && checkups.checkups.length > 1 ? (
        <ol className="mt-5 grid gap-3 md:grid-cols-3">
          {checkups.checkups.map((checkup) => (
            <li key={checkup.number} className="rounded-2xl border border-border p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                {checkup.label} · {STATE_LABEL[checkup.state]}
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {checkup.parts.map((part) => (
                  <li key={part.kind} className="flex justify-between gap-3">
                    <span className="text-foreground">{part.label}</span>
                    <span className="text-muted-foreground">
                      {part.result ? formatDateKey(part.result.dateKey) : "To come"}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      ) : null}
    </Panel>
  );
}
