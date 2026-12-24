/**
 * FACTS for the DEXA Claude narrative: deterministic grades plus optional
 * blood / VALD / VO2 context. Other sources never change DEXA statuses.
 */
import { evaluateMarker } from "@/lib/biomarkers/status";
import { getMarkerRangeModel } from "@/lib/biomarkers/status/marker-status";
import { buildDexaReference, type DexaDemographics, type DexaReferenceReport } from "./reference";
import { mapNhanesEthnicity } from "./lms";
import type { DexaReportData } from "./report";
import type {
  DexaFactBlood,
  DexaFactMeasure,
  DexaFactPrinted,
  DexaFacts,
} from "./interpret-types";
import type { Vo2ReportData } from "@/lib/vo2/report";
import type { ValdReportData, ValdReading, ValdTile } from "@/lib/vald/report";
import { vo2PercentileBand } from "@/lib/vo2/display";

function valdSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function valdTileKey(tile: Pick<ValdTile, "test" | "metric">): string {
  return `${valdSlug(tile.test)}.${valdSlug(tile.metric) || "result"}`;
}

/** Metabolic / inflammation / nutrient markers useful next to composition — not the full panel. */
export const DEXA_BLOOD_CONTEXT_IDS = [
  "glucose",
  "hba1c",
  "fasting_insulin",
  "triglycerides",
  "ldl_cholesterol",
  "hdl_cholesterol",
  "total_cholesterol",
  "crp",
  "hs_crp",
  "ferritin",
  "tsh",
  "vitamin_d",
] as const;

export interface BloodResultRow {
  biomarkerId: string;
  value: number;
  testedAt: Date | string;
}

export interface DexaFactsInput {
  report: DexaReportData;
  previous?: { scanDate: string; report: DexaReportData } | null;
  demographics?: DexaDemographics | null;
  background?: {
    healthGoals?: string | null;
    healthConcerns?: string | null;
    conditions?: string | null;
    conditionsDetails?: string | null;
    ethnicity?: string | null;
  } | null;
  bloodResults?: readonly BloodResultRow[];
  gender?: string | null;
  vald?: { reportDate: string; report: ValdReportData } | null;
  vo2?: { testDate: string; report: Vo2ReportData } | null;
}

