"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, FileQuestion, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { StatusBadge } from "@/components/portal/status/StatusBadge";
import { URGENCY_LABEL } from "@/lib/biomarkers/status/vocabulary";
import { downloadTextFile } from "@/lib/portal/download";
import { biomarkerRoute, MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { HealthCheckRecordSummary } from "@/lib/health-check/fulfilment-shared";
import {
  filterRecordGroups,
  parseRecordId,
  recordFileName,
  recordToCsv,
  type HealthRecord,
  type HealthRecordGroup,
  type HealthRecordRow,
  type RecordCounts,
} from "@/lib/portal/records";

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; record: HealthRecord };

function useRecord(recordId: string | null) {
  const [state, setState] = useState<LoadState>(
    recordId ? { status: "loading" } : { status: "missing" }
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!recordId) {
      setState({ status: "missing" });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading" });
    fetch(`/api/portal/records?id=${encodeURIComponent(recordId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 404) return setState({ status: "missing" });
        if (!response.ok) return setState({ status: "error" });
        const body = (await response.json()) as { record?: HealthRecord };
        setState(body.record ? { status: "ready", record: body.record } : { status: "missing" });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ status: "error" });
      });
    return () => controller.abort();
  }, [recordId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}

/** One record: every result from a single blood test, with a download. */
export function RecordDetail({ recordId: rawRecordId }: { recordId: string }) {
  const recordId = parseRecordId(rawRecordId);
  const panelKey = useSearchParams().get("panel");
  const { state, retry } = useRecord(recordId);
  const [query, setQuery] = useState("");
  const [onlyOutOfRange, setOnlyOutOfRange] = useState(false);

  const record = state.status === "ready" ? state.record : null;
  const [healthCheck, setHealthCheck] = useState<HealthCheckRecordSummary | null>(null);

  useEffect(() => {
    if (!recordId) {
      setHealthCheck(null);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/portal/health-check/by-date?date=${encodeURIComponent(recordId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return setHealthCheck(null);
        const body = (await response.json()) as { record?: HealthCheckRecordSummary | null };
        setHealthCheck(body.record ?? null);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setHealthCheck(null);
      });
    return () => controller.abort();
  }, [recordId]);
  const focused = useMemo(() => {
    if (!record || !panelKey) return null;
    return record.groups.find((group) => group.key === panelKey) ?? null;
  }, [record, panelKey]);
  const groups = useMemo(() => {
    const source = focused ? [focused] : (record?.groups ?? []);
    return filterRecordGroups(source, query, onlyOutOfRange);
  }, [record, focused, query, onlyOutOfRange]);

  if (state.status === "loading") return <ListPageSkeleton label="Loading this record" rows={8} />;

  if (state.status === "error") {
    return <PortalErrorState title="We could not load this record" onRetry={retry} />;
  }

  if (!record) {
    return (
      <PortalEmptyState
        icon={FileQuestion}
        title="We could not find that record"
        message="It may have been moved, or the link may be incomplete. Your other records are safe."
        action={
          <Button asChild className="rounded-full">
            <Link href={MEMBER_ROUTES.records}>Back to records</Link>
          </Button>
        }
      />
    );
  }

  const shown = focused
    ? { ...record, title: focused.name, groups: [focused] }
    : record;
  const counts = focused ? countsFor(focused) : record.counts;

  const download = () => {
    const fileName = focused
      ? recordFileName(shown).replace(/\.csv$/, `-${focused.key}.csv`)
      : recordFileName(shown);
    const ok = downloadTextFile(fileName, recordToCsv(shown), "text/csv;charset=utf-8");
    if (ok) toast.success("Your results have been downloaded.");
    else toast.error("We could not create the download. Please try again.");
  };

  const shownRows = groups.reduce((total, group) => total + group.rows.length, 0);

  return (
    <div className="space-y-6">
      <PortalPageHeader
        title={shown.title}
        description={
          <>
            {`${focused ? "From the blood test on " : "Sample taken "}${record.dateLabel}${
              !focused && record.latest ? ". This is your most recent test." : "."
            }`}
            {focused ? (
              <>
                {" "}
                <Link href={record.href} className="font-medium text-primary underline-offset-4 hover:underline">
                  All panels
                </Link>
              </>
            ) : null}
          </>
        }
        actions={
          <Button type="button" variant="outline" className="rounded-full" onClick={download}>
            <Download className="mr-2 h-4 w-4" aria-hidden />
            Download results
          </Button>
        }
      />

      {healthCheck ? (
        <p className="text-sm text-muted-foreground">
          Linked to your{" "}
          <Link href={healthCheck.recordHref} className="font-medium text-primary underline-offset-4 hover:underline">
            Health Check record
          </Link>
          {healthCheck.doctorReportHref ? (
            <>
              {" "}
              and{" "}
              <Link
                href={healthCheck.doctorReportHref}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                doctor report
              </Link>
            </>
          ) : null}
          .
        </p>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <CountTile label="Results" value={counts.tested} />
        <CountTile label="Optimal" value={counts.optimal} />
        <CountTile label="Suboptimal" value={counts.suboptimal} />
        <CountTile label="Out of range" value={counts.outOfRange} />
      </dl>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search this record"
            aria-label="Search this record"
            className="h-10 rounded-full pl-9"
          />
        </div>
        {counts.outOfRange > 0 && (
          <button
            type="button"
            onClick={() => setOnlyOutOfRange((value) => !value)}
            aria-pressed={onlyOutOfRange}
            className={cn(
              "h-10 shrink-0 rounded-full border px-4 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              onlyOutOfRange
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            )}
          >
            Out of range only
          </button>
        )}
      </div>

      <p className="sr-only" aria-live="polite">
        {shownRows} {shownRows === 1 ? "result" : "results"} shown
      </p>

      {groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          No results match. Clear the search to see the whole record.
        </p>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.key} id={`panel-${group.key}`} aria-label={group.name} className="scroll-mt-24 space-y-2">
              {focused ? null : <h2 className="text-base font-semibold text-foreground">{group.name}</h2>}
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <div
                  aria-hidden
                  className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-4 border-b border-border bg-muted/50 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid"
                >
                  <span>Test</span>
                  <span>Result</span>
                  <span>Reference range</span>
                  <span className="w-28 text-right">Status</span>
                </div>
                <ul className="divide-y divide-border">
                  {group.rows.map((row) => (
                    <ResultRow key={row.biomarkerId} row={row} />
                  ))}
                </ul>
              </div>
            </section>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Reference ranges are the ones Sanative uses throughout your portal, and they can differ
        from the ranges printed on a laboratory report. This record is for your information and
        does not replace advice from your doctor.
      </p>
    </div>
  );
}

function countsFor(group: HealthRecordGroup): RecordCounts {
  const counts: RecordCounts = { tested: 0, optimal: 0, suboptimal: 0, outOfRange: 0, unclassified: 0 };
  for (const row of group.rows) {
    counts.tested += 1;
    if (row.status === "optimal") counts.optimal += 1;
    else if (row.status === "suboptimal") counts.suboptimal += 1;
    else if (row.status === "out_of_range") counts.outOfRange += 1;
    else counts.unclassified += 1;
  }
  return counts;
}

function CountTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <dd className="text-2xl font-semibold tabular-nums text-foreground">{value}</dd>
      <dt className="text-sm text-muted-foreground">{label}</dt>
    </div>
  );
}

function ResultRow({ row }: { row: HealthRecordRow }) {
  return (
    <li
      className={cn(
        "grid grid-cols-1 gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center",
        row.outOfReference && "border-l-4 border-l-rose-400 bg-rose-50/60 pl-3"
      )}
    >
      <div className="min-w-0">
        <Link
          href={biomarkerRoute(row.biomarkerId)}
          className="font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {row.name}
        </Link>
        {row.code && (
          <span className="ml-2 text-xs text-muted-foreground">{row.code}</span>
        )}
      </div>
      <div className="tabular-nums text-foreground">
        <span className="mr-1 text-xs text-muted-foreground sm:hidden">Result:</span>
        <span className="font-medium">{row.valueLabel}</span>
        {row.unit ? <span className="text-muted-foreground"> {row.unit}</span> : null}
      </div>
      <div className="tabular-nums text-muted-foreground">
        <span className="mr-1 text-xs sm:hidden">Reference range:</span>
        {row.referenceLabel || "Not set"}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 sm:w-28 sm:justify-end">
        <StatusBadge status={row.status} />
        {row.urgency === "prompt_review" && (
          <span className="text-xs font-medium text-rose-700">{URGENCY_LABEL}</span>
        )}
      </div>
    </li>
  );
}
