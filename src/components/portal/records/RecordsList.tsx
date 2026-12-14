"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, FolderOpen, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { PortalEmptyState, PortalErrorState } from "@/components/portal/common/PortalStates";
import { ListPageSkeleton } from "@/components/portal/skeletons/PortalSkeletons";
import { downloadTextFile } from "@/lib/portal/download";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  filterRecords,
  recordFileName,
  recordToCsv,
  recordYears,
  type HealthRecord,
  type HealthRecordSummary,
  type RecordPanel,
} from "@/lib/portal/records";
import { RECORD_TYPE_LABEL, RECORD_TYPES, type RecordType } from "@/lib/records/upload-policy";

const DESCRIPTION = "Pathology, imaging, immunisation and other records on your file.";

type RecordCategory = "all" | RecordType;

const CATEGORY_SWATCH: Record<RecordType, string> = {
  PATHOLOGY: "#e8894a",
  IMAGING: "#8eadd4",
  IMMUNISATION: "#6b6b63",
  OTHER: "#c8c8c8",
};

interface StoredDocument {
  id: string;
  title: string;
  type: RecordType;
  provider: string | null;
  dateKey: string | null;
  dateLabel: string | null;
  statusLabel: string;
  downloadable: boolean;
}

/** Health, Records: the list of tests on the member's file. */
export function RecordsList() {
  const { data, isLoading, error, refetch } = useApi<{ records: HealthRecordSummary[] }>(
    "/api/portal/records"
  );
  const [documents, setDocuments] = useState<StoredDocument[] | null>(null);
  const [query, setQuery] = useState("");
  const [year, setYear] = useState<string | null>(null);
  const [category, setCategory] = useState<RecordCategory>("all");

  useEffect(() => {
    fetch("/api/portal/uploads", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        const body = (await response.json()) as { documents?: StoredDocument[] };
        setDocuments(body.documents ?? []);
      })
      .catch(() => setDocuments([]));
  }, []);

  const records = data?.records ?? null;
  const files = useMemo(() => documents ?? [], [documents]);
  const years = useMemo(() => recordYears(records ?? []), [records]);
  const counts = useMemo(() => categoryCounts(records ?? [], files), [records, files]);
  const shownTests = useMemo(() => {
    if (category !== "all" && category !== "PATHOLOGY") return [];
    return filterRecords(records ?? [], { query, year });
  }, [records, query, year, category]);
  const shownFiles = useMemo(
    () => filterDocuments(files, { query, year, category }),
    [files, query, year, category]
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

  if (records.length === 0 && documents === null) {
    return <ListPageSkeleton label="Loading your records" />;
  }

  if (records.length === 0 && files.length === 0) {
    return (
      <div className="space-y-6">
        <PortalPageHeader title="Records" description={DESCRIPTION} actions={<AddRecordButton />} />
        <CategoryChips counts={counts} category={category} onChange={setCategory} />
        <PortalEmptyState
          icon={FolderOpen}
          title="No records yet"
          message="Blood tests already on your file, and records you add, show up here."
          action={
            <Button asChild className="rounded-full">
              <Link href={MEMBER_ROUTES.upload}>Add a record</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const filtering = query.trim() !== "" || year !== null || category !== "all";
  const shownCount = shownTests.length + shownFiles.length;
  const totalCount = (category === "all" ? counts.all : counts[category]);

  return (
    <div className="space-y-6">
      <PortalPageHeader title="Records" description={DESCRIPTION} actions={<AddRecordButton />} />

      <CategoryChips counts={counts} category={category} onChange={setCategory} />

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
            placeholder="Search"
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
          ? `${shownCount} of ${totalCount} ${totalCount === 1 ? "record" : "records"}`
          : `${totalCount} ${totalCount === 1 ? "record" : "records"}`}
      </p>

      {shownCount === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center">
          <p className="text-sm text-muted-foreground">No records match those filters.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 rounded-full"
            onClick={() => {
              setQuery("");
              setYear(null);
              setCategory("all");
            }}
          >
            <X className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Clear filters
          </Button>
        </div>
      ) : (
        <ul className="space-y-6">
          {shownTests.map((record) => (
            <li key={record.id}>
              <RecordCollection record={record} query={query} />
            </li>
          ))}
          {shownFiles.map((document) => (
            <li key={document.id}>
              <DocumentCollection document={document} />
            </li>
          ))}
        </ul>
      )}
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

function categoryCounts(records: readonly HealthRecordSummary[], files: readonly StoredDocument[]) {
  const counts: Record<RecordCategory, number> = {
    all: records.length,
    PATHOLOGY: records.length,
    IMAGING: 0,
    IMMUNISATION: 0,
    OTHER: 0,
  };
  for (const file of files) {
    counts.all += 1;
    counts[file.type] += 1;
  }
  return counts;
}

function filterDocuments(
  files: readonly StoredDocument[],
  filter: { query: string; year: string | null; category: RecordCategory }
): StoredDocument[] {
  const year = filter.year && /^\d{4}$/.test(filter.year) ? filter.year : null;
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  return files.filter((file) => {
    if (filter.category !== "all" && file.type !== filter.category) return false;
    if (year && !file.dateKey?.startsWith(year)) return false;
    if (words.length === 0) return true;
    const haystack = `${file.title} ${file.provider ?? ""} ${file.dateLabel ?? ""} ${RECORD_TYPE_LABEL[file.type]}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

function TypeSwatch({ type }: { type: RecordType }) {
  return (
    <span
      className="inline-block h-3.5 w-3.5 shrink-0 rounded-[3.5px]"
      style={{ backgroundColor: CATEGORY_SWATCH[type] }}
      aria-hidden
    />
  );
}

function CategoryChips({
  counts,
  category,
  onChange,
}: {
  counts: Record<RecordCategory, number>;
  category: RecordCategory;
  onChange: (category: RecordCategory) => void;
}) {
  const options: Array<{ id: RecordCategory; label: string }> = [
    { id: "all", label: "All" },
    ...RECORD_TYPES.map((id) => ({ id, label: RECORD_TYPE_LABEL[id] })),
  ];
  return (
    <div role="radiogroup" aria-label="Record type" className="flex gap-2 overflow-x-auto pb-1">
      {options.map((option) => {
        const selected = category === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.id)}
            className={cn(
              "inline-flex h-14 shrink-0 items-center gap-2 rounded-[14px] border-[1.5px] px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "border-foreground text-foreground"
                : counts[option.id] === 0
                  ? "border-black/10 text-black/40"
                  : "border-black/10 text-black/60"
            )}
          >
            {option.id !== "all" && <TypeSwatch type={option.id} />}
            <span className="font-semibold text-foreground">{counts[option.id]}</span>
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function DocumentCollection({ document }: { document: StoredDocument }) {
  const href = `/api/portal/uploads/${document.id}/file`;
  return (
    <article>
      <div className="flex min-h-[68px] items-center gap-2 rounded-[14px] bg-[#fafafa] px-3 py-4">
        <TypeSwatch type={document.type} />
        <span className="shrink-0 text-base font-semibold text-foreground">{RECORD_TYPE_LABEL[document.type]}</span>
        <span className="h-3 w-px shrink-0 bg-black/10" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-base text-black/60">
          {document.provider || document.title}
        </span>
        {document.downloadable ? (
          <a
            href={href}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-[10px] bg-black/[0.04] px-4 text-sm font-semibold text-foreground outline-none hover:bg-black/[0.08] focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Download className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Download</span>
          </a>
        ) : (
          <span className="shrink-0 text-sm text-black/60">{document.statusLabel}</span>
        )}
        {document.dateLabel && (
          <time dateTime={document.dateKey ?? undefined} className="shrink-0 text-sm text-black/60">
            {document.dateLabel}
          </time>
        )}
      </div>
      <ul className="px-3">
        <li className="flex min-h-[53px] items-center justify-between gap-3 border-b border-black/10 py-2">
          <span className="min-w-0">
            <span className="block truncate text-base text-foreground">{document.title}</span>
            <span className="block text-sm text-black/50">{document.statusLabel}</span>
          </span>
          {document.downloadable && (
            <a
              href={href}
              aria-label={`Download ${document.title}`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-foreground outline-none hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Download className="h-5 w-5" aria-hidden />
            </a>
          )}
        </li>
      </ul>
    </article>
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

const VISIBLE_PANELS = 5;

function matchingPanels(record: HealthRecordSummary, query: string): RecordPanel[] {
  const panels = record.panels ?? [];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return panels;
  const matched = panels.filter((panel) =>
    words.every((word) => panel.name.toLowerCase().includes(word))
  );
  return matched.length > 0 ? matched : panels;
}

function RecordCollection({ record, query }: { record: HealthRecordSummary; query: string }) {
  const panels = matchingPanels(record, query);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const shown = expanded ? panels : panels.slice(0, VISIBLE_PANELS);
  const hidden = panels.length - shown.length;
  const dateLabel = dayKeyLabel(record.id) || record.dateLabel;
  const moreId = `${record.id}-more`;

  useEffect(() => {
    if (!expanded) return;
    document.getElementById(moreId)?.focus();
  }, [expanded, moreId]);

  const download = async (panel?: RecordPanel) => {
    const key = panel?.key ?? "all";
    if (busy) return;
    setBusy(key);
    try {
      const response = await fetch(`/api/portal/records?id=${encodeURIComponent(record.id)}`, {
        cache: "no-store",
      });
      const body = (await response.json()) as { record?: HealthRecord };
      if (!response.ok || !body.record) {
        toast.error("We could not download that record.");
        return;
      }
      const source = panel
        ? { ...body.record, groups: body.record.groups.filter((group) => group.key === panel.key) }
        : body.record;
      const name = panel ? recordFileName(record).replace(".csv", `-${panel.key}.csv`) : recordFileName(record);
      const ok = downloadTextFile(name, recordToCsv(source), "text/csv;charset=utf-8");
      if (ok) toast.success(panel ? `${panel.name} downloaded.` : "Your results have been downloaded.");
      else toast.error("We could not create the download. Please try again.");
    } catch {
      toast.error("We could not download that record.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <article>
      <div className="flex min-h-[68px] items-center gap-2 rounded-[14px] bg-[#fafafa] px-3 py-4">
        <TypeSwatch type="PATHOLOGY" />
        <span className="shrink-0 text-base font-semibold text-foreground">Pathology</span>
        <span className="h-3 w-px shrink-0 bg-black/10" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-base text-black/60">{record.title}</span>
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy !== null}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-[10px] bg-black/[0.04] px-4 text-sm font-semibold text-foreground outline-none hover:bg-black/[0.08] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          {busy === "all" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Download className="h-4 w-4" aria-hidden />
          )}
          <span className="hidden sm:inline">Download results</span>
        </button>
        <time dateTime={record.id} className="shrink-0 text-sm text-black/60">
          {dateLabel}
        </time>
      </div>
      <ul className="px-3">
        {shown.map((panel, index) => (
          <li
            key={panel.key}
            id={index === VISIBLE_PANELS ? moreId : undefined}
            tabIndex={index === VISIBLE_PANELS ? -1 : undefined}
            className="flex min-h-[53px] items-center justify-between gap-3 border-b border-black/10 py-2"
          >
            <span className="min-w-0 truncate text-base text-foreground">{panel.name}</span>
            <span className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-label={`Download ${panel.name}`}
                onClick={() => void download(panel)}
                disabled={busy !== null}
                className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-foreground outline-none hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {busy === panel.key ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                ) : (
                  <Download className="h-5 w-5" aria-hidden />
                )}
              </button>
              <Link
                href={`${record.href}?panel=${encodeURIComponent(panel.key)}`}
                className="inline-flex h-9 items-center rounded-[10px] px-4 text-sm font-semibold text-foreground outline-none hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-ring"
              >
                View
              </Link>
            </span>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <div className="flex justify-center py-3">
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setExpanded(true)}
            className="h-11 rounded-xl border-[1.5px] border-black/10 px-6 text-sm font-semibold text-foreground outline-none hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-ring"
          >
            See more
          </button>
        </div>
      )}
    </article>
  );
}
