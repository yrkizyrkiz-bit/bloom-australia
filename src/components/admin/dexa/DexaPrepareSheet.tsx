"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  missingHistoryCoverageError,
  missingHistoryError,
  narrativeQualityError,
  optionalHistoryError,
} from "@/lib/dexa/spec-facts";
import { narrativeCoverageError, narrativeShapeError } from "@/lib/dexa/spec-verify";
import type { DexaScanView } from "@/lib/dexa/service";
import type { DexaSpecAnalysis, DexaSpecMemberContext, DexaSpecNarrative, DexaSpecTargets } from "@/lib/dexa/spec-types";
import { dayKeyLabel } from "@/lib/portal/date-labels";

interface DexaPrepareSheetProps {
  userId: string;
  scan: DexaScanView | null;
  analysis: DexaSpecAnalysis | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}

async function readApiBody<T extends { error?: string }>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text.trim()) {
    return {
      error:
        response.status === 504 || response.status === 502
          ? "The interpretation draft timed out. Try Prepare report again."
          : `The interpretation draft could not be written (${response.status}).`,
    } as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    if (response.status === 504 || response.status === 502 || /timed? ?out|FUNCTION_INVOCATION_TIMEOUT/i.test(text)) {
      return { error: "The interpretation draft timed out. Try Prepare report again." } as T;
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
      coverageWarning?: string | null;
      generating?: boolean;
      jobId?: string;
      error?: string;
    }>(response);
    if (response.status === 202 || body.generating) continue;
    return { response, body };
  }
  return {
    response: new Response(null, { status: 504 }),
    body: { error: "The interpretation draft timed out. Try Prepare report again." },
  };
}

