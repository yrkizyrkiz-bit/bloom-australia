"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DECLARATION_FIELDS,
  EMPTY_HEALTH_BACKGROUND,
  declarationProgress,
  healthBackgroundChanged,
  type DeclarationField,
  type HealthBackgroundRecord,
} from "@/lib/portal/health-background";
import { Loader2 } from "lucide-react";

const DECLARATION_COPY: Record<DeclarationField, { title: string; details: string }> = {
  allergies: {
    title: "Do you have any allergies?",
    details: "List the allergies and what happens when you are exposed.",
  },
  conditions: {
    title: "Do you have any medical conditions?",
    details: "List the conditions you know about.",
  },
  medications: {
    title: "Do you take any medications?",
    details: "List the medicines, including the dose if you know it.",
  },
  specialistCare: {
    title: "Are you under the care of a specialist?",
    details: "Name the specialist and what they are treating.",
  },
  familyHistory: {
    title: "Is there a family history we should know about?",
    details: "List the conditions and which relative had them.",
  },
  otherNames: {
    title: "Have you used any other names?",
    details: "List the other names, so records can be matched to you.",
  },
};

const TEXT_FIELDS: { key: keyof HealthBackgroundRecord; label: string; placeholder: string }[] = [
  { key: "ethnicity", label: "Ethnicity", placeholder: "For example, East Asian" },
  { key: "countryOfBirth", label: "Country of birth", placeholder: "For example, Australia" },
  { key: "occupation", label: "Occupation", placeholder: "For example, Teacher" },
];

export function HealthBackgroundPanel() {
  const [record, setRecord] = useState<HealthBackgroundRecord | null>(null);
  const [draft, setDraft] = useState<HealthBackgroundRecord>(EMPTY_HEALTH_BACKGROUND);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const load = () => {
    setLoading(true);
    setError(false);
    fetch("/api/portal/health-background", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        const body = (await response.json()) as { background?: HealthBackgroundRecord };
        if (!body.background) throw new Error("missing");
        setRecord(body.background);
        setDraft(body.background);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const dirty = useMemo(
    () => (record ? healthBackgroundChanged(record, draft) : false),
    [record, draft]
  );
  const progress = declarationProgress(draft);

  const setText = (key: keyof HealthBackgroundRecord, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const setAnswer = (field: DeclarationField, answer: boolean) => {
    setDraft((current) => ({
      ...current,
      [field]: answer,
      [`${field}Details`]: answer ? current[`${field}Details`] : null,
    }));
  };

  const save = async () => {
    if (!record || !dirty || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/portal/health-background", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const body = (await response.json()) as { background?: HealthBackgroundRecord; error?: string };
      if (!response.ok || !body.background) {
        toast.error(body.error || "Could not save your health background");
        return;
      }
      setRecord(body.background);
      setDraft(body.background);
      toast.success("Health background saved");
    } catch {
      toast.error("Could not save your health background");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
        Loading your health background
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="space-y-3 rounded-2xl border border-border bg-card p-6">
        <p className="font-medium text-foreground">We could not load your health background</p>
        <p className="text-sm text-muted-foreground">Your other account details are unchanged.</p>
        <Button type="button" variant="outline" className="rounded-full" onClick={load}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {record.prefilledFrom && (
        <p className="rounded-2xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          Some answers were copied from your earlier quiz ({record.prefilledFrom}). You can change
          them here. The original quiz is kept as it was.
        </p>
      )}

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-foreground">About you</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Used by your care team. It does not change your test ranges.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {TEXT_FIELDS.map((field) => (
            <div key={field.key} className="space-y-2">
              <Label htmlFor={`hb-${field.key}`}>{field.label}</Label>
              <Input
                id={`hb-${field.key}`}
                value={typeof draft[field.key] === "string" ? (draft[field.key] as string) : ""}
                placeholder={field.placeholder}
                onChange={(event) => setText(field.key, event.target.value)}
              />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <Label htmlFor="hb-goals">Health goals</Label>
          <Textarea
            id="hb-goals"
            value={draft.healthGoals ?? ""}
            placeholder="What you want to work on"
            onChange={(event) => setText("healthGoals", event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hb-concerns">Health concerns</Label>
          <Textarea
            id="hb-concerns"
            value={draft.healthConcerns ?? ""}
            placeholder="Anything that is worrying you"
            onChange={(event) => setText("healthConcerns", event.target.value)}
          />
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-foreground">Health declaration</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {progress.answered} of {progress.total} answered
            </p>
          </div>
        </div>
        {DECLARATION_FIELDS.map((field) => {
          const copy = DECLARATION_COPY[field];
          const answer = draft[field];
          const detailsKey = `${field}Details` as const;
          return (
            <fieldset key={field} className="space-y-3 rounded-xl border border-border p-4">
              <legend className="px-1 text-sm font-medium text-foreground">{copy.title}</legend>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: true, label: "Yes" },
                  { value: false, label: "No" },
                ].map((option) => {
                  const selected = answer === option.value;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setAnswer(field, option.value)}
                      className={`h-11 rounded-xl border text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selected
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              {answer === true && (
                <Textarea
                  aria-label={copy.details}
                  placeholder={copy.details}
                  value={(draft[detailsKey] as string | null) ?? ""}
                  onChange={(event) => setText(detailsKey, event.target.value)}
                />
              )}
            </fieldset>
          );
        })}
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-foreground">Emergency contact</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Someone we can call if we cannot reach you.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="hb-emergency-name">Name</Label>
            <Input
              id="hb-emergency-name"
              value={draft.emergencyName ?? ""}
              onChange={(event) => setText("emergencyName", event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="hb-emergency-phone">Phone</Label>
            <Input
              id="hb-emergency-phone"
              type="tel"
              value={draft.emergencyPhone ?? ""}
              onChange={(event) => setText("emergencyPhone", event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="hb-emergency-relation">Relationship</Label>
            <Input
              id="hb-emergency-relation"
              placeholder="For example, Partner"
              value={draft.emergencyRelation ?? ""}
              onChange={(event) => setText("emergencyRelation", event.target.value)}
            />
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <Button type="button" className="h-11 rounded-full px-5" disabled={!dirty || saving} onClick={save}>
          {saving ? "Saving…" : "Save health background"}
        </Button>
      </div>
    </div>
  );
}
