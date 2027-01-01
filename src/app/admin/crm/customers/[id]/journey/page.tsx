"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CARE_JOURNEY_STEP_STATES,
  CARE_JOURNEY_STEP_TYPES,
  STEP_TYPE_LABEL,
  stepAction,
  stepStateLabel,
  type CareJourneyStepDraft,
  type CareJourneyStepState,
  type CareJourneyStepType,
  type StaffCareJourney,
} from "@/lib/portal/care-journey";
import { SERVICE_CATALOGUE, formatServicePrice } from "@/lib/portal/service-catalogue";
import { MemberLoopPanel } from "@/components/admin/MemberLoopPanel";
import { JourneyStepFrame, journeyCardStyle, journeyFieldClass } from "@/components/portal/journey/JourneyStepFrame";
import { cn } from "@/lib/utils";

type EditorStep = CareJourneyStepDraft & { key: string };

/** Staff editor for one member's health-check plan. Draft stays hidden until publish. */
export default function MemberCareJourneyPage() {
  const params = useParams();
  const memberId = params.id as string;
  const [steps, setSteps] = useState<EditorStep[]>([]);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resultsReady, setResultsReady] = useState(false);

  const apply = useCallback((journey: StaffCareJourney) => {
    setSteps(journey.draft.map((step, index) => ({ ...step, key: step.id || `step-${index}` })));
    setPublishedAt(journey.publishedAt);
    setDirty(journey.dirty);
    setResultsReady(journey.resultsReady);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/admin/care-journey/${memberId}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body?.error || "Could not load the care plan");
        if (!cancelled) apply(body.journey as StaffCareJourney);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load the care plan");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apply, memberId]);

  function update(index: number, patch: Partial<CareJourneyStepDraft>) {
    setSteps((current) =>
      current.map((step, stepIndex) => {
        if (stepIndex !== index) {
          if (patch.state === "CURRENT" && step.state === "CURRENT") return { ...step, state: "UPCOMING" };
          return step;
        }
        const next = { ...step, ...patch };
        if (next.stepType !== "ACTION_PLAN") next.serviceIds = [];
        return next;
      })
    );
    setDirty(true);
  }

  function move(index: number, direction: -1 | 1) {
    setSteps((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [row] = next.splice(index, 1);
      next.splice(target, 0, row);
      return next;
    });
    setDirty(true);
  }

  function addStep() {
    setSteps((current) => [
      ...current,
      {
        key: `new-${current.length}-${Date.now()}`,
        stepType: "CUSTOM",
        title: "New step",
        note: null,
        state: "UPCOMING",
        serviceIds: [],
      },
    ]);
    setDirty(true);
  }

  function removeStep(index: number) {
    setSteps((current) => (current.length < 2 ? current : current.filter((_, stepIndex) => stepIndex !== index)));
    setDirty(true);
  }

  async function send(path: string, success: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(path, {
        method: path.endsWith("/publish") ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          steps: steps.map(({ stepType, title, note, state, serviceIds }) => ({
            stepType,
            title,
            note,
            state,
            serviceIds,
          })),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || "Could not save the care plan");
      apply(body.journey as StaffCareJourney);
      setNotice(success);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the care plan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild>
          <Link href={`/admin/crm/customers/${memberId}`} aria-label="Back to member">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Care plan</h1>
          <p className="text-sm text-muted-foreground">
            {publishedAt
              ? "Edits stay hidden until you publish them."
              : "This plan is not on the member's timeline until you publish it."}
          </p>
        </div>
      </div>

      <MemberLoopPanel memberId={memberId} />

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading the care plan
        </p>
      ) : error && steps.length === 0 ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {dirty ? "This draft is different from the live plan." : "The live plan matches this draft."}
          </p>
          <ol className="max-w-lg">
            {steps.map((step, index) => {
              const style = journeyCardStyle(index, step.state, step.stepType);
              const field = journeyFieldClass(style.tone);
              const action = stepAction(step, resultsReady);
              return (
                <JourneyStepFrame key={step.key} index={index} state={step.state} stepType={step.stepType} last={index === steps.length - 1}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className={cn("text-[10px] font-bold uppercase tracking-[0.16em]", style.muted)}>
                      {String(index + 1).padStart(2, "0")} · {stepStateLabel(step.state)}
                    </p>
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" size="sm" disabled={index === 0} onClick={() => move(index, -1)}>
                        Up
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={index === steps.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        Down
                      </Button>
                      <Button type="button" variant="outline" size="sm" disabled={steps.length < 2} onClick={() => removeStep(index)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                  <label className="mt-2 block text-sm">
                    <span className={style.muted}>Title</span>
                    <Input className={cn("mt-1 font-serif text-lg", field)} value={step.title} onChange={(event) => update(index, { title: event.target.value })} />
                  </label>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className={style.muted}>Type</span>
                      <select
                        className={cn("mt-1 h-10 w-full rounded-md border px-3 text-sm", field)}
                        value={step.stepType}
                        onChange={(event) => update(index, { stepType: event.target.value as CareJourneyStepType })}
                      >
                        {CARE_JOURNEY_STEP_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {STEP_TYPE_LABEL[type]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm">
                      <span className={style.muted}>Status</span>
                      <select
                        className={cn("mt-1 h-10 w-full rounded-md border px-3 text-sm", field)}
                        value={step.state}
                        onChange={(event) => update(index, { state: event.target.value as CareJourneyStepState })}
                      >
                        {CARE_JOURNEY_STEP_STATES.map((state) => (
                          <option key={state} value={state}>
                            {stepStateLabel(state)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label className="mt-3 block text-sm">
                    <span className={style.muted}>Note</span>
                    <Textarea
                      className={cn("mt-1", field)}
                      value={step.note ?? ""}
                      onChange={(event) => update(index, { note: event.target.value || null })}
                    />
                  </label>
                  {step.stepType === "ACTION_PLAN" ? (
                    <fieldset className="mt-3 space-y-2">
                      <legend className={cn("text-sm font-medium", style.muted)}>Services on this step</legend>
                      {SERVICE_CATALOGUE.map((service) => {
                        const checked = step.serviceIds.includes(service.id);
                        return (
                          <label key={service.id} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const serviceIds = checked
                                  ? step.serviceIds.filter((id) => id !== service.id)
                                  : [...step.serviceIds, service.id];
                                update(index, { serviceIds });
                              }}
                            />
                            <span>
                              {service.name} · {formatServicePrice(service.priceAud)}
                            </span>
                          </label>
                        );
                      })}
                    </fieldset>
                  ) : null}
                  <p className={cn("mt-3 text-sm font-medium", style.muted)}>{action.label}</p>
                </JourneyStepFrame>
              );
            })}
          </ol>
          <Button type="button" variant="outline" onClick={addStep}>
            Add step
          </Button>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {notice ? <p className="text-sm text-foreground">{notice}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => void send(`/api/admin/care-journey/${memberId}`, "Draft saved. The member still sees the live plan.")}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save draft
            </Button>
            <Button type="button" disabled={saving} onClick={() => void send(`/api/admin/care-journey/${memberId}/publish`, "Published. The member can see this plan.")}>
              Publish
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
