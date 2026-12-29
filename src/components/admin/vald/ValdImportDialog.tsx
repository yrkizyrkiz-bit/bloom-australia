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
import { ValdReportView as ValdReportPreview } from "@/components/vald/ValdReportView";
import { MAX_VALD_BYTES } from "@/lib/vald/import-policy";
import type { ValdReportData } from "@/lib/vald/report";
import type { ValdReportView } from "@/lib/vald/service";

interface ValdImportDialogProps {
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (report: ValdReportView) => void;
}

interface Draft {
  report: ValdReportData;
  warnings: string[];
  problems: string[];
  birthDate: "match" | "mismatch" | "unknown";
  /** Tiles whose test name the report cut short, by their place in the report. */
  cutShort: number[];
}

/**
 * Import a VALD report from its PDF.
 * The PDF is read into a draft, staff check it against the report, and only then is it saved.
 */
export function ValdImportDialog({ userId, open, onOpenChange, onImported }: ValdImportDialogProps) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setFile(null);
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
    const picked = chosen?.[0] ?? null;
    setDraft(null);
    setChecked(false);
    if (picked && picked.size > MAX_VALD_BYTES) {
      setFile(null);
      setError("The report must be 5 MB or smaller");
      return;
    }
    setError(null);
    setFile(picked);
  };

  const read = async () => {
    if (!file || busy) return;
    setBusy("reading");
    setError(null);
    try {
      const form = new FormData();
      form.append("files", file);
      const response = await fetch(`/api/admin/vald/${encodeURIComponent(userId)}/parse`, {
        method: "POST",
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as Partial<Draft> & { error?: string };
      if (!response.ok || !body.report) {
        setError(body.error || "We could not read that file");
        return;
      }
      setDraft({
        report: body.report,
        warnings: body.warnings ?? [],
        problems: body.problems ?? [],
        birthDate: body.birthDate ?? "unknown",
        cutShort: body.report.tiles.flatMap((tile, index) => (/(\.\.\.|\u2026)$/.test(tile.test) ? [index] : [])),
      });
    } catch {
      setError("We could not read that file");
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!draft || !file || !checked || busy) return;
    setBusy("saving");
    setError(null);
    try {
      const form = new FormData();
      form.append("files", file);
      form.append("report", JSON.stringify(draft.report));
      form.append("checked", "true");
      const response = await fetch(`/api/admin/vald/${encodeURIComponent(userId)}`, {
        method: "POST",
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as { report?: ValdReportView; error?: string };
      if (!response.ok || !body.report) {
        setError(body.error || "We could not save that report");
        return;
      }
      toast.success("VALD numbers saved. Publish them when the member should see them.");
      onImported(body.report);
      reset();
      onOpenChange(false);
    } catch {
      setError("We could not save that report");
    } finally {
      setBusy(null);
    }
  };

  const edit = (changes: Partial<ValdReportData>) => {
    setDraft((current) => (current ? { ...current, report: { ...current.report, ...changes } } : current));
    setChecked(false);
    // A message about the last attempt, such as a date already on file, no longer applies.
    setError(null);
  };

  const rename = (index: number, test: string) => {
    if (!draft) return;
    edit({ tiles: draft.report.tiles.map((tile, at) => (at === index ? { ...tile, test } : tile)) });
  };

  const blocked = draft ? draft.problems.length > 0 : false;
  const unnamed = draft ? draft.report.tiles.some((tile) => tile.test.trim() === "") : false;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-2rem)] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import VALD report</DialogTitle>
          <DialogDescription>
            Choose the report PDF exported from VALD Hub for this member. Nothing is saved until you
            have checked the numbers. Saving keeps the report under review until you publish it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="vald-file">Report PDF</Label>
              <Input
                id="vald-file"
                ref={input}
                type="file"
                accept="application/pdf,.pdf"
                disabled={busy !== null}
                onChange={(event) => choose(event.target.files)}
              />
            </div>
            <Button type="button" onClick={() => void read()} disabled={!file || busy !== null}>
              {busy === "reading" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <FileUp className="mr-2 h-4 w-4" aria-hidden />
              )}
              {draft ? "Read again" : "Read report"}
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
                <Notice tone="red" title="The birth date on this report does not match this member">
                  Check you have the right member and the right report before saving. If you save it,
                  the member will see the results but will not be offered the PDF.
                </Notice>
              )}
              {draft.birthDate === "unknown" && (
                <Notice tone="amber" title="The birth date could not be compared">
                  The report or the member&apos;s file has no birth date. Check the name on the report
                  yourself. The member will see the results but will not be offered the PDF.
                </Notice>
              )}
              {blocked && (
                <Notice tone="red" title="This report did not read cleanly, so it cannot be imported">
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
                  <Label htmlFor="vald-report-date">Report date</Label>
                  <Input
                    id="vald-report-date"
                    type="date"
                    value={draft.report.reportDate}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(event) => edit({ reportDate: event.target.value })}
                  />
                </div>
                {draft.cutShort.map((index) => (
                  <div key={index} className="space-y-1.5">
                    <Label htmlFor={`vald-test-${index}`}>
                      Test name, cut short on the report ({draft.report.tiles[index].metric || `tile ${index + 1}`})
                    </Label>
                    <Input
                      id={`vald-test-${index}`}
                      value={draft.report.tiles[index].test}
                      maxLength={80}
                      onChange={(event) => rename(index, event.target.value)}
                    />
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-border bg-muted/30 p-3 sm:p-4">
                <p className="mb-3 text-sm font-medium text-foreground">
                  What the member will see. Check each number against the report PDF.
                </p>
                <ValdReportPreview report={draft.report} />
              </div>

              <label className="flex items-start gap-3 text-sm text-foreground">
                <Checkbox
                  checked={checked}
                  disabled={blocked}
                  onCheckedChange={(value) => setChecked(value === true)}
                  className="mt-0.5"
                />
                <span>I have checked these numbers against the report, and the report belongs to this member.</span>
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
            disabled={!draft || !checked || blocked || unnamed || !draft.report.reportDate || busy !== null}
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
