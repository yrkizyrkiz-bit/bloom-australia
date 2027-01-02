"use client";

import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import { usePortalHome } from "@/hooks/usePortalHome";
import type { Checkups } from "@/lib/portal/checkups";
import { optimisePanel, preventPanel, type StagePanel } from "@/lib/portal/journey-panels";
import { formatDateKey } from "@/lib/portal/timeline";
import { cn } from "@/lib/utils";

const STATE_LABEL = { complete: "Complete", in_progress: "In progress", not_started: "To come" } as const;

function Panel({ panel, children }: { panel: StagePanel; children?: React.ReactNode }) {
  return (
    <section
      aria-label={panel.title}
      className={cn("rounded-xl border bg-card p-5", panel.locked ? "border-dashed border-border" : "border-border")}
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{panel.eyebrow}</p>
      <h2 className="mt-1 font-serif text-xl text-foreground">{panel.title}</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{panel.body}</p>
      {panel.bullets.length > 0 ? (
        <ol className="mt-3 grid gap-2 sm:grid-cols-3">
          {panel.bullets.map((bullet, index) => (
            <li key={bullet} className="rounded-lg border border-border px-3 py-2 text-sm text-foreground">
              <span className="mr-2 text-xs text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
              {bullet}
            </li>
          ))}
        </ol>
      ) : null}
      {children}
      {panel.actions.length > 0 ? (
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
          {panel.actions.map((action) => (
            <Link
              key={action.label}
              href={action.href}
              className="text-sm font-medium text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]"
            >
              {action.label}
            </Link>
          ))}
        </p>
      ) : null}
    </section>
  );
}

/**
 * Loop layout, Journey: the Optimise panel and the Prevent panel. The
 * member's check-ups sit inside Prevent, which is where they are measured again.
 */
export function JourneyStagePanels() {
  const { data: home } = usePortalHome();
  const { data } = useApi<{ checkups: Checkups }>("/api/portal/checkups");
  if (!home) return null;

  const planTier = home.loop?.planTier ?? null;
  const checkups = data?.checkups ?? null;
  const optimise = optimisePanel({
    planTier,
    actionPlanServices: (home.journey?.actionPlan?.services ?? []).map((service) => service.name),
  });
  const prevent = preventPanel({ planTier, checkups });

  return (
    <>
      {optimise ? <Panel panel={optimise} /> : null}
      {prevent ? (
        <Panel panel={prevent}>
          {checkups && checkups.checkups.length > 0 ? (
            <ol className="mt-3 grid gap-2 md:grid-cols-3">
              {checkups.checkups.map((checkup) => (
                <li key={checkup.number} className="rounded-lg border border-border p-3">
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
          {checkups && checkups.extras.length > 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Plus {checkups.extras.length} extra {checkups.extras.length === 1 ? "test" : "tests"} outside your plan.
            </p>
          ) : null}
        </Panel>
      ) : null}
    </>
  );
}
