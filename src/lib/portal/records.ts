/**
 * Health records: one record per blood test, built from the results already
 * on the member's file.
 *
 * Pure logic. Every status and reference range comes from the single status
 * engine, so a record can never disagree with the Biomarkers page.
 */

import { bloodPanelCategoryInfo, type BloodPanelCategoryKey } from "@/data/bloodPanelConfig";
import { isCatalogBiomarker } from "@/lib/catalog-biomarkers";
import { CATEGORY_ORDER } from "@/lib/biomarkers/panel-biomarker-display";
import { testedAtUtcDayKey } from "@/lib/biomarkers/panel-scoped";
import {
  evaluateMarker,
  getMarkerDisplayName,
  getMarkerRangeModel,
  isDerivedMarker,
} from "@/lib/biomarkers/status/marker-status";
import { formatThreshold } from "@/lib/biomarkers/status/range-bar";
import type { RangeSegment } from "@/lib/biomarkers/status/segments";
import {
  STATUS_LABEL,
  URGENCY_LABEL,
  normaliseSex,
  type MemberStatus,
  type Urgency,
} from "@/lib/biomarkers/status/vocabulary";
import { LONG_MONTHS } from "./date-labels";
import { MEMBER_ROUTES } from "./navigation";
import { formatDateKey, isDateKey } from "./timeline";

export interface RecordResultInput {
  id: string;
  biomarkerId: string;
  value: number;
  testedAt: Date | string;
}

export interface RecordCounts {
  tested: number;
  optimal: number;
  suboptimal: number;
  outOfRange: number;
  unclassified: number;
}

/** A panel inside one blood test, named only. The list does not carry the values. */
export interface RecordPanel {
  key: string;
  name: string;
}

export interface HealthRecordSummary {
  /** The test day, YYYY-MM-DD. Also the record's address. */
  id: string;
  dateLabel: string;
  title: string;
  counts: RecordCounts;
  /** The member's most recent test. */
  latest: boolean;
  href: string;
  /** Panels in this test, in display order. Names only. */
  panels: RecordPanel[];
}

export interface HealthRecordRow {
  biomarkerId: string;
  /** Plain-language name. */
  name: string;
  /** Lab short code, or null when it would only repeat the name. */
  code: string | null;
  value: number;
  valueLabel: string;
  unit: string;
  /** The range a result is expected to fall in, in plain words. */
  referenceLabel: string;
  status: MemberStatus;
  statusLabel: string;
  urgency: Urgency;
  direction: "low" | "high" | null;
  /** Outside the reference range. These rows are highlighted. */
  outOfReference: boolean;
  /** Worked out from other results rather than measured by the lab. */
  derived: boolean;
}

export interface HealthRecordGroup {
  key: BloodPanelCategoryKey | "other";
  name: string;
  rows: HealthRecordRow[];
}

export interface HealthRecord extends HealthRecordSummary {
  groups: HealthRecordGroup[];
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export const RECORD_TITLE = "Blood test";

/** A result value without float noise or pointless trailing zeros. */
export function formatResultValue(value: number): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  const places = abs >= 100 ? 1 : abs >= 10 ? 2 : 3;
  return String(Number(value.toFixed(places)));
}

/**
 * The reference range in words, read off the marker's range segments:
 * everything that is not out of range.
 */
export function referenceRangeLabel(segments: readonly RangeSegment[]): string {
  const inRange = segments.filter((segment) => segment.status !== "out_of_range");
  if (inRange.length === 0) return "";

  const openLow = inRange.some((segment) => segment.min === undefined);
  const openHigh = inRange.some((segment) => segment.max === undefined);
  const lows = inRange.map((segment) => segment.min).filter((n): n is number => n !== undefined);
  const highs = inRange.map((segment) => segment.max).filter((n): n is number => n !== undefined);
  const low = !openLow && lows.length ? Math.min(...lows) : null;
  const high = !openHigh && highs.length ? Math.max(...highs) : null;

  if (low !== null && high !== null) return `${formatThreshold(low)} to ${formatThreshold(high)}`;
  if (high !== null) return `Up to ${formatThreshold(high)}`;
  if (low !== null) return `${formatThreshold(low)} or more`;
  return "";
}

/** A record id from the address bar, or null when it is not a real date. */
export function parseRecordId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let id = raw.trim();
  try {
    id = decodeURIComponent(id);
  } catch {
    return null;
  }
  return isDateKey(id) ? id : null;
}