/** Stage 2 and 3: Claude writes the report, staff edit it, then approve and publish. */
export function DexaPrepareSheet({ userId, scan, analysis: stored, open, onOpenChange, onChanged }: DexaPrepareSheetProps) {
  const [analysis, setAnalysis] = useState<DexaSpecAnalysis | null>(stored);
  const [narrative, setNarrative] = useState<DexaSpecNarrative | null>(stored?.narrative ?? null);
  const [context, setContext] = useState<DexaSpecMemberContext | null>(null);
  const [targets, setTargets] = useState<DexaSpecTargets | null>(null);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"preparing" | "saving" | "publishing" | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [ignoreOptionalHistory, setIgnoreOptionalHistory] = useState(false);
  const [ignoreMissingHistory, setIgnoreMissingHistory] = useState(false);
  const [acceptQualityWarnings, setAcceptQualityWarnings] = useState(false);
  const [coverageWarning, setCoverageWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAnalysis(stored);
    setNarrative(stored?.narrative ?? null);
    setError(null);
    setUnmatched([]);
    setIgnoreOptionalHistory(false);
    setIgnoreMissingHistory(false);
    setAcceptQualityWarnings(false);
    setCoverageWarning(null);
  }, [open, stored, scan?.id]);

  useEffect(() => {
    if (busy !== "preparing") {
      setElapsed(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  const prepare = async (ignoreMissing: boolean) => {
    if (!scan || busy) return;
    setBusy("preparing");
    setError(null);
    try {
      let response = await fetch(`/api/admin/dexa/${encodeURIComponent(userId)}/draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report: scan.report,
          previous: analysis,
          ignoreOptionalHistory: ignoreMissing,
          ignoreMissingHistory: ignoreMissing,
        }),
      });
      let body = await readApiBody<{
        analysis?: DexaSpecAnalysis;
        unmatched?: string[];
        context?: DexaSpecMemberContext;
        targets?: DexaSpecTargets;
        qualityWarning?: string | null;
        coverageWarning?: string | null;
        generating?: boolean;
        jobId?: string;
        error?: string;
      }>(response);
      if (response.status === 202 && body.jobId) {
        const polled = await pollDraftJob(userId, body.jobId);
        response = polled.response;
        body = polled.body;
      }
      if (!response.ok || !body.analysis) {
        setError(body.error || `The interpretation draft could not be written (${response.status}).`);
        return;
      }
      setAnalysis(body.analysis);
      setNarrative(body.analysis.narrative);
      setUnmatched(body.unmatched ?? []);
      setContext(body.context ?? null);
      setTargets(body.targets ?? null);
      setIgnoreOptionalHistory(ignoreMissing);
      setIgnoreMissingHistory(ignoreMissing);
      setAcceptQualityWarnings(false);
      setCoverageWarning(ignoreMissing ? null : body.coverageWarning ?? null);

      const saved = await fetch(
        `/api/admin/dexa/${encodeURIComponent(userId)}/${encodeURIComponent(scan.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "draft",
            analysis: body.analysis,
            narrative: body.analysis.narrative,
          }),
        }
      );
      const savedBody = (await saved.json().catch(() => ({}))) as { error?: string };
      if (!saved.ok) {
        setError(savedBody.error || "The draft was written, but it could not be saved.");
        return;
      }
      toast.success("DEXA report prepared. Review and edit it before publishing.");
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The interpretation draft could not be written.");
    } finally {
      setBusy(null);
    }
  };

  const save = async (publish: boolean) => {
    if (!scan || !analysis || !narrative || busy) return;
    setBusy(publish ? "publishing" : "saving");
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/dexa/${encodeURIComponent(userId)}/${encodeURIComponent(scan.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: publish ? "publish" : "draft",
            analysis,
            narrative,
            ignoreOptionalHistory,
            ignoreMissingHistory,
            ignoreQuality: acceptQualityWarnings,
          }),
        }
      );
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error || (publish ? "We could not publish that report" : "We could not save those edits"));
        return;
      }
      toast.success(publish ? "DEXA analysis published to the member" : "DEXA report edits saved");
      onChanged();
      if (publish) onOpenChange(false);
    } catch {
      setError(publish ? "We could not publish that report" : "We could not save those edits");
    } finally {
      setBusy(null);
    }
  };

  const shapeError = narrative ? narrativeShapeError(narrative) : null;
  const qualityWarning = narrative && analysis ? narrativeQualityError(narrative, analysis.metrics) : null;
  const coverageError =
    narrative && analysis && context && targets
      ? narrativeCoverageError(narrative, analysis.metrics, context, targets, {
          ignoreQuality: true,
          ignoreMissingHistory,
        })
      : null;
  const historyCoverageWarning =
    coverageWarning ?? (coverageError && missingHistoryCoverageError(coverageError) ? coverageError : null);
  const canResumeMissingHistory = Boolean(
    (error && (missingHistoryError(error) || optionalHistoryError(error) || missingHistoryCoverageError(error))) ||
      (historyCoverageWarning && !ignoreMissingHistory)
  );
  const published = scan?.state === "published";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex h-full w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-2xl">
        <SheetHeader className="border-b border-border px-5 py-4 pr-12 text-left">
          <SheetTitle>Prepare DEXA report</SheetTitle>
          <SheetDescription>
            {scan
              ? `Write, edit, then approve the ${dayKeyLabel(scan.scanDate)} report. The member sees it only after you publish.`
              : "Write, edit, then approve the report."}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {busy === "preparing" && (
            <div role="status" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Claude is writing the report
              </p>
              <p className="mt-1 text-muted-foreground">{elapsed}s elapsed. This can take a couple of minutes.</p>
            </div>
          )}
          {error && (
            <div role="alert" className="space-y-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <p>{error}</p>
              {canResumeMissingHistory && (
                <>
                  <p>Resume to continue without the missing goals or Health background. You can edit the wording before publishing.</p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (narrative && (historyCoverageWarning || missingHistoryCoverageError(error))) {
                        setIgnoreMissingHistory(true);
                        setIgnoreOptionalHistory(true);
                        setCoverageWarning(null);
                        setError(null);
                        return;
                      }
                      void prepare(true);
                    }}
                    disabled={busy !== null}
                  >
                    Resume
                  </Button>
                </>
              )}
            </div>
          )}
          {historyCoverageWarning && narrative && !ignoreMissingHistory && !error && (
            <div role="alert" className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p>{historyCoverageWarning}</p>
              <p>Resume to continue without the missing goals or Health background. You can edit the wording before publishing.</p>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setIgnoreMissingHistory(true);
                  setIgnoreOptionalHistory(true);
                  setCoverageWarning(null);
                }}
                disabled={busy !== null}
              >
                Resume
              </Button>
            </div>
          )}
          {qualityWarning && narrative && !acceptQualityWarnings && (
            <div role="alert" className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p>{qualityWarning}</p>
              <p>Resume to keep this draft. You can edit the wording before publishing.</p>
              <Button type="button" size="sm" onClick={() => setAcceptQualityWarnings(true)} disabled={busy !== null}>
                Resume
              </Button>
            </div>
          )}
          {!narrative ? (
            <p className="text-sm text-muted-foreground">
              The scan numbers are saved. Prepare the written report when you are ready. This step uses Claude and can take a couple of minutes.
            </p>
          ) : (
            <div className="space-y-3">
              {unmatched.length > 0 && (
                <p className="text-sm text-red-800">The draft uses numbers that are not on the scan: {unmatched.join(", ")}</p>
              )}
              {shapeError && <p className="text-sm text-red-800">{shapeError}</p>}
              {coverageError && !missingHistoryCoverageError(coverageError) && (
                <p className="text-sm text-red-800">{coverageError}</p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="prepare-summary">Overall summary</Label>
                <Textarea
                  id="prepare-summary"
                  rows={4}
                  value={narrative.overallSummary}
                  disabled={published || busy !== null}
                  onChange={(event) => setNarrative({ ...narrative, overallSummary: event.target.value })}
                />
              </div>
              {narrative.categories.map((category, index) => (
                <div key={category.key} className="space-y-1.5">
                  <Label>{category.label} interpretation</Label>
                  <Textarea
                    rows={4}
                    value={category.interpretation.join("\n\n")}
                    disabled={published || busy !== null}
                    onChange={(event) => {
                      const parts = event.target.value.split(/\n\n/);
                      const next = [...narrative.categories];
                      next[index] = { ...category, interpretation: [parts[0] ?? "", parts[1] ?? parts[0] ?? ""] };
                      setNarrative({ ...narrative, categories: next });
                    }}
                  />
                  <Label>{category.label} recommendations</Label>
                  <Textarea
                    rows={6}
                    value={category.recommendations.join("\n")}
                    disabled={published || busy !== null}
                    onChange={(event) => {
                      const next = [...narrative.categories];
                      next[index] = {
                        ...category,
                        recommendations: event.target.value.split("\n").map((line) => line.trim()).filter(Boolean),
                      };
                      setNarrative({ ...narrative, categories: next });
                    }}
                  />
                </div>
              ))}
              <div className="space-y-1.5">
                <Label htmlFor="prepare-next">Next steps</Label>
                <Textarea
                  id="prepare-next"
                  rows={3}
                  value={narrative.nextSteps}
                  disabled={published || busy !== null}
                  onChange={(event) => setNarrative({ ...narrative, nextSteps: event.target.value })}
                />
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy !== null}>
            Close
          </Button>
          {!published && (
            <Button type="button" variant="outline" onClick={() => void prepare(ignoreMissingHistory)} disabled={busy !== null}>
              {busy === "preparing" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {narrative ? "Prepare again" : "Prepare report"}
            </Button>
          )}
          {!published && narrative && (
            <>
              <Button type="button" variant="outline" onClick={() => void save(false)} disabled={busy !== null}>
                {busy === "saving" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                Save edits
              </Button>
              <Button
                type="button"
                onClick={() => void save(true)}
                disabled={
                  busy !== null ||
                  Boolean(shapeError) ||
                  unmatched.length > 0 ||
                  (Boolean(qualityWarning) && !acceptQualityWarnings) ||
                  (Boolean(historyCoverageWarning) && !ignoreMissingHistory)
                }
              >
                {busy === "publishing" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                Approve and publish
              </Button>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