function dayKey(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function clip(value: string | null | undefined, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function plain(value: number, places: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(places);
}

/** Latest value per biomarker id (rows expected ascending by date). */
function latestBlood(
  rows: readonly BloodResultRow[],
  gender: string | null | undefined
): DexaFactBlood[] {
  const newest = new Map<string, BloodResultRow>();
  for (const row of rows) newest.set(row.biomarkerId, row);
  const out: DexaFactBlood[] = [];
  for (const id of DEXA_BLOOD_CONTEXT_IDS) {
    const row = newest.get(id);
    if (!row) continue;
    const model = getMarkerRangeModel(id, gender);
    const evaluation = evaluateMarker(id, row.value, gender);
    out.push({
      id: `blood:${id}`,
      label: model?.name ?? id,
      display: plain(row.value, 2),
      unit: model?.unit ?? "",
      status: evaluation.status,
      testedAt: dayKey(row.testedAt),
    });
  }
  // Also include any other markers already suboptimal/out of range from the newest panel day.
  const attentionDays = new Set(out.map((b) => b.testedAt));
  const panelDay = [...attentionDays].sort().at(-1);
  if (panelDay) {
    for (const row of newest.values()) {
      if ((DEXA_BLOOD_CONTEXT_IDS as readonly string[]).includes(row.biomarkerId)) continue;
      if (dayKey(row.testedAt) !== panelDay) continue;
      const evaluation = evaluateMarker(row.biomarkerId, row.value, gender);
      if (evaluation.status !== "suboptimal" && evaluation.status !== "out_of_range") continue;
      if (out.length >= 18) break;
      const model = getMarkerRangeModel(row.biomarkerId, gender);
      out.push({
        id: `blood:${row.biomarkerId}`,
        label: model?.name ?? row.biomarkerId,
        display: plain(row.value, 2),
        unit: model?.unit ?? "",
        status: evaluation.status,
        testedAt: dayKey(row.testedAt),
      });
    }
  }
  return out;
}

function vo2Facts(vo2: { testDate: string; report: Vo2ReportData } | null | undefined): DexaFactPrinted[] {
  if (!vo2) return [];
  const list: DexaFactPrinted[] = [];
  const { maximal } = vo2.report;
  if (maximal.vo2 !== null) {
    list.push({
      id: "vo2:max",
      label: "VO2 max",
      display: plain(maximal.vo2, 1),
      unit: "mL/kg/min",
      printed:
        vo2.report.percentile !== null
          ? `On the analyser's report: ${vo2.report.percentile}th percentile (${vo2PercentileBand(vo2.report.percentile)}).`
          : null,
      testedAt: vo2.testDate,
    });
  }
  return list;
}

function valdReadingFact(
  tile: ValdTile,
  side: "left" | "right" | "total",
  reading: ValdReading,
  reportDate: string
): DexaFactPrinted {
  const where = side === "total" ? "" : ` (${side})`;
  const measure = tile.metric ? `: ${tile.metric}` : "";
  return {
    id: `vald:${valdTileKey(tile)}:${side}`,
    label: `${tile.test}${measure}${where}`,
    display: reading.value.toFixed(reading.decimals),
    unit: tile.unit ?? "",
    printed:
      reading.percentile !== null
        ? `On the testing provider's report: ${reading.percentile}th percentile.`
        : null,
    testedAt: reportDate,
  };
}

function valdFacts(vald: { reportDate: string; report: ValdReportData } | null | undefined): DexaFactPrinted[] {
  if (!vald) return [];
  const list: DexaFactPrinted[] = [];
  for (const tile of vald.report.tiles) {
    if (list.length >= 16) break;
    if (tile.left) list.push(valdReadingFact(tile, "left", tile.left, vald.reportDate));
    if (tile.right) list.push(valdReadingFact(tile, "right", tile.right, vald.reportDate));
    if (tile.total) list.push(valdReadingFact(tile, "total", tile.total, vald.reportDate));
  }
  return list.slice(0, 16);
}

export function buildDexaFacts(input: DexaFactsInput): { facts: DexaFacts; reference: DexaReferenceReport } {
  const demographics: DexaDemographics = {
    ageYears: input.demographics?.ageYears ?? null,
    sex: input.demographics?.sex ?? null,
    ethnicity: input.demographics?.ethnicity ?? input.background?.ethnicity ?? null,
  };
  const reference = buildDexaReference(input.report, {
    previous: input.previous ?? null,
    demographics,
  });
  const measures: DexaFactMeasure[] = reference.categories.flatMap((category) =>
    category.measures.map((measure) => ({
      id: `dexa:${measure.id}`,
      category: measure.category,
      label: measure.label,
      display: measure.display,
      unit: measure.unit,
      status: measure.status,
      badge: measure.badge,
      percentile: measure.percentile,
      zScore: measure.zScore,
      concern: measure.concern,
    }))
  );
  const mapped = mapNhanesEthnicity(demographics.ethnicity);
  const ethnicityNote = mapped.matched
    ? null
    : demographics.ethnicity
      ? "Ethnicity was not matched to NHANES White, Black or Mexican American groups; the White curve was used for LMS grades."
      : "Ethnicity was not on file; the NHANES White curve was used for LMS grades.";

  const conditions = [clip(input.background?.conditions, 200), clip(input.background?.conditionsDetails, 400)]
    .filter(Boolean)
    .join(" — ");

  const facts: DexaFacts = {
    scanDate: reference.scanDate,
    ageYears: reference.ageYears,
    sex: reference.sex,
    ethnicity: clip(demographics.ethnicity, 120),
    ethnicityNote: measures.some((m) => m.percentile !== null) ? ethnicityNote : null,
    measures,
    background: {
      healthGoals: clip(input.background?.healthGoals, 400),
      healthConcerns: clip(input.background?.healthConcerns, 400),
      conditions: conditions || null,
    },
    blood: latestBlood(input.bloodResults ?? [], input.gender),
    vald: valdFacts(input.vald),
    vo2: vo2Facts(input.vo2),
  };
  return { facts, reference };
}

export function factsForPrompt(facts: DexaFacts): string {
  const lines: string[] = [
    `Scan date: ${facts.scanDate}`,
    `Age: ${facts.ageYears ?? "not on file"}`,
    `Sex: ${facts.sex ?? "not on file"}`,
    `Ethnicity: ${facts.ethnicity ?? "not on file"}`,
  ];
  if (facts.ethnicityNote) lines.push(`Ethnicity note: ${facts.ethnicityNote}`);
  if (facts.background.healthGoals) lines.push(`Health goals: ${facts.background.healthGoals}`);
  if (facts.background.healthConcerns) lines.push(`Health concerns: ${facts.background.healthConcerns}`);
  if (facts.background.conditions) lines.push(`Conditions on file: ${facts.background.conditions}`);

  lines.push("", "DEXA MEASURES (status and percentile are pre-computed; do not invent or change them)");
  for (const measure of facts.measures) {
    const bits = [
      measure.id,
      measure.label,
      `${measure.display}${measure.unit ? ` ${measure.unit}` : ""}`,
      `status=${measure.status}`,
      `badge=${measure.badge}`,
    ];
    if (measure.percentile !== null) bits.push(`percentile=${measure.percentile.toFixed(1)}`);
    if (measure.zScore !== null) bits.push(`z=${measure.zScore.toFixed(3)}`);
    if (measure.concern) bits.push(`concern=${measure.concern}`);
    lines.push(`- ${bits.join(" | ")}`);
  }

  if (facts.blood.length) {
    lines.push("", "BLOOD (existing member statuses only; do not re-grade DEXA from these)");
    for (const row of facts.blood) {
      lines.push(
        `- ${row.id} | ${row.label} | ${row.display}${row.unit ? ` ${row.unit}` : ""} | status=${row.status} | tested=${row.testedAt}`
      );
    }
  } else {
    lines.push("", "BLOOD: none on file for this reading");
  }

  if (facts.vald.length) {
    lines.push("", "VALD (provider-printed strength only; do not re-grade DEXA)");
    for (const row of facts.vald) {
      lines.push(
        `- ${row.id} | ${row.label} | ${row.display}${row.unit ? ` ${row.unit}` : ""}${row.printed ? ` | printed=${row.printed}` : ""} | date=${row.testedAt}`
      );
    }
  } else {
    lines.push("", "VALD: none on file");
  }

  if (facts.vo2.length) {
    lines.push("", "VO2 (provider-printed fitness only; do not re-grade DEXA)");
    for (const row of facts.vo2) {
      lines.push(
        `- ${row.id} | ${row.label} | ${row.display}${row.unit ? ` ${row.unit}` : ""}${row.printed ? ` | printed=${row.printed}` : ""} | date=${row.testedAt}`
      );
    }
  } else {
    lines.push("", "VO2: none on file");
  }

  return lines.join("\n");
}