export function recordHref(id: string): string {
  return `${MEMBER_ROUTES.records}/${id}`;
}

/* ------------------------------------------------------------------ */
/* Building records                                                    */
/* ------------------------------------------------------------------ */

const emptyCounts = (): RecordCounts => ({
  tested: 0,
  optimal: 0,
  suboptimal: 0,
  outOfRange: 0,
  unclassified: 0,
});

function count(counts: RecordCounts, status: MemberStatus) {
  counts.tested += 1;
  if (status === "optimal") counts.optimal += 1;
  else if (status === "suboptimal") counts.suboptimal += 1;
  else if (status === "out_of_range") counts.outOfRange += 1;
  else counts.unclassified += 1;
}

function time(value: Date | string): number {
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Results grouped by test day, newest day first. Within a day, a marker
 * measured twice keeps its later result, the same rule the rest of the portal
 * uses. Results the portal cannot interpret are left out.
 */
export function groupResultsByTestDay<T extends RecordResultInput>(
  results: readonly T[],
  sex: string | null | undefined
): Array<{ dateKey: string; results: T[] }> {
  const memberSex = normaliseSex(sex);
  const days = new Map<string, Map<string, T>>();

  for (const result of results) {
    if (!result || typeof result.biomarkerId !== "string") continue;
    if (typeof result.value !== "number" || !Number.isFinite(result.value)) continue;
    if (!isCatalogBiomarker(result.biomarkerId)) continue;
    if (getMarkerRangeModel(result.biomarkerId, memberSex) === null) continue;
    const dateKey = testedAtUtcDayKey(result.testedAt);
    if (!isDateKey(dateKey)) continue;

    let day = days.get(dateKey);
    if (!day) {
      day = new Map();
      days.set(dateKey, day);
    }
    const existing = day.get(result.biomarkerId);
    if (!existing || time(result.testedAt) >= time(existing.testedAt)) {
      day.set(result.biomarkerId, result);
    }
  }

  return [...days.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([dateKey, day]) => ({ dateKey, results: [...day.values()] }));
}

function buildRow(result: RecordResultInput, sex: string | null | undefined): HealthRecordRow {
  const evaluation = evaluateMarker(result.biomarkerId, result.value, sex);
  const display = getMarkerDisplayName(result.biomarkerId);
  return {
    biomarkerId: result.biomarkerId,
    name: display.name,
    code: display.code,
    value: evaluation.value,
    valueLabel: formatResultValue(evaluation.value),
    unit: evaluation.unit,
    referenceLabel: referenceRangeLabel(evaluation.segments),
    status: evaluation.status,
    statusLabel: STATUS_LABEL[evaluation.status],
    urgency: evaluation.urgency,
    direction: evaluation.direction,
    outOfReference: evaluation.status === "out_of_range",
    derived: isDerivedMarker(result.biomarkerId),
  };
}

function primaryCategory(
  biomarkerId: string,
  sex: string | null | undefined
): BloodPanelCategoryKey | "other" {
  const categories = getMarkerRangeModel(biomarkerId, sex)?.categories ?? [];
  for (const key of CATEGORY_ORDER) {
    if (categories.includes(key)) return key;
  }
  return categories[0] ?? "other";
}

function buildRecord(
  dateKey: string,
  results: readonly RecordResultInput[],
  sex: string | null | undefined,
  latest: boolean
): HealthRecord {
  const counts = emptyCounts();
  const grouped = new Map<BloodPanelCategoryKey | "other", HealthRecordRow[]>();

  for (const result of results) {
    const row = buildRow(result, sex);
    count(counts, row.status);
    const key = primaryCategory(result.biomarkerId, sex);
    const bucket = grouped.get(key);
    if (bucket) bucket.push(row);
    else grouped.set(key, [row]);
  }

  const order: Array<BloodPanelCategoryKey | "other"> = [
    ...CATEGORY_ORDER.filter((key) => grouped.has(key)),
    ...[...grouped.keys()].filter(
      (key) => key !== "other" && !(CATEGORY_ORDER as readonly string[]).includes(key)
    ),
    ...(grouped.has("other") ? (["other"] as const) : []),
  ];

  const groups: HealthRecordGroup[] = order.map((key) => ({
    key,
    name: key === "other" ? "Other" : (bloodPanelCategoryInfo[key]?.name ?? "Other"),
    rows: (grouped.get(key) ?? []).sort((a, b) => a.name.localeCompare(b.name, "en-AU")),
  }));

  return {
    id: dateKey,
    dateLabel: formatDateKey(dateKey),
    title: RECORD_TITLE,
    counts,
    latest,
    href: recordHref(dateKey),
    panels: groups.map((group) => ({ key: group.key, name: group.name })),
    groups,
  };
}

/** Every record on file, newest first. */
export function buildHealthRecords(
  results: readonly RecordResultInput[],
  sex: string | null | undefined
): HealthRecord[] {
  return groupResultsByTestDay(results, sex).map((day, index) =>
    buildRecord(day.dateKey, day.results, sex, index === 0)
  );
}

export function toRecordSummary(record: HealthRecord): HealthRecordSummary {
  const { groups: _groups, ...summary } = record;
  return summary;
}

export function recordRows(record: Pick<HealthRecord, "groups">): HealthRecordRow[] {
  return record.groups.flatMap((group) => group.rows);
}

/* ------------------------------------------------------------------ */
/* Filtering                                                           */
/* ------------------------------------------------------------------ */

export interface RecordFilter {
  /** Free text matched against the date and title. */
  query?: string | null;
  /** Only records from this year. */
  year?: string | null;
}

export function recordYears(records: readonly Pick<HealthRecordSummary, "id">[]): string[] {
  return [...new Set(records.map((record) => record.id.slice(0, 4)))].sort().reverse();
}

export function filterRecords<T extends HealthRecordSummary>(
  records: readonly T[],
  filter: RecordFilter
): T[] {
  const year = filter.year && /^\d{4}$/.test(filter.year) ? filter.year : null;
  const words = (filter.query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return records.filter((record) => {
    if (year && !record.id.startsWith(year)) return false;
    if (words.length === 0) return true;
    // The full month name is included so "june" and "jun" both find a June test.
    const month = LONG_MONTHS[Number(record.id.slice(5, 7)) - 1] ?? "";
    const panelNames = (record.panels ?? []).map((panel) => panel.name).join(" ");
    const haystack = `${record.title} ${record.dateLabel} ${month} ${record.id} ${panelNames}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** Rows whose name or lab code contains every word of the query. */
export function filterRecordGroups(
  groups: readonly HealthRecordGroup[],
  query: string | null | undefined,
  onlyOutOfReference = false
): HealthRecordGroup[] {
  const words = (query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => {
        if (onlyOutOfReference && !row.outOfReference) return false;
        if (words.length === 0) return true;
        // The group name counts too, so "thyroid" finds every thyroid test.
        const haystack =
          `${row.name} ${row.code ?? ""} ${row.biomarkerId.replace(/_/g, " ")} ${group.name}`.toLowerCase();
        return words.every((word) => haystack.includes(word));
      }),
    }))
    .filter((group) => group.rows.length > 0);
}

/* ------------------------------------------------------------------ */
/* Download                                                            */
/* ------------------------------------------------------------------ */

/**
 * One spreadsheet cell. Text that a spreadsheet would run as a formula is
 * made inert with a leading apostrophe; quotes, commas and line breaks are
 * escaped the standard way.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = value.replace(/\r\n?/g, "\n");
  if (/^[=+\-@\t]/.test(text)) text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The reference range as spreadsheet text. A range that starts below zero
 * would begin with a minus sign, which spreadsheets read as a formula, so it
 * is worded "From -0.5 to 0.21" instead.
 */
export function csvReferenceLabel(label: string): string {
  return /^-\d/.test(label) ? `From ${label}` : label;
}

export const RECORD_CSV_HEADER = [
  "Test",
  "Lab code",
  "Result",
  "Units",
  "Reference range",
  "Status",
  "Category",
  "Test date",
] as const;

/** The record as a spreadsheet file, one row per result. */
export function recordToCsv(record: HealthRecord): string {
  const lines: string[] = [RECORD_CSV_HEADER.map(csvCell).join(",")];
  for (const group of record.groups) {
    for (const row of group.rows) {
      const status =
        row.urgency === "prompt_review" ? `${row.statusLabel} (${URGENCY_LABEL})` : row.statusLabel;
      lines.push(
        [
          row.name,
          row.code ?? "",
          row.value,
          row.unit,
          csvReferenceLabel(row.referenceLabel),
          status,
          group.name,
          record.id,
        ]
          .map(csvCell)
          .join(",")
      );
    }
  }
  // The byte-order mark makes spreadsheet apps read units such as µmol/L correctly.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function recordFileName(record: Pick<HealthRecordSummary, "id">): string {
  return `sanative-blood-test-${record.id}.csv`;
}
