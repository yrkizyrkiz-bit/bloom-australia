"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { WholeHealthReportView } from "@/components/whole-health/WholeHealthReportView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { pillarLabel } from "@/lib/whole-health/pillars";
import type { ReviewFlag, WholeHealthNarrative, WholeHealthReport } from "@/lib/whole-health/types";

type DoctorOption = { id: string; firstName: string; lastName: string; email: string };

const FLAG_LABEL: Record<ReviewFlag["kind"], string> = {
  number_not_on_file: "Number not on file",
  number_not_cited: "Number from a different result",
  unknown_metric: "Cites a result that is not on file",
  source_not_on_file: "Mentions a test that is not on file",
  wording: "Wording",
};

const STATUS_LABEL: Record<string, string> = {
  pending_approval: "Waiting for review",
  held: "Held for consult",
  approved: "Released",
  superseded: "Replaced by a newer draft",
};

function lines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium">{title}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {children}
    </fieldset>
  );
}

/** A list of title-and-detail entries. An entry can be rewritten or removed, not added. */
function PairList<T>({
  items,
  first,
  second,
  firstLabel,
  secondLabel,
  note,
  onChange,
}: {
  items: T[];
  first: keyof T;
  second: keyof T;
  firstLabel: string;
  secondLabel: string;
  note?: (item: T) => string;
  onChange: (items: T[]) => void;
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">None.</p>;
  return (
    <ul className="space-y-4">
      {items.map((item, index) => (
        <li key={index} className="space-y-2 rounded-md border bg-muted/30 p-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1 space-y-2">
              {note && <p className="text-xs text-muted-foreground">{note(item)}</p>}
              <Field label={firstLabel}>
                <Input
                  value={String(item[first] ?? "")}
                  onChange={(event) =>
                    onChange(items.map((entry, at) => (at === index ? { ...entry, [first]: event.target.value } : entry)))
                  }
                />
              </Field>
              <Field label={secondLabel}>
                <Textarea
                  rows={3}
                  value={String(item[second] ?? "")}
                  onChange={(event) =>
                    onChange(items.map((entry, at) => (at === index ? { ...entry, [second]: event.target.value } : entry)))
                  }
                />
              </Field>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0"
              aria-label={`Remove ${firstLabel.toLowerCase()} ${index + 1}`}
              onClick={() => onChange(items.filter((_, at) => at !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function NarrativeEditor({
  value,
  onChange,
}: {
  value: WholeHealthNarrative;
  onChange: (next: WholeHealthNarrative) => void;
}) {
  const set = <K extends keyof WholeHealthNarrative>(key: K, next: WholeHealthNarrative[K]) =>
    onChange({ ...value, [key]: next });

  return (
    <div className="space-y-4">
      <Block title="Overview">
        <Field label="Headline">
          <Input value={value.headline} onChange={(event) => set("headline", event.target.value)} />
        </Field>
        <Field label="Overview (one paragraph per line)">
          <Textarea
            rows={7}
            value={value.overview.join("\n")}
            onChange={(event) => set("overview", event.target.value.split("\n"))}
          />
        </Field>
      </Block>

      <Block title="What matters most">
        <PairList
          items={value.priorities}
          first="title"
          second="detail"
          firstLabel="Priority"
          secondLabel="Detail"
          note={(item) => pillarLabel(item.pillar)}
          onChange={(next) => set("priorities", next)}
        />
      </Block>

      <Block title="What is going well">
        <PairList
          items={value.strengths}
          first="title"
          second="detail"
          firstLabel="Strength"
          secondLabel="Detail"
          onChange={(next) => set("strengths", next)}
        />
      </Block>

      <Block title="Health areas">
        {value.pillars.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        <ul className="space-y-4">
          {value.pillars.map((pillar, index) => {
            const patch = (next: Partial<typeof pillar>) =>
              set(
                "pillars",
                value.pillars.map((entry, at) => (at === index ? { ...entry, ...next } : entry))
              );
            return (
              <li key={pillar.pillar} className="space-y-2 rounded-md border bg-muted/30 p-3">
                <p className="text-sm font-medium">{pillarLabel(pillar.pillar)}</p>
                <Field label="Summary">
                  <Textarea rows={4} value={pillar.summary} onChange={(event) => patch({ summary: event.target.value })} />
                </Field>
                <Field label="What is working (one per line)">
                  <Textarea
                    rows={3}
                    value={pillar.working.join("\n")}
                    onChange={(event) => patch({ working: event.target.value.split("\n") })}
                  />
                </Field>
                <Field label="What to watch (one per line)">
                  <Textarea
                    rows={3}
                    value={pillar.watch.join("\n")}
                    onChange={(event) => patch({ watch: event.target.value.split("\n") })}
                  />
                </Field>
              </li>
            );
          })}
        </ul>
      </Block>

      <Block title="Next steps" hint="Clinical goals first, then lifestyle goals, then retesting to keep track of the numbers. One Doctor Consult can cover the clinical goals that need it.">
        {value.nextSteps.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        <ul className="space-y-4">
          {value.nextSteps.map((item, index) => (
            <li key={index} className="space-y-2 rounded-md border bg-muted/30 p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs text-muted-foreground">Kind: {item.kind}</p>
                  <Field label="Goal">
                    <Input
                      value={item.goal ?? ""}
                      onChange={(event) =>
                        set(
                          "nextSteps",
                          value.nextSteps.map((entry, at) =>
                            at === index ? { ...entry, goal: event.target.value } : entry
                          )
                        )
                      }
                    />
                  </Field>
                  <Field label="Action">
                    <Input
                      value={item.action}
                      onChange={(event) =>
                        set(
                          "nextSteps",
                          value.nextSteps.map((entry, at) =>
                            at === index ? { ...entry, action: event.target.value } : entry
                          )
                        )
                      }
                    />
                  </Field>
                  <Field label="Why">
                    <Textarea
                      rows={3}
                      value={item.why}
                      onChange={(event) =>
                        set(
                          "nextSteps",
                          value.nextSteps.map((entry, at) =>
                            at === index ? { ...entry, why: event.target.value } : entry
                          )
                        )
                      }
                    />
                  </Field>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label={`Remove next step ${index + 1}`}
                  onClick={() => set("nextSteps", value.nextSteps.filter((_, at) => at !== index))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <Field label="Questions for the practitioner (one per line)">
          <Textarea
            rows={4}
            value={value.questions.join("\n")}
            onChange={(event) => set("questions", event.target.value.split("\n"))}
          />
        </Field>
      </Block>

      <Block title="Gaps and limits">
        <PairList
          items={value.gaps}
          first="title"
          second="detail"
          firstLabel="Gap"
          secondLabel="Detail"
          onChange={(next) => set("gaps", next)}
        />
        <Field label="Limitations (one per line)">
          <Textarea
            rows={3}
            value={value.limitations.join("\n")}
            onChange={(event) => set("limitations", event.target.value.split("\n"))}
          />
        </Field>
      </Block>

      <Block title="Clinician summary" hint="For the reviewing practitioner. The member never sees this.">
        <Textarea
          rows={6}
          value={value.clinicianSummary}
          onChange={(event) => set("clinicianSummary", event.target.value)}
        />
      </Block>
    </div>
  );
}

/** Blank lines typed while editing are dropped before saving. */
function tidy(narrative: WholeHealthNarrative): WholeHealthNarrative {
  return {
    ...narrative,
    overview: lines(narrative.overview.join("\n")),
    questions: lines(narrative.questions.join("\n")),
    limitations: lines(narrative.limitations.join("\n")),
    pillars: narrative.pillars.map((pillar) => ({
      ...pillar,
      working: lines(pillar.working.join("\n")),
      watch: lines(pillar.watch.join("\n")),
    })),
  };
}

export function WholeHealthReviewDialog({
  open,
  onOpenChange,
  userId,
  role,
  viewerId: _viewerId,
  doctors,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string | null;
  role: string;
  /** The signed-in staff member, to tell whether they are the assigned doctor. */
  viewerId?: string | null;
  doctors: DoctorOption[];
  onChanged?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [memberName, setMemberName] = useState("");
  const [email, setEmail] = useState("");
  const [report, setReport] = useState<WholeHealthReport | null>(null);
  const [draft, setDraft] = useState<WholeHealthNarrative | null>(null);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  const [doctorId, setDoctorId] = useState("");

  const upperRole = role.toUpperCase();
  const isDoctor = upperRole === "DOCTOR";
  const canAssign = upperRole === "ADMIN" || upperRole === "CARE_PARTNER";
  const canManage = upperRole === "ADMIN" || upperRole === "DOCTOR";
  const isOpenDraft = report?.approvalStatus === "pending_approval" || report?.approvalStatus === "held";
  const canEdit = isOpenDraft && canManage;
  const canRelease = isOpenDraft && canManage;
  const canHold = isOpenDraft && isDoctor;

  const take = (next: WholeHealthReport) => {
    setReport(next);
    setDraft(next.narrative);
    setDirty(false);
    setDoctorId(next.assignedDoctorId || "");
  };

  useEffect(() => {
    if (!open || !userId) return;
    let cancelled = false;
    setLoading(true);
    setReport(null);
    setDraft(null);
    setEditing(false);
    fetch(`/api/admin/whole-health-reports/${userId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load report");
        if (cancelled) return;
        setMemberName(data.memberName || "");
        setEmail(data.email || "");
        if (data.report) take(data.report);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "Failed to load report"))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  const send = async (init: RequestInit, done: string, failed: string): Promise<boolean> => {
    if (!userId) return false;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/whole-health-reports/${userId}`, {
        ...init,
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || failed);
      take(data.report);
      toast.success(done);
      onChanged?.();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : failed);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveEdits = () =>
    draft
      ? send(
          { method: "PATCH", body: JSON.stringify({ narrative: tidy(draft) }) },
          "Draft saved and checked again. The member does not see it until an admin or doctor publishes it.",
          "Save failed"
        )
      : Promise.resolve(false);

  const act = (action: "assign" | "hold" | "approve", done: string, failed: string) =>
    send({ method: "POST", body: JSON.stringify({ action, doctorId }) }, done, failed);

  const release = async () => {
    if (dirty) {
      toast.error("Save your edits first, so the check runs on the words you are releasing.");
      return;
    }
    if (await act("approve", "Report published to the member", "Publish failed")) onOpenChange(false);
  };

  const flags = report?.flags ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {memberName ? `${memberName}: Whole health report` : "Whole health report"}
            {report && (
              <Badge variant="outline" className="ml-2 align-middle">
                {STATUS_LABEL[report.approvalStatus] ?? report.approvalStatus}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            {email}
            {report?.assignedDoctorName ? ` · Assigned to ${report.assignedDoctorName}` : " · Unassigned"}
            {report?.lastEditedByName ? ` · Last edited by ${report.lastEditedByName}` : ""}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : report && draft ? (
          <div className="space-y-6">
            {canAssign && isOpenDraft && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1">
                  <Label>Assign doctor</Label>
                  <Select value={doctorId} onValueChange={setDoctorId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select doctor..." />
                    </SelectTrigger>
                    <SelectContent>
                      {doctors.map((doctor) => (
                        <SelectItem key={doctor.id} value={doctor.id}>
                          Dr {doctor.firstName} {doctor.lastName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  onClick={() => void act("assign", "Doctor assigned", "Assign failed")}
                  disabled={saving || !doctorId || doctorId === report.assignedDoctorId}
                >
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Assign doctor
                </Button>
              </div>
            )}

            <section className="rounded-lg border p-4" aria-labelledby="wh-review-check">
              <h3 id="wh-review-check" className="flex items-center gap-2 text-sm font-medium">
                {flags.length > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden />
                )}
                Automatic check: {flags.length === 0 ? "nothing found" : `${flags.length} to look at`}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                The check compares every number in George&apos;s writing with the results on file and with the results
                each point cites, and looks for wording that reads as a diagnosis, a promise or a medicine instruction.
                It is a prompt for your review, not a replacement for it: a clean check does not mean the content is
                clinically right.
              </p>
              {flags.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {flags.map((flag, index) => (
                    <li key={index} className="rounded-md bg-amber-50 p-2.5 text-sm text-amber-950">
                      <p className="font-medium">
                        {FLAG_LABEL[flag.kind]} · {flag.where}
                      </p>
                      <p className="mt-0.5">{flag.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Written by {report.aiModel} on{" "}
                {new Date(report.generatedAt).toLocaleString("en-AU", {
                  timeZone: "Australia/Sydney",
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
                .
              </p>
            </section>

            <section className="rounded-lg border p-4" aria-labelledby="wh-review-clinician">
              <h3 id="wh-review-clinician" className="text-sm font-medium">
                Clinician summary
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">Written for you. The member never sees this.</p>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">
                {report.narrative.clinicianSummary || "None written."}
              </p>
            </section>

            {canEdit && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => setEditing((value) => !value)}>
                    {editing ? "Hide the editor" : "Edit George's writing"}
                  </Button>
                  {editing && (
                    <Button type="button" onClick={() => void saveEdits()} disabled={saving || !dirty}>
                      {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                      Save and check again
                    </Button>
                  )}
                  {dirty && <span className="text-xs text-muted-foreground">Unsaved edits</span>}
                </div>
                {editing && (
                  <NarrativeEditor
                    value={draft}
                    onChange={(next) => {
                      setDraft(next);
                      setDirty(true);
                    }}
                  />
                )}
              </div>
            )}

            <div>
              <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                As the member will see it{dirty ? " (last saved version)" : ""}
              </p>
              <div className="rounded-xl border bg-background p-4 sm:p-6">
                <WholeHealthReportView facts={report.facts} narrative={report.narrative} link={false} />
              </div>
            </div>
          </div>
        ) : (
          <p className="py-8 text-center text-muted-foreground">No report found.</p>
        )}

        <DialogFooter className="gap-2">
          {canHold && (
            <Button
              variant="outline"
              onClick={() => void act("hold", "Report held for consult", "Hold failed")}
              disabled={saving || report?.approvalStatus === "held"}
            >
              Hold for consult
            </Button>
          )}
          {canRelease && (
            <Button onClick={() => void release()} disabled={saving}>
              Publish to member
            </Button>
          )}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
