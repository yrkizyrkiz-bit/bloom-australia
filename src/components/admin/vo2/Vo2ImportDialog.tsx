"use client";

import { useRef, useState } from "react";
import { AlertTriangle, FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";
import { Vo2ReportView } from "@/components/vo2/Vo2ReportView";
import { MAX_VO2_BYTES, VO2_FILES_HINT } from "@/lib/vo2/import-policy";
import type { Vo2ReportData } from "@/lib/vo2/report";
import type { Vo2TestView } from "@/lib/vo2/service";

interface Vo2ImportDialogProps {
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (test: Vo2TestView) => void;
}

interface Draft {
  report: Vo2ReportData;
  warnings: string[];
  problems: string[];
  birthDate: "match" | "mismatch" | "unknown";
}

/** A whole number typed by staff, or null when the box is empty or out of range. */
function typedNumber(value: string, max: number): number | null {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= max ? Math.round(number) : null;
}

/**
 * Import a VO2 max test from the analyser's two export files.
 * The files are read into a draft, staff check it against the PDF report, and only then is it saved.
 */
export function Vo2ImportDialog({ userId, open, onOpenChange, onImported }: Vo2ImportDialogProps) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setFiles([]);
    setDraft(null);
    setChecked(false);
    setBusy(null);
    setError(null);
    if (input.current) input.current.value = "";
  };

  const close = (next: boolean) => {
    if (busy) return;
    if (!next) reset();
    onOpenChange(next);
  };

  const choose = (chosen: FileList | null) => {
    const list = chosen ? Array.from(chosen) : [];
    setDraft(null);
    setChecked(false);
    if (list.length !== 2) {
      setFiles([]);
      setError(list.length === 0 ? null : VO2_FILES_HINT);
      return;
    }
    if (list.reduce((total, file) => total + file.size, 0) > MAX_VO2_BYTES) {
      setFiles([]);
      setError("The two files must be 2 MB or smaller in total");
      return;
    }
    setError(null);
    setFiles(list);
  };

  const read = async () => {
    if (files.length !== 2 || busy) return;
    setBusy("reading");
    setError(null);
    try {
      const form = new FormData();
      for (const file of files) form.append("files", file);
      const response = await fetch(`/api/admin/vo2/${encodeURIComponent(userId)}/parse`, {
        method: "POST",
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as Partial<Draft> & { error?: string };
      if (!response.ok || !body.report) {
        setError(body.error || "We could not read those files");
        return;
      }
      setDraft({
        report: body.report,
        warnings: body.warnings ?? [],
        problems: body.problems ?? [],
        birthDate: body.birthDate ?? "unknown",
      });
    } catch {
      setError("We could not read those files");
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!draft || !checked || busy) return;
    setBusy("saving");
    setError(null);
    try {
      const form = new FormData();
      for (const file of files) form.append("files", file);
      form.append("report", JSON.stringify(draft.report));
      form.append("checked", "true");
      const response = await fetch(`/api/admin/vo2/${encodeURIComponent(userId)}`, {
        method: "POST",
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as { test?: Vo2TestView; error?: string };
      if (!response.ok || !body.test) {
        setError(body.error || "We could not save that test");
        return;
      }
      toast.success("VO2 numbers saved. Publish them when the member should see them.");
      onImported(body.test);
      reset();
      onOpenChange(false);
    } catch {
      setError("We could not save that test");
    } finally {
      setBusy(null);
    }
  };

  const edit = (changes: Partial<Vo2ReportData>) => {
    setDraft((current) => (current ? { ...current, report: { ...current.report, ...changes } } : current));
    setChecked(false);
    // A message about the last attempt, such as a test already on file, no longer applies.
    setError(null);
  };

  const editCalories = (name: "vt1" | "vt2", value: string) => {
    if (!draft) return;
    const { thresholds } = draft.report;
    edit({
      thresholds: {
        ...thresholds,
        [name]: { ...thresholds[name], caloriesPerHour: typedNumber(value, 5000) },
      },
    });
  };

  const blocked = draft ? draft.problems.length > 0 : false;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-2rem)] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import VO2 max test</DialogTitle>
          <DialogDescription>
            Choose the two files the analyser exports for one test: Details.txt and DataAverage.xlsx.
            Nothing is saved until you have checked the numbers. Saving keeps the test under review until you publish it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="vo2-files">Export files, both at once</Label>
              <Input
                id="vo2-files"
                ref={input}
                type="file"
                accept=".txt,.xlsx,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                multiple
                disabled={busy !== null}
                onChange={(event) => choose(event.target.files)}
              />
            </div>
            <Button type="button" onClick={() => void read()} disabled={files.length !== 2 || busy !== null}>
              {busy === "reading" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <FileUp className="mr-2 h-4 w-4" aria-hidden />
              )}
              {draft ? "Read again" : "Read files"}
            </Button>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}

          {draft && (
            <>
              {draft.birthDate === "mismatch" && (
                <Notice tone="red" title="The birth date in these files does not match this member">
                  Check you have the right member and the right files before saving.
                </Notice>
              )}
              {draft.birthDate === "unknown" && (
                <Notice tone="amber" title="The birth date could not be compared">
                  The files or the member&apos;s file have no birth date. Check the name in Details.txt
                  yourself.
                </Notice>
              )}
              {blocked && (
                <Notice tone="red" title="These files did not read cleanly, so they cannot be imported">
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {draft.problems.slice(0, 8).map((problem) => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                </Notice>
              )}
              {draft.warnings.length > 0 && (
                <Notice tone="amber" title="Check before saving">
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {draft.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </Notice>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="vo2-test-date">Test date</Label>
                  <Input
                    id="vo2-test-date"
                    type="date"
                    value={draft.report.testDate}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(event) => edit({ testDate: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vo2-workout">Workout name, shown to the member</Label>
                  <Input
                    id="vo2-workout"
                    value={draft.report.workoutName ?? ""}
                    maxLength={80}
                    onChange={(event) => edit({ workoutName: event.target.value || null })}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="vo2-notes">Note from the test, shown to the member</Label>
                  <Textarea
                    id="vo2-notes"
                    rows={2}
                    maxLength={400}
                    value={draft.report.notes ?? ""}
                    onChange={(event) => edit({ notes: event.target.value || null })}
                  />
                </div>
              </div>

              <fieldset className="rounded-xl border border-border p-4">
                <legend className="px-1 text-sm font-medium text-foreground">
                  From the PDF report, if you have it
                </legend>
                <p className="text-sm text-muted-foreground">
                  The export files do not hold these three numbers. Copy them from the analyser&apos;s PDF
                  report, or leave them empty and that part of the report is left out.
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="vo2-percentile">VO2 max percentile (%)</Label>
                    <Input
                      id="vo2-percentile"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={100}
                      value={draft.report.percentile ?? ""}
                      onChange={(event) => edit({ percentile: typedNumber(event.target.value, 100) })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vo2-vt1-calories">Calories at VT1 (kcal/hr)</Label>
                    <Input
                      id="vo2-vt1-calories"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={5000}
                      disabled={draft.report.thresholds.vt1.heartRate === null}
                      value={draft.report.thresholds.vt1.caloriesPerHour ?? ""}
                      onChange={(event) => editCalories("vt1", event.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vo2-vt2-calories">Calories at VT2 (kcal/hr)</Label>
                    <Input
                      id="vo2-vt2-calories"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={5000}
                      disabled={draft.report.thresholds.vt2.heartRate === null}
                      value={draft.report.thresholds.vt2.caloriesPerHour ?? ""}
                      onChange={(event) => editCalories("vt2", event.target.value)}
                    />
                  </div>
                </div>
              </fieldset>

              <div className="rounded-xl border border-border bg-muted/30 p-3 sm:p-4">
                <p className="mb-3 text-sm font-medium text-foreground">
                  What the member will see. Check each number against the PDF report.
                </p>
                <Vo2ReportView report={draft.report} />
              </div>

              <label className="flex items-start gap-3 text-sm text-foreground">
                <Checkbox
                  checked={checked}
                  disabled={blocked}
                  onCheckedChange={(value) => setChecked(value === true)}
                  className="mt-0.5"
                />
                <span>I have checked these numbers against the report, and the test belongs to this member.</span>
              </label>
            </>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => close(false)} disabled={busy !== null}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void save()}
            disabled={!draft || !checked || blocked || !draft.report.testDate || busy !== null}
          >
            {busy === "saving" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Save to member&apos;s file
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Notice({
  tone,
  title,
  children,
}: {
  tone: "red" | "amber";
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role={tone === "red" ? "alert" : "status"}
      className={
        tone === "red"
          ? "flex gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900"
          : "flex gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900"
      }
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <div>{children}</div>
      </div>
    </div>
  );
}
