"use client";

import { useApi } from "@/hooks/useApi";
import type { Checkups } from "@/lib/portal/checkups";
import { formatDateKey } from "@/lib/portal/timeline";

const STATE_LABEL = { complete: "Complete", in_progress: "In progress", not_started: "To come" } as const;

/** Loop layout, Journey: when the member is measured, and what each check-up is still waiting on. */
export function JourneyCheckups() {
  const { data } = useApi<{ checkups: Checkups }>("/api/portal/checkups");
  const value = data?.checkups;
  if (!value || value.checkups.length === 0) return null;

  return (
    <section aria-labelledby="checkups-heading" className="rounded-xl border border-border bg-card p-5">
      <h2 id="checkups-heading" className="font-serif text-xl text-foreground">
        Your check-ups this year
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Each check-up is compared with the one before, so you can see what changed.
      </p>
      <ol className="mt-3 grid gap-2 md:grid-cols-3">
        {value.checkups.map((checkup) => (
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
      {value.extras.length > 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Plus {value.extras.length} extra {value.extras.length === 1 ? "test" : "tests"} outside your plan.
        </p>
      ) : null}
    </section>
  );
}
