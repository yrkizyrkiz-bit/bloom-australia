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
import { DexaReportView, type DexaImage } from "@/components/dexa/DexaReportView";
import { MAX_DEXA_BYTES, MAX_DEXA_FILES } from "@/lib/dexa/import-policy";
import type { DexaReportData } from "@/lib/dexa/report";
import type { DexaScanView } from "@/lib/dexa/service";

interface DexaImportDialogProps {
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (scan: DexaScanView) => void;
}

interface Draft {
  report: DexaReportData;
  images: DexaImage[];
  warnings: string[];
  problems: string[];
  birthDate: "match" | "mismatch" | "unknown";
}

/**
 * Import a DEXA scan from the provider's PDF.
 * The file is read into a draft, staff check it against the report, and only then is it saved.
 */
export function DexaImportDialog({ userId, open, onOpenChange, onImported }: DexaImportDialogProps) {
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
    if (list.length > MAX_DEXA_FILES) {
      setFiles([]);
      setError(`Choose up to ${MAX_DEXA_FILES} files for one scan`);
      return;
    }
    if (list.reduce((total, file) => total + file.size, 0) > MAX_DEXA_BYTES) {
      setFiles([]);
      setError("The report files must be 5 MB or smaller in total");
      return;
    }
    setError(null);
    setFiles(list);
  };

  const read = async () => {
    if (files.length === 0 || busy) return;
    setBusy("reading");
    setError(null);
    try {
      const form = new FormData();
      for (const file of files) form.append("files", file);
      const response = await fetch(`/api/admin/dexa/${encodeURIComponent(userId)}/parse`, {
        method: "POST",
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as Partial<Draft> & { error?: string };
      if (!response.ok || !body.report) {
        setError(body.error || "We could not read that report");
        return;
      }
      setDraft({
        report: body.report,
        images: body.images ?? [],
        warnings: body.warnings ?? [],
        problems: body.problems ?? [],
        birthDate: body.birthDate ?? "unknown",
      });
    } catch {
      setError("We could not read that report");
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
      const response = await fetch(`/api/admin/dexa/${encodeURIComponent(userId)}`, {
        method: "POST",
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as { scan?: DexaScanView; error?: string };
      if (!response.ok || !body.scan) {
        setError(body.error || "We could not save that scan");
        return;
      }
      toast.success("DEXA scan added to the member's file");
      onImported(body.scan);
      reset();
      onOpenChange(false);
    } catch {
      setError("We could not save that scan");
    } finally {
      setBusy(null);
    }
  };

  const edit = (changes: Partial<DexaReportData>) => {
    setDraft((current) => (current ? { ...current, report: { ...current.report, ...changes } } : current));
    setChecked(false);
    // A message about the last attempt, such as a date already on file, no longer applies.
    setError(null);
  };

  const blocked = draft ? draft.problems.length > 0 : false;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-2rem)] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import DEXA scan</DialogTitle>
          <DialogDescription>
            Choose the original PDF from the scan provider. If the trend page came as a separate file,
            choose it as well. Nothing is saved until you have checked the numbers.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="dexa-files">Report PDF</Label>
              <Input
                id="dexa-files"
                ref={input}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                disabled={busy !== null}
                onChange={(event) => choose(event.target.files)}
              />
            </div>
            <Button type="button" onClick={() => void read()} disabled={files.length === 0 || busy !== null}>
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
                  Check you have the right member and the right file before saving.
                </Notice>
              )}
              {draft.birthDate === "unknown" && (
                <Notice tone="amber" title="The birth date could not be compared">
                  The report or the member&apos;s file has no birth date. Check the name on the report
                  yourself.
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
                  <Label htmlFor="dexa-scan-date">Scan date</Label>
                  <Input
                    id="dexa-scan-date"
                    type="date"
                    value={draft.report.scanDate}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(event) => edit({ scanDate: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dexa-provider">Scan provider</Label>
                  <Input
                    id="dexa-provider"
                    value={draft.report.provider ?? ""}
                    maxLength={120}
                    onChange={(event) => edit({ provider: event.target.value || null })}
                  />
                </div>
                {draft.report.printed.comments !== null && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="dexa-comments">Provider&apos;s comments, shown to the member as theirs</Label>
                    <Textarea
                      id="dexa-comments"
                      rows={2}
                      maxLength={600}
                      value={draft.report.printed.comments}
                      onChange={(event) =>
                        edit({ printed: { ...draft.report.printed, comments: event.target.value } })
                      }
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border bg-muted/30 p-3 sm:p-4">
                <p className="mb-3 text-sm font-medium text-foreground">
                  What the member will see. Check each number against the report.
                </p>
                <DexaReportView report={draft.report} images={draft.images} trends={[]} />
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
            disabled={!draft || !checked || blocked || !draft.report.scanDate || busy !== null}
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
