"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { MemberCheckupsSection } from "@/components/admin/MemberCheckupsSection";
import { useAuth } from "@/contexts/AuthContext";
import { loopStripView } from "@/lib/portal/loop-view";
import type { MemberLoop } from "@/lib/portal/member-loop";
import {
  OVERRIDE_NOTE_MAX,
  type LeadKey,
  type StaffNextStepOverride,
} from "@/lib/portal/next-step-override";
import { PLAN_TIER_LABEL, type PlanLevel } from "@/lib/portal/plan-level";
import { formatDateKey } from "@/lib/portal/timeline";

type PlanPayload = { plan: PlanLevel; loop: MemberLoop };
type OverridePayload = {
  current: StaffNextStepOverride | null;
  history: StaffNextStepOverride[];
  choices: Array<{ key: LeadKey; label: string }>;
};

/** Roles that may set or clear the override. The API enforces the same rule. */
const CAN_SET_ROLES = new Set(["DOCTOR", "ADMIN", "SUPER_ADMIN", "admin"]);

const USUAL_ORDER = "";

function dayLabel(iso: string | null): string | null {
  if (!iso) return null;
  return formatDateKey(iso.slice(0, 10)) || null;
}

/**
 * Staff view of a member's plan and loop stage, with the doctor's control over
 * what the member is asked to do first. Staff see what the member sees.
 */
export function MemberLoopPanel({ memberId }: { memberId: string }) {
  const { user } = useAuth();
  const canSet = CAN_SET_ROLES.has(user?.role ?? "");
  const [planData, setPlanData] = useState<PlanPayload | null>(null);
  const [override, setOverride] = useState<OverridePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<string>(USUAL_ORDER);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const applyOverride = useCallback((payload: OverridePayload) => {
    setOverride(payload);
    setChoice(payload.current?.leadKey ?? USUAL_ORDER);
    setNote(payload.current?.note ?? "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      fetch(`/api/admin/member-plan/${memberId}`, { cache: "no-store" }),
      fetch(`/api/admin/next-step/${memberId}`, { cache: "no-store" }),
    ])
      .then(async ([planResponse, overrideResponse]) => {
        // Leads and staff accounts have no plan to show: the panel stays hidden for them.
        if (planResponse.status === 404 || overrideResponse.status === 404) {
          if (!cancelled) setPlanData(null);
          return;
        }
        if (!planResponse.ok || !overrideResponse.ok) throw new Error("Could not load the plan");
        const plan = (await planResponse.json()) as PlanPayload;
        const next = (await overrideResponse.json()) as OverridePayload;
        if (cancelled) return;
        setPlanData(plan);
        applyOverride(next);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the plan and loop for this member.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyOverride, memberId]);

  async function save() {
    setSaving(true);
    try {
      const clearing = choice === USUAL_ORDER;
      const response = await fetch(`/api/admin/next-step/${memberId}`, {
        method: clearing ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: clearing ? undefined : JSON.stringify({ leadKey: choice, note }),
      });
      const body = (await response.json().catch(() => ({}))) as Partial<OverridePayload> & { error?: string };
      if (!response.ok || !body.choices) {
        toast.error(body.error || "The next step could not be updated");
        return;
      }
      applyOverride(body as OverridePayload);
      toast.success(clearing ? "Back to the usual order" : "The member's next step is updated");
    } catch {
      toast.error("The next step could not be updated");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading plan and loop
        </CardContent>
      </Card>
    );
  }
  if (error) {
    return (
      <Card>
        <CardContent className="py-4 text-sm text-destructive">{error}</CardContent>
      </Card>
    );
  }
  if (!planData || !override) return null;

  const { plan, loop } = planData;
  const stages = loopStripView(loop);
  const ends = dayLabel(plan.endsAt);
  const current = override.current;
  const unchanged = choice === (current?.leadKey ?? USUAL_ORDER) && note === (current?.note ?? "");

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Plan and loop</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">
          <span className="font-medium">{plan.tier ? PLAN_TIER_LABEL[plan.tier] : "No active plan"}</span>
          {plan.tier && plan.inferred ? (
            <span className="text-muted-foreground"> · assumed from membership</span>
          ) : null}
          {ends ? <span className="text-muted-foreground"> · access ends {ends}</span> : null}
        </p>

        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {stages.map((stage) => (
            <li
              key={stage.id}
              className={
                stage.state === "now"
                  ? "rounded-md border border-foreground bg-muted p-3"
                  : stage.state === "locked"
                    ? "rounded-md border border-dashed p-3"
                    : "rounded-md border p-3"
              }
            >
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                {stage.number} · {stage.stateLabel}
              </p>
              <p className="mt-1 text-sm font-medium">{stage.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{stage.note}</p>
            </li>
          ))}
        </ol>

        <div className="space-y-2 border-t pt-4">
          <p className="text-sm font-medium">What the member is asked to do first</p>
          <p className="text-sm text-muted-foreground">
            {current
              ? `${current.label} first. Set by ${current.setByName}${dayLabel(current.setAt) ? ` on ${dayLabel(current.setAt)}` : ""}.`
              : "Usual order: a doctor follow-up leads once results are in, then care plan steps, then bookings."}
          </p>
          {current?.note && !canSet ? <p className="text-sm text-muted-foreground">Note: {current.note}</p> : null}

          {canSet ? (
            <div className="space-y-3">
              <label className="block text-sm">
                <span className="text-muted-foreground">Lead with</span>
                <select
                  className="mt-1 h-10 w-full max-w-sm rounded-md border bg-background px-3 text-sm"
                  value={choice}
                  onChange={(event) => setChoice(event.target.value)}
                  disabled={saving}
                >
                  <option value={USUAL_ORDER}>Usual order</option>
                  {override.choices.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              {choice !== USUAL_ORDER ? (
                <label className="block text-sm">
                  <span className="text-muted-foreground">Reason (staff only, not shown to the member)</span>
                  <Textarea
                    className="mt-1 max-w-xl"
                    value={note}
                    maxLength={OVERRIDE_NOTE_MAX}
                    onChange={(event) => setNote(event.target.value)}
                    disabled={saving}
                  />
                </label>
              ) : null}
              <Button type="button" size="sm" onClick={() => void save()} disabled={saving || unchanged}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save
              </Button>
              <p className="text-xs text-muted-foreground">
                The member sees this on Home when they have a matching task. A consultation they can join now still
                comes first. It applies only where the loop layout is switched on.
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">A doctor or admin can change this.</p>
          )}
        </div>
        <MemberCheckupsSection memberId={memberId} canMove={canSet} />
      </CardContent>
    </Card>
  );
}
