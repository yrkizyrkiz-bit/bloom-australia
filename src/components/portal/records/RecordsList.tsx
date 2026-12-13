"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, FileText, FolderOpen, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { filterRecords, recordYears, type HealthRecordSummary } from "@/lib/portal/records";
import { MemberDocuments } from "@/components/portal/records/MemberDocuments";

const DESCRIPTION = "Every blood test on your file. Open one to see each result or download a copy.";

/** Health, Records: the list of tests on the member's file. */
export function RecordsList() {
  const { data, isLoading, error, refetch } = useApi<{ records: HealthRecordSummary[] }>(
    "/api/portal/records"
  );
  const [query, setQuery] = useState("");
  const [year, setYear] = useState<string | null>(null);

  const records = data?.records ?? null;
  const years = useMemo(() => recordYears(records ?? []), [records]);
  const shown = useMemo(
    () => filterRecords(records ?? [], { query, year }),
    [records, query, year]
  );

  if (isLoading && !records) return <ListPageSkeleton label="Loading your records" />;

  if (error || !records) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="Records" description={DESCRIPTION} actions={<AddRecordButton />} />
        <PortalErrorState title="We could not load your records" onRetry={refetch} />
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="Records" description={DESCRIPTION} actions={<AddRecordButton />} />
        <PortalEmptyState
          icon={FolderOpen}
          title="No records yet"
          message="Your first blood test appears here as soon as your results are ready."
          action={
            <Button asChild className="rounded-full">
              <Link href={MEMBER_ROUTES.services}>See testing options</Link>
            </Button>
          }
        />
        <MemberDocuments />
      </div>
    );
  }

  const filtering = query.trim() !== "" || year !== null;

  return (
    <div className="space-y-6">
      <PortalPageHeader title="Records" description={DESCRIPTION} actions={<AddRecordButton />} />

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
            placeholder="Search by date, for example Nov 2026"
            aria-label="Search records"
            className="h-10 rounded-full pl-9"
          />
        </div>
        {years.length > 1 && (
          <div role="group" aria-label="Filter by year" className="flex flex-wrap gap-2">
            <YearChip label="All years" active={year === null} onClick={() => setYear(null)} />
            {years.map((option) => (
              <YearChip
                key={option}
                label={option}
                active={year === option}
                onClick={() => setYear(option)}
              />
            ))}
          </div>
        )}
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {filtering
          ? `${shown.length} of ${records.length} ${records.length === 1 ? "record" : "records"}`
          : `${records.length} ${records.length === 1 ? "record" : "records"}`}
      </p>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center">
          <p className="text-sm text-muted-foreground">No records match that search.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 rounded-full"
            onClick={() => {
              setQuery("");
              setYear(null);
            }}
          >
            <X className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Clear search
          </Button>
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((record) => (
            <li key={record.id}>
              <RecordRow record={record} />
            </li>
          ))}
        </ul>
      )}

      <MemberDocuments />

      <p className="text-sm text-muted-foreground">
        Have a report from another lab?{" "}
        <Link
          href={MEMBER_ROUTES.upload}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Add the file
        </Link>
        . A person reviews it before any results are added. You can also{" "}
        <Link
          href={MEMBER_ROUTES.careTeam}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          message your care team
        </Link>
        .
      </p>
    </div>
  );
}

function AddRecordButton() {
  return (
    <Button asChild className="h-11 rounded-full">
      <Link href={MEMBER_ROUTES.upload}>Add a record</Link>
    </Button>
  );
}

function YearChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-10 rounded-full border px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
    </button>
  );
}

function RecordRow({ record }: { record: HealthRecordSummary }) {
  const { counts } = record;
  return (
    <Link
      href={record.href}
      className={cn(
        "group flex items-center gap-3 rounded-xl border border-border bg-card p-3 outline-none transition-colors sm:gap-4 sm:p-4",
        "hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:ring-2 focus-visible:ring-ring"
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <FileText className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium text-foreground sm:text-base">{record.title}</span>
          {record.latest && (
            <span className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              Latest
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">
          {record.dateLabel} · {counts.tested} {counts.tested === 1 ? "result" : "results"}
          {counts.outOfRange > 0 ? ` · ${counts.outOfRange} out of range` : ""}
        </span>
      </span>
      <ChevronRight
        className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden
      />
    </Link>
  );
}
