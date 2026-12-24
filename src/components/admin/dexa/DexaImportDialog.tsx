"use client";

import { useEffect, useRef, useState } from "react";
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
import type { DexaSpecAnalysis, DexaSpecMemberContext, DexaSpecNarrative, DexaSpecTargets } from "@/lib/dexa/spec-types";
import { narrativeQualityError, optionalHistoryError } from "@/lib/dexa/spec-facts";
import { narrativeCoverageError, narrativeShapeError } from "@/lib/dexa/spec-verify";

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

async function readApiBody<T extends { error?: string }>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text.trim()) {
    return {
      error:
        response.status === 504 || response.status === 502
          ? "The interpretation draft timed out. Try Read report again."
          : `The interpretation draft could not be written (${response.status}).`,
    } as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    if (response.status === 504 || response.status === 502 || /timed? ?out|FUNCTION_INVOCATION_TIMEOUT/i.test(text)) {
      return { error: "The interpretation draft timed out. Try Read report again." } as T;
    }
    return { error: `The interpretation draft could not be written (${response.status}).` } as T;
  }
}

async function pollDraftJob(userId: string, jobId: string) {
  const deadline = Date.now() + 8 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
    const response = await fetch(
      `/api/admin/dexa/${encodeURIComponent(userId)}/draft?jobId=${encodeURIComponent(jobId)}`
    );
    const body = await readApiBody<{
      analysis?: DexaSpecAnalysis;
      unmatched?: string[];
      context?: DexaSpecMemberContext;
      targets?: DexaSpecTargets;
      qualityWarning?: string | null;
      generating?: boolean;
      jobId?: string;
      error?: string;
    }>(response);
    if (response.status === 202 || body.generating) continue;
    return { response, body };
  }
  return {
    response: new Response(null, { status: 504 }),
    body: { error: "The interpretation draft timed out. Try Read report again." },
  };
}

/**
 * Import a DEXA scan from the provider's PDF.
 * The file is read into a draft, staff check it against the report, and only then is it saved.
 */
