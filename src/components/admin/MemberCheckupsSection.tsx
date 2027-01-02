"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CHECKUP_KIND_LABEL, moveTargets, type CheckupResult, type Checkups } from "@/lib/portal/checkups";
import { formatDateKey } from "@/lib/portal/timeline";

type Target = number | "EXTRA" | "AUTO";

/**
 * Staff view of a member's check-ups this plan year: what each includes, what
 * is on file, and what is an extra. A doctor or admin can move a result.
 */
export function MemberCheckupsSection({ memberId, canMove }: { memberId: string; canMove: boolean }) {
  const [data, setData] = useState<Checkups | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    fetch(`/api/admin/checkups/${memberId}`, { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error("load");
        return ((await response.json()) as { checkups: Checkups }).checkups;
      })
      .then((checkups) => {
        if (!cancelled) setData(checkups);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  const move = useCallback(
    async (result: CheckupResult, target: Target) => {
      setSaving(true);
      try {
        const response = await fetch(`/api/admin/checkups/${memberId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: result.kind, resultId: result.id, target }),
        });
        const body = (await response.json().catch(() => ({}))) as { checkups?: Checkups; error?: string };
        if (!response.ok || !body.checkups) {
          toast.error(body.error || "The result could not be moved");
          return;
        }
        setData(body.checkups);
        toast.success("Check-ups updated");
      } catch {
        toast.error("The result could not be moved");
      } finally {
        setSaving(false);
      }
    },
    [memberId]
  );

  if (failed) return <p className="border-t pt-4 text-sm text-destructive">Could not load this member's check-ups.</p>;
  if (!data || (data.checkups.length === 0 && data.extras.length === 0)) return null;

  const control = (result: CheckupResult, current: Target, moved: boolean) =>
    canMove ? (
      <select
        aria-label="File this result under"
        className="h-8 rounded-md border bg-background px-2 text-xs"
        value={String(moved ? current : "AUTO")}
        disabled={saving}
        onChange={(event) => {
          const raw = event.target.value;
          void move(result, raw === "AUTO" || raw === "EXTRA" ? raw : Number(raw));
        }}
      >
        <option value="AUTO">Usual filing</option>
        {moveTargets(data, result.kind).map((target) => (
          <option key={String(target)} value={String(target)}>
            {target === "EXTRA" ? "Extra" : `Check-up ${target}`}
          </option>
        ))}
      </select>
    ) : moved ? (
      <span className="text-xs text-muted-foreground">Moved by a doctor</span>
    ) : null;

  return (
    <div className="space-y-3 border-t pt-4">
      <p className="text-sm font-medium">Check-ups this plan year</p>
      <ol className="grid gap-2 lg:grid-cols-3">
        {data.checkups.map((checkup) => (
          <li key={checkup.number} className="rounded-md border p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              {checkup.label} ·{" "}
              {checkup.state === "complete" ? "Complete" : checkup.state === "in_progress" ? "In progress" : "Not started"}
            </p>
            <ul className="mt-2 space-y-1.5">
              {checkup.parts.map((part) => (
                <li key={part.kind} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {part.label}
                    <span className="text-muted-foreground">
                      {part.result ? ` · ${formatDateKey(part.result.dateKey)}` : " · to come"}
                    </span>
                  </span>
                  {part.result ? control(part.result, checkup.number, part.moved) : null}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {data.extras.length > 0 ? (
        <div>
          <p className="text-xs font-medium text-muted-foreground">Extras, outside the plan</p>
          <ul className="mt-1 space-y-1.5">
            {data.extras.map((extra) => (
              <li key={`${extra.kind}-${extra.id}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {extra.label}
                  <span className="text-muted-foreground">
                    {" "}
                    · {CHECKUP_KIND_LABEL[extra.kind]} · {formatDateKey(extra.dateKey)}
                  </span>
                </span>
                {control(extra, "EXTRA", extra.moved)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {data.earlierCount > 0 ? (
        <p className="text-xs text-muted-foreground">
          {data.earlierCount} earlier {data.earlierCount === 1 ? "result is" : "results are"} from before this plan year.
        </p>
      ) : null}
      {canMove ? null : <p className="text-xs text-muted-foreground">A doctor or admin can move a result.</p>}
    </div>
  );
}