export function DexaImportDialog({ userId, open, onOpenChange, onImported }: DexaImportDialogProps) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [analysis, setAnalysis] = useState<DexaSpecAnalysis | null>(null);
  const [narrative, setNarrative] = useState<DexaSpecNarrative | null>(null);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [draftContext, setDraftContext] = useState<DexaSpecMemberContext | null>(null);
  const [draftTargets, setDraftTargets] = useState<DexaSpecTargets | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState<"reading" | "drafting" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ignoreOptionalHistory, setIgnoreOptionalHistory] = useState(false);
  const [qualityWarning, setQualityWarning] = useState<string | null>(null);
  const [acceptQualityWarnings, setAcceptQualityWarnings] = useState(false);

  const reset = () => {
    setFiles([]);
    setDraft(null);
    setAnalysis(null);
    setNarrative(null);
    setUnmatched([]);
    setDraftContext(null);
    setDraftTargets(null);
    setChecked(false);
    setBusy(null);
    setError(null);
    setIgnoreOptionalHistory(false);
    setQualityWarning(null);
    setAcceptQualityWarnings(false);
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

  const writeDraft = async (
    report: DexaReportData,
    previous: DexaSpecAnalysis | null,
    ignoreOptional: boolean
  ) => {
    const requestDraft = () =>
      fetch(`/api/admin/dexa/${encodeURIComponent(userId)}/draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report, previous, ignoreOptionalHistory: ignoreOptional }),
      });
    let drafted = await requestDraft();
    if (drafted.status === 502 || drafted.status === 503 || drafted.status === 504) {
      drafted = await requestDraft();
    }
    let draftBody = await readApiBody<{
      analysis?: DexaSpecAnalysis;
      unmatched?: string[];
      context?: DexaSpecMemberContext;
      targets?: DexaSpecTargets;
      qualityWarning?: string | null;
      generating?: boolean;
      jobId?: string;
      error?: string;
    }>(drafted);
    if (drafted.status === 202 && draftBody.jobId) {
      const polled = await pollDraftJob(userId, draftBody.jobId);
      drafted = polled.response;
      draftBody = polled.body;
    }
    if (!drafted.ok || !draftBody.analysis) {
      setError(draftBody.error || `The interpretation draft could not be written (${drafted.status}).`);
      return false;
    }
    setAnalysis(draftBody.analysis);
    setNarrative(draftBody.analysis.narrative);
    setUnmatched(draftBody.unmatched ?? []);
    setDraftContext(draftBody.context ?? null);
    setDraftTargets(draftBody.targets ?? null);
    setQualityWarning(draftBody.qualityWarning ?? null);
    setAcceptQualityWarnings(false);
    return true;
  };

  const read = async () => {
    if (files.length === 0 || busy) return;
    setBusy("reading");
    setError(null);
    setIgnoreOptionalHistory(false);
    setQualityWarning(null);
    setAcceptQualityWarnings(false);
    setAnalysis(null);
    setNarrative(null);
    setUnmatched([]);
    setDraftContext(null);
    setDraftTargets(null);
    setChecked(false);
    let parsed = false;
    try {
      const form = new FormData();
      for (const file of files) form.append("files", file);
      const response = await fetch(`/api/admin/dexa/${encodeURIComponent(userId)}/parse`, {
        method: "POST",
        body: form,
      });
      const body = await readApiBody<Partial<Draft> & { error?: string }>(response);
      if (!response.ok || !body.report) {
        setError(body.error || "We could not read that report");
        return;
      }
      const nextDraft = {
        report: body.report,
        images: body.images ?? [],
        warnings: body.warnings ?? [],
        problems: body.problems ?? [],
        birthDate: body.birthDate ?? "unknown",
      };
      setDraft(nextDraft);
      parsed = true;
      setBusy("drafting");
      await writeDraft(nextDraft.report, null, false);
    } catch (caught) {
      setError(
        parsed
          ? caught instanceof Error
            ? caught.message
            : "The interpretation draft could not be written."
          : "We could not read that report"
      );
    } finally {
      setBusy(null);
    }
  };

  const regenerate = async () => {
    if (!draft || busy) return;
    setBusy("drafting");
    setError(null);
    try {
      await writeDraft(draft.report, analysis, ignoreOptionalHistory);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The interpretation draft could not be written.");
    } finally {
      setBusy(null);
    }
  };

  const resume = async () => {
    if (!draft || busy) return;
    const qualityStop = narrative && analysis ? narrativeQualityError(narrative, analysis.metrics) : qualityWarning;
    if (qualityStop && analysis && narrative) {
      setAcceptQualityWarnings(true);
      setError(null);
      return;
    }
    setIgnoreOptionalHistory(true);
    setBusy("drafting");
    setError(null);
    try {
      await writeDraft(draft.report, analysis, true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The interpretation draft could not be written.");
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
      form.append("publish", "true");
      if (analysis) form.append("analysis", JSON.stringify(analysis));
      if (narrative) form.append("narrative", JSON.stringify(narrative));
      if (ignoreOptionalHistory) form.append("ignoreOptionalHistory", "true");
      if (acceptQualityWarnings) form.append("ignoreQuality", "true");
      const response = await fetch(`/api/admin/dexa/${encodeURIComponent(userId)}`, {
        method: "POST",
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as { scan?: DexaScanView; error?: string };
      if (!response.ok || !body.scan) {
        setError(body.error || "We could not save that scan");
        return;
      }
      toast.success("DEXA analysis published to the member");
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

  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!busy) {
      setElapsed(0);
      return;
    }
    const started = Date.now();
    setElapsed(0);
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  const blocked = draft ? draft.problems.length > 0 : false;
  const shapeError = narrative ? narrativeShapeError(narrative) : null;
  const liveQualityWarning =
    narrative && analysis ? narrativeQualityError(narrative, analysis.metrics) : qualityWarning;
  const coverageError =
    narrative && analysis && draftContext && draftTargets
      ? narrativeCoverageError(narrative, analysis.metrics, draftContext, draftTargets, {
          ignoreQuality: true,
        })
      : null;
  const qualityBlocked = Boolean(liveQualityWarning) && !acceptQualityWarnings;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-2rem)] max-w-5xl overflow-x-hidden overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import DEXA scan</DialogTitle>
          <DialogDescription>
            Choose the original PDF from the scan provider. If the trend page came as a separate file,
            choose it as well. Nothing is published until you have checked the numbers and the draft.
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-5">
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
              {busy === "reading" || busy === "drafting" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <FileUp className="mr-2 h-4 w-4" aria-hidden />
              )}
              {busy === "drafting" ? "Writing draft" : draft ? "Read again" : "Read report"}
            </Button>
          </div>

          {busy && <ImportProgress busy={busy} elapsed={elapsed} />}

          {error && (
            <div role="alert" className="space-y-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <p>{error}</p>
              {optionalHistoryError(error) && draft && (
                <div className="space-y-2">
                  <p>Some members take no medications or have no specialist care. Resume to continue without those unanswered fields.</p>
                  <Button type="button" size="sm" onClick={() => void resume()} disabled={busy !== null}>
                    Resume
                  </Button>
                </div>
              )}
            </div>
          )}

          {liveQualityWarning && analysis && narrative && !acceptQualityWarnings && (
            <div role="alert" className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p>{liveQualityWarning}</p>
              <p>Resume to keep this draft. The reviewing doctor can edit the wording later.</p>
              <Button type="button" size="sm" onClick={() => void resume()} disabled={busy !== null}>
                Resume
              </Button>
            </div>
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

              {analysis?.boneAlert && (
                <Notice tone="red" title="Bone density needs a close look">
                  A spine or hip score is out of range, or a t-score is at or below −2.5.
                </Notice>
              )}
              {analysis && (
                <div className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">Derived metrics and draft interpretation</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void regenerate()} disabled={busy !== null}>
                      {busy === "drafting" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                      Regenerate
                    </Button>
                  </div>
                  {analysis.mismatches.length > 0 && (
                    <Notice tone="amber" title="Printed values differ from the calculated ones by more than 2%">
                      <ul className="mt-1 list-disc pl-5">
                        {analysis.mismatches.map((row) => (
                          <li key={row.key}>
                            {row.key}: printed {row.printed}, calculated {row.calculated.toFixed(2)}
                          </li>
                        ))}
                      </ul>
                    </Notice>
                  )}
                  {unmatched.length > 0 && (
                    <Notice tone="red" title="The draft uses numbers that are not on the scan">
                      {unmatched.join(", ")}
                    </Notice>
                  )}
                  {shapeError && (
                    <Notice tone="red" title="The draft is not ready to publish">
                      {shapeError}
                    </Notice>
                  )}
                  {coverageError && (
                    <Notice tone="red" title="The draft left out scan data">
                      {coverageError}
                    </Notice>
                  )}
                  <ul className="grid gap-1 text-sm sm:grid-cols-2">
                    {analysis.metrics.map((metric) => (
                      <li key={metric.key} className={metric.mismatch ? "text-amber-800" : undefined}>
                        {metric.label}: {metric.display} {metric.unit}
                        {metric.status ? ` · ${metric.status.replace("_", " ")}` : ""}
                      </li>
                    ))}
                  </ul>
                  {narrative && (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="dexa-summary">Overall summary</Label>
                        <Textarea
                          id="dexa-summary"
                          rows={4}
                          value={narrative.overallSummary}
                          onChange={(event) => setNarrative({ ...narrative, overallSummary: event.target.value })}
                        />
                      </div>
                      {narrative.categories.map((category, index) => (
                        <div key={category.key} className="space-y-1.5">
                          <Label>{category.label} interpretation</Label>
                          <Textarea
                            rows={3}
                            value={category.interpretation.join("\n\n")}
                            onChange={(event) => {
                              const parts = event.target.value.split(/\n\n/);
                              const next = [...narrative.categories];
                              next[index] = {
                                ...category,
                                interpretation: [parts[0] ?? "", parts[1] ?? parts[0] ?? ""],
                              };
                              setNarrative({ ...narrative, categories: next });
                            }}
                          />
                          <Label>{category.label} recommendations</Label>
                          <Textarea
                            rows={6}
                            value={category.recommendations.join("\n")}
                            onChange={(event) => {
                              const next = [...narrative.categories];
                              next[index] = {
                                ...category,
                                recommendations: event.target.value.split("\n").map((line) => line.trim()).filter(Boolean),
                              };
                              setNarrative({ ...narrative, categories: next });
                            }}
                          />
                          <p className="text-xs text-muted-foreground">
                            {category.recommendations.length} recommendation{category.recommendations.length === 1 ? "" : "s"}. Each category needs four or five.
                          </p>
                        </div>
                      ))}
                      <div className="space-y-1.5">
                        <Label htmlFor="dexa-next">Next steps</Label>
                        <Textarea
                          id="dexa-next"
                          rows={3}
                          value={narrative.nextSteps}
                          onChange={(event) => setNarrative({ ...narrative, nextSteps: event.target.value })}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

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
            disabled={!draft || !analysis || !narrative || !checked || blocked || unmatched.length > 0 || Boolean(shapeError) || Boolean(coverageError) || qualityBlocked || !draft.report.scanDate || busy !== null}
          >
            {busy === "saving" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Publish to member
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function elapsedLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s elapsed`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes} min ${rest}s elapsed`;
}

function ImportProgress({
  busy,
  elapsed,
}: {
  busy: "reading" | "drafting" | "saving";
  elapsed: number;
}) {
  const title =
    busy === "reading"
      ? "Reading the report"
      : busy === "drafting"
        ? "Claude is processing the scan data"
        : "Publishing the report";
  const detail =
    busy === "reading"
      ? "Checking the PDF and extracting the numbers."
      : busy === "drafting"
        ? "Writing the interpretation and recommendations. This can take a couple of minutes. Please keep this window open."
        : "Saving the checked report to the member file.";

  return (
    <div role="status" aria-live="polite" className="w-full min-w-0 rounded-xl border border-border bg-muted/40 px-4 py-3">
      <div className="flex items-start gap-3">
        <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-foreground">{title}</p>
            <p className="text-xs tabular-nums text-muted-foreground">{elapsedLabel(elapsed)}</p>
          </div>
          <p className="text-sm text-muted-foreground">{detail}</p>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full w-full animate-pulse rounded-full bg-primary/80" />
          </div>
        </div>
      </div>
    </div>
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
