/**
 * Builds the facts of a Whole health report from what is on a member's file.
 *
 * Pure: no database and no clock of its own, so the same inputs always give the same facts
 * and the tests can check every number. Nothing here is estimated, rounded up or filled in.
 * A number that is not on file is left out, and the gap is named.
 *
 * Blood statuses come from the range table the rest of the portal uses. DEXA statuses and
 * advice come from the published DEXA report attached to that same scan. VO2 max and strength
 * numbers carry what their own report printed, including percentiles and bands.
 */
import { getMarkerRangeModel } from "@/lib/biomarkers/status/marker-status";
import { buildBiomarkerSummary, type SummaryMarker } from "@/lib/biomarkers/status/summary";
import { STATUS_PRIORITY, type MemberStatus } from "@/lib/biomarkers/status/vocabulary";
import { shouldShowPortalMarkerCard } from "@/lib/biomarkers/panel-biomarker-display";
import { isCatalogBiomarker } from "@/lib/catalog-biomarkers";
import { DEXA_INDICES, DEXA_REGION_LABEL, type DexaIndexKey, type DexaRegion, type DexaReportData } from "@/lib/dexa/report";
import { DEXA_SPEC_CATEGORY_LABEL } from "@/lib/dexa/spec-catalogue";
import type { DexaSpecMetric, DexaSpecNarrative, DexaSpecStatus } from "@/lib/dexa/spec-types";
import { buildMarkerHistories } from "@/lib/portal/marker-history";
import { formatResultValue } from "@/lib/portal/records";
import { valdOrdinal } from "@/lib/vald/display";
import type { ValdReading, ValdReportData, ValdTile } from "@/lib/vald/report";
import { vo2PercentileBand } from "@/lib/vo2/display";
import { VO2_ZONES, type Vo2ReportData } from "@/lib/vo2/report";
import { PILLARS, SOURCE_LABEL, valdGroupKind, type PillarDef, type PillarGroupDef } from "./pillars";
import {
  SOURCE_KINDS,
  WHOLE_HEALTH_VERSION,
  type BackgroundItem,
  type PillarCounts,
  type SourceKind,
  type WholeHealthDexaReport,
  type WholeHealthFacts,
  type WholeHealthGroup,
  type WholeHealthMetric,
  type WholeHealthPillar,
  type WholeHealthProfile,
  type WholeHealthSource,
} from "./types";

export interface FactsBackgroundInput {
  ethnicity: string | null;
  countryOfBirth: string | null;
  occupation: string | null;
  healthGoals: string | null;
  healthConcerns: string | null;
  allergies: boolean | null;
  allergiesDetails: string | null;
  conditions: boolean | null;
  conditionsDetails: string | null;
  medications: boolean | null;
  medicationsDetails: string | null;
  specialistCare: boolean | null;
  specialistCareDetails: string | null;
  familyHistory: boolean | null;
  familyHistoryDetails: string | null;
  completedAt: Date | string | null;
}

export interface FactsInput {
  now: Date;
  member: { gender: string | null; dateOfBirth: Date | string | null };
  background: FactsBackgroundInput | null;
  /** Every blood result on file, in any order. */
  bloodResults: ReadonlyArray<{ id: string; biomarkerId: string; value: number; testedAt: Date | string }>;
  /** Newest first. `analysis` is the published DEXA report attached to that same scan. */
  dexa: ReadonlyArray<{
    scanDate: string;
    report: DexaReportData;
    analysis?: { narrative: DexaSpecNarrative | null; metrics: readonly DexaSpecMetric[] } | null;
  }>;
  /** Newest first. */
  vo2: ReadonlyArray<{ testDate: string; report: Vo2ReportData }>;
  /** Newest first. */
  vald: ReadonlyArray<{ reportDate: string; report: ValdReportData }>;
  /** When set, blood facts use this UTC day instead of the newest panel. */
  bloodPanelDate?: string | null;
}

/** How many flagged blood markers a pillar leads with. */
const FOCUS_FLAGGED = 6;
const FOCUS_MAX = 9;
/** How many earlier results a blood marker carries for its trend line. */
const HISTORY_POINTS = 8;

const FOCUS_ORDER: Record<MemberStatus, number> = STATUS_PRIORITY;

/** A number with up to `places` decimals, no grouping and no trailing zeros. */
export function plainNumber(value: number, places: number): string {
  return String(Number(value.toFixed(places)));
}

function clean(value: string | null | undefined, max = 600): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return text || null;
}

function answer(flag: boolean | null | undefined, details: string | null | undefined): BackgroundItem {
  const text = clean(details);
  if (flag === true) return { answer: "yes", details: text };
  if (flag === false) return { answer: "no", details: null };
  return { answer: "unanswered", details: null };
}

export function ageOn(dateOfBirth: Date | string | null | undefined, on: Date): number | null {
  if (!dateOfBirth) return null;
  const born = dateOfBirth instanceof Date ? dateOfBirth : new Date(dateOfBirth);
  if (Number.isNaN(born.getTime())) return null;
  let age = on.getUTCFullYear() - born.getUTCFullYear();
  const month = on.getUTCMonth() - born.getUTCMonth();
  if (month < 0 || (month === 0 && on.getUTCDate() < born.getUTCDate())) age -= 1;
  return age >= 0 && age <= 120 ? age : null;
}

function sexOf(gender: string | null | undefined): "female" | "male" | null {
  if (typeof gender !== "string") return null;
  const value = gender.trim().toLowerCase();
  if (value === "female" || value === "f") return "female";
  if (value === "male" || value === "m") return "male";
  return null;
}

function buildProfile(input: FactsInput): WholeHealthProfile {
  const background = input.background;
  const anyAnswer =
    background !== null &&
    [
      background.ethnicity,
      background.countryOfBirth,
      background.occupation,
      background.healthGoals,
      background.healthConcerns,
    ].some((value) => clean(value) !== null) ||
    (background !== null &&
      [
        background.allergies,
        background.conditions,
        background.medications,
        background.specialistCare,
        background.familyHistory,
      ].some((value) => value !== null));

  return {
    ageYears: ageOn(input.member.dateOfBirth, input.now),
    sex: sexOf(input.member.gender),
    backgroundOnFile: anyAnswer,
    backgroundCompleted: Boolean(background?.completedAt),
    ethnicity: clean(background?.ethnicity, 120),
    countryOfBirth: clean(background?.countryOfBirth, 120),
    occupation: clean(background?.occupation, 160),
    goals: clean(background?.healthGoals),
    concerns: clean(background?.healthConcerns),
    conditions: answer(background?.conditions, background?.conditionsDetails),
    medications: answer(background?.medications, background?.medicationsDetails),
    allergies: answer(background?.allergies, background?.allergiesDetails),
    specialistCare: answer(background?.specialistCare, background?.specialistCareDetails),
    familyHistory: answer(background?.familyHistory, background?.familyHistoryDetails),
  };
}

/* ---------- Blood ---------- */

function bloodMetric(
  marker: SummaryMarker,
  panelDate: string,
  earlier: ReadonlyArray<{ dateKey: string; value: number; status: MemberStatus }>,
  sex: string | null
): WholeHealthMetric {
  const before = earlier.filter((point) => point.dateKey < panelDate);
  const last = before[before.length - 1] ?? null;
  return {
    id: `blood:${marker.biomarkerId}`,
    source: "blood",
    label: marker.name,
    code: marker.code,
    value: marker.value,
    display: formatResultValue(marker.value),
    unit: marker.unit,
    date: panelDate,
    status: marker.status,
    promptReview: marker.urgency === "prompt_review",
    direction: marker.direction,
    segments: getMarkerRangeModel(marker.biomarkerId, sex)?.segments ?? [],
    printed: null,
    previous: last ? { value: last.value, display: formatResultValue(last.value), date: last.dateKey } : null,
    history: [
      ...before.slice(-(HISTORY_POINTS - 1)),
      { dateKey: panelDate, value: marker.value, status: marker.status },
    ],
  };
}

/* ---------- DEXA ---------- */

const DEXA_PLACES: Record<DexaIndexKey, number> = {
  totalMassKg: 1,
  bmi: 1,
  metabolicRateKcal: 0,
  percentFat: 1,
  fatMassIndex: 2,
  androidGynoidRatio: 2,
  trunkLegsFatRatio: 2,
  trunkLimbFatMassRatio: 2,
  vatAreaCm2: 1,
  vatMassG: 0,
  vatVolumeCm3: 0,
  satAreaCm2: 1,
  percentLean: 1,
  leanMassIndex: 2,
  appendicularLeanIndex: 2,
  percentBone: 1,
  bmcHeightIndex: 2,
  totalBmd: 3,
};

const DEXA_BONE_REGIONS: readonly DexaRegion[] = [
  "l_spine",
  "t_spine",
  "pelvis",
  "left_leg",
  "right_leg",
  "left_arm",
  "right_arm",
];
const DEXA_LEAN_REGIONS: readonly DexaRegion[] = ["left_arm", "right_arm", "left_leg", "right_leg"];

interface RawMetric {
  id: string;
  label: string;
  value: number;
  display: string;
  unit: string;
  printed: string | null;
}

function dexaRawMetrics(report: DexaReportData): RawMetric[] {
  const list: RawMetric[] = [];
  for (const index of DEXA_INDICES) {
    const value = report.indices[index.key];
    if (value === null || !Number.isFinite(value)) continue;
    const notes: string[] = [];
    const percentile = report.percentiles[index.key];
    if (percentile?.youngNormal != null) {
      notes.push(`${valdOrdinal(percentile.youngNormal)} percentile against young adults`);
    }
    if (percentile?.ageMatched != null) {
      notes.push(`${valdOrdinal(percentile.ageMatched)} percentile against people your age`);
    }
    if (index.key === "percentFat" && report.printed.bodyFatRecommended) {
      notes.push(`recommended limits printed as ${report.printed.bodyFatRecommended}`);
    }
    if ((index.key === "vatAreaCm2" || index.key === "vatMassG") && report.printed.vatRisk) {
      notes.push(`visceral fat labelled "${report.printed.vatRisk}"`);
    }
    list.push({
      id: `dexa:${index.key}`,
      label: index.label,
      value,
      display: plainNumber(value, DEXA_PLACES[index.key]),
      unit: index.unit,
      printed: notes.length > 0 ? `On the scan provider's report: ${notes.join("; ")}.` : null,
    });
  }

  const { tScore, tScorePercent, zScore, zScorePercent } = report.boneSummary;
  if (tScore !== null) {
    list.push({
      id: "dexa:tScore",
      label: "Total body bone T-score",
      value: tScore,
      display: plainNumber(tScore, 1),
      unit: "",
      printed:
        tScorePercent !== null
          ? `On the scan provider's report: printed with ${plainNumber(tScorePercent, 0)}% beside it.`
          : null,
    });
  }
  if (zScore !== null) {
    list.push({
      id: "dexa:zScore",
      label: "Total body bone Z-score",
      value: zScore,
      display: plainNumber(zScore, 1),
      unit: "",
      printed:
        zScorePercent !== null
          ? `On the scan provider's report: printed with ${plainNumber(zScorePercent, 0)}% beside it.`
          : null,
    });
  }

  for (const region of DEXA_BONE_REGIONS) {
    const row = report.bone.find((entry) => entry.region === region);
    if (!row || row.bmd === null) continue;
    list.push({
      id: `dexa:bmd.${region}`,
      label: `${DEXA_REGION_LABEL[region]} bone density`,
      value: row.bmd,
      display: plainNumber(row.bmd, 3),
      unit: "g/cm²",
      printed: null,
    });
  }
  for (const region of DEXA_LEAN_REGIONS) {
    const row = report.composition.find((entry) => entry.region === region);
    if (!row || row.leanG === null) continue;
    const kg = row.leanG / 1000;
    list.push({
      id: `dexa:lean.${region}`,
      label: `${DEXA_REGION_LABEL[region]} lean mass`,
      value: kg,
      display: plainNumber(kg, 2),
      unit: "kg",
      printed: null,
    });
  }
  return list;
}

const DEXA_STATUS_METRIC: Record<string, string> = {
  body_fat_pct: "dexa:percentFat",
  vat_mass: "dexa:vatMassG",
  fmi: "dexa:fatMassIndex",
  android_gynoid: "dexa:androidGynoidRatio",
  bmi: "dexa:bmi",
  rsmi: "dexa:appendicularLeanIndex",
};

function isDexaStatus(value: string | null): value is DexaSpecStatus {
  return value === "optimal" || value === "suboptimal" || value === "out_of_range";
}

function dexaReportsFrom(scans: FactsInput["dexa"]): WholeHealthDexaReport[] {
  return scans.flatMap((scan) => {
    const narrative = scan.analysis?.narrative;
    if (!narrative) return [];
    return [
      {
        scanDate: scan.scanDate,
        summary: narrative.overallSummary,
        nextSteps: narrative.nextSteps,
        categories: narrative.categories.map((category) => ({
          key: category.key,
          label: category.label || DEXA_SPEC_CATEGORY_LABEL[category.key],
          interpretation: [...category.interpretation],
          recommendations: [...category.recommendations],
        })),
        statuses: (scan.analysis?.metrics ?? [])
          .filter((metric) => metric.status)
          .map((metric) => ({
            key: metric.key,
            label: metric.label,
            status: metric.status as string,
            display: metric.display,
            unit: metric.unit,
          })),
      },
    ];
  });
}

function applyDexaStatuses(metrics: Record<string, WholeHealthMetric>, scan: FactsInput["dexa"][number] | undefined) {
  if (!scan?.analysis) return;
  for (const metric of scan.analysis.metrics) {
    const id = DEXA_STATUS_METRIC[metric.key];
    if (!id || !metrics[id] || !isDexaStatus(metric.status)) continue;
    metrics[id] = {
      ...metrics[id],
      status: metric.status,
      segments: metric.segments.map((segment) => ({
        status: segment.status,
        ...(segment.min !== undefined ? { min: segment.min } : {}),
        ...(segment.max !== undefined ? { max: segment.max } : {}),
      })),
    };
  }
}

/* ---------- VO2 max ---------- */

function vo2RawMetrics(report: Vo2ReportData): RawMetric[] {
  const list: RawMetric[] = [];
  const { maximal, thresholds, zones } = report;
  if (maximal.vo2 !== null) {
    list.push({
      id: "vo2:max",
      label: "VO2 max",
      value: maximal.vo2,
      display: plainNumber(maximal.vo2, 1),
      unit: "mL/kg/min",
      printed:
        report.percentile !== null
          ? `On the analyser's report: ${valdOrdinal(report.percentile)} percentile, in the band it labels "${vo2PercentileBand(report.percentile)}".`
          : null,
    });
  }
  if (maximal.heartRate !== null) {
    list.push({
      id: "vo2:maxHeartRate",
      label: "Heart rate at VO2 max",
      value: maximal.heartRate,
      display: plainNumber(maximal.heartRate, 0),
      unit: "bpm",
      printed: null,
    });
  }
  if (maximal.powerW !== null) {
    list.push({
      id: "vo2:maxPower",
      label: "Power at VO2 max",
      value: maximal.powerW,
      display: plainNumber(maximal.powerW, 0),
      unit: "W",
      printed: null,
    });
  }
  if (thresholds.vt1.heartRate !== null) {
    list.push({
      id: "vo2:vt1HeartRate",
      label: "Heart rate at the first breathing threshold",
      value: thresholds.vt1.heartRate,
      display: plainNumber(thresholds.vt1.heartRate, 0),
      unit: "bpm",
      printed: null,
    });
  }
  if (thresholds.vt2.heartRate !== null) {
    list.push({
      id: "vo2:vt2HeartRate",
      label: "Heart rate at the second breathing threshold",
      value: thresholds.vt2.heartRate,
      display: plainNumber(thresholds.vt2.heartRate, 0),
      unit: "bpm",
      printed: null,
    });
  }
  // Four edges split the five zones. Zones 2 to 5 each start at an edge.
  if (zones.heartRate.length === VO2_ZONES.length - 1) {
    for (let zone = 2; zone <= VO2_ZONES.length; zone++) {
      const low = zones.heartRate[zone - 2];
      const high = zone === VO2_ZONES.length ? null : zones.heartRate[zone - 1];
      if (!Number.isFinite(low)) continue;
      list.push({
        id: `vo2:zone${zone}HeartRate`,
        label: `Zone ${zone} heart rate`,
        value: low,
        display:
          high === null
            ? `${plainNumber(low, 0)} and over`
            : `${plainNumber(low, 0)} to ${plainNumber(high, 0)}`,
        unit: "bpm",
        printed: `The analyser names this zone "${VO2_ZONES[zone - 1]}".`,
      });
    }
  }
  return list;
}

/* ---------- Strength and balance ---------- */

export function valdSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function valdTileKey(tile: Pick<ValdTile, "test" | "metric">): string {
  return `${valdSlug(tile.test)}.${valdSlug(tile.metric) || "result"}`;
}

interface ValdRawMetric extends RawMetric {
  test: string;
}

function valdReadingMetric(
  tile: ValdTile,
  side: "left" | "right" | "total",
  reading: ValdReading
): ValdRawMetric {
  const where = side === "total" ? "" : ` (${side})`;
  const measure = tile.metric ? `: ${tile.metric}` : "";
  return {
    id: `vald:${valdTileKey(tile)}:${side}`,
    test: tile.test,
    label: `${tile.test}${measure}${where}`,
    value: reading.value,
    display: reading.value.toFixed(reading.decimals),
    unit: tile.unit ?? "",
    printed:
      reading.percentile !== null
        ? `On the testing provider's report: ${valdOrdinal(reading.percentile)} percentile.`
        : null,
  };
}

function valdRawMetrics(report: ValdReportData): ValdRawMetric[] {
  const list: ValdRawMetric[] = [];
  const seen = new Set<string>();
  const push = (metric: ValdRawMetric) => {
    if (seen.has(metric.id)) return;
    seen.add(metric.id);
    list.push(metric);
  };
  for (const tile of report.tiles) {
    if (tile.left) push(valdReadingMetric(tile, "left", tile.left));
    if (tile.right) push(valdReadingMetric(tile, "right", tile.right));
    if (tile.total) push(valdReadingMetric(tile, "total", tile.total));
    if (tile.asymmetry) {
      const side = tile.asymmetry.side;
      push({
        id: `vald:${valdTileKey(tile)}:asymmetry`,
        test: tile.test,
        label: `${tile.test}${tile.metric ? `: ${tile.metric}` : ""} (difference between sides)`,
        value: tile.asymmetry.percent,
        display: tile.asymmetry.percent.toFixed(tile.asymmetry.decimals),
        unit: "%",
        printed: side ? `On the testing provider's report: higher on the ${side} side.` : null,
      });
    }
  }
  return list;
}

/* ---------- Assembly ---------- */

function withPrevious(
  source: SourceKind,
  date: string,
  current: readonly RawMetric[],
  earlier: readonly RawMetric[] | null,
  earlierDate: string | null
): WholeHealthMetric[] {
  const before = new Map((earlier ?? []).map((metric) => [metric.id, metric]));
  return current.map((metric) => {
    const last = earlierDate ? before.get(metric.id) : undefined;
    return {
      id: metric.id,
      source,
      label: metric.label,
      code: null,
      value: metric.value,
      display: metric.display,
      unit: metric.unit,
      date,
      status: null,
      promptReview: false,
      direction: null,
      segments: [],
      printed: metric.printed,
      previous: last && earlierDate ? { value: last.value, display: last.display, date: earlierDate } : null,
      history: [],
    };
  });
}

const emptyCounts = (): PillarCounts => ({ tested: 0, optimal: 0, suboptimal: 0, outOfRange: 0, unclassified: 0 });

function count(counts: PillarCounts, status: MemberStatus | null) {
  if (status === null) return;
  counts.tested += 1;
  if (status === "optimal") counts.optimal += 1;
  else if (status === "suboptimal") counts.suboptimal += 1;
  else if (status === "out_of_range") counts.outOfRange += 1;
  else counts.unclassified += 1;
}

const MISSING_TEXT: Record<SourceKind, string> = {
  blood: "No blood test results on file",
  dexa: "No DEXA scan on file",
  vo2: "No VO2 max test on file",
  vald: "No strength and balance testing on file",
};

/** FNV-1a over the text, twice with different seeds, as 16 hex characters. Change detection only. */
export function factsFingerprint(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x85ebca6b) ^ (b >>> 13);
  }
  const hex = (value: number) => (value >>> 0).toString(16).padStart(8, "0");
  return `${hex(a)}${hex(b)}`;
}

export function buildWholeHealthFacts(input: FactsInput): WholeHealthFacts {
  const profile = buildProfile(input);
  const gender = input.member.gender;
  const metrics: Record<string, WholeHealthMetric> = {};

  // Blood: the newest panel, with the status the rest of the portal shows.
  const summary = buildBiomarkerSummary(input.bloodResults, gender, input.bloodPanelDate);
  const histories = buildMarkerHistories(input.bloodResults, gender);
  const panelDate = summary.panelDate;
  if (panelDate) {
    for (const marker of Object.values(summary.markers)) {
      const metric = bloodMetric(marker, panelDate, histories[marker.biomarkerId] ?? [], gender);
      metrics[metric.id] = metric;
    }
  }
  const bloodDays = new Set<string>();
  for (const points of Object.values(histories)) for (const point of points) bloodDays.add(point.dateKey);
  if (panelDate) bloodDays.add(panelDate);
  const bloodDayList = [...bloodDays].sort();

  // Scans and tests: the newest of each, compared with the one before it.
  const [dexaNow, dexaBefore] = input.dexa;
  const dexaMetrics = dexaNow
    ? withPrevious(
        "dexa",
        dexaNow.scanDate,
        dexaRawMetrics(dexaNow.report),
        dexaBefore ? dexaRawMetrics(dexaBefore.report) : null,
        dexaBefore?.scanDate ?? null
      )
    : [];
  const [vo2Now, vo2Before] = input.vo2;
  const vo2Metrics = vo2Now
    ? withPrevious(
        "vo2",
        vo2Now.testDate,
        vo2RawMetrics(vo2Now.report),
        vo2Before ? vo2RawMetrics(vo2Before.report) : null,
        vo2Before?.testDate ?? null
      )
    : [];
  const [valdNow, valdBefore] = input.vald;
  const valdRaw = valdNow ? valdRawMetrics(valdNow.report) : [];
  const valdMetrics = valdNow
    ? withPrevious(
        "vald",
        valdNow.reportDate,
        valdRaw,
        valdBefore ? valdRawMetrics(valdBefore.report) : null,
        valdBefore?.reportDate ?? null
      )
    : [];
  for (const metric of [...dexaMetrics, ...vo2Metrics, ...valdMetrics]) metrics[metric.id] = metric;
  applyDexaStatuses(metrics, dexaNow);
  const dexaReports = dexaReportsFrom(input.dexa);
  const valdTestOf = new Map(valdRaw.map((metric) => [metric.id, metric.test]));

  const onFile: Record<SourceKind, boolean> = {
    blood: panelDate !== null && Object.keys(summary.markers).length > 0,
    dexa: Boolean(dexaNow),
    vo2: Boolean(vo2Now),
    vald: Boolean(valdNow),
  };

  const buildGroup = (group: PillarGroupDef): WholeHealthGroup => {
    let metricIds: string[] = [];
    const notTested: string[] = [];
    if (group.source === "blood") {
      for (const id of group.ids) {
        const metricId = `blood:${id}`;
        if (metrics[metricId]) {
          metricIds.push(metricId);
          continue;
        }
        if (!onFile.blood || !isCatalogBiomarker(id) || !shouldShowPortalMarkerCard(id, false)) continue;
        const model = getMarkerRangeModel(id, gender);
        if (model) notTested.push(model.name);
      }
      // Flagged results first, so the group reads in order of importance.
      metricIds.sort((left, right) => {
        const a = metrics[left];
        const b = metrics[right];
        const byStatus = FOCUS_ORDER[a.status ?? "unclassified"] - FOCUS_ORDER[b.status ?? "unclassified"];
        if (byStatus !== 0) return byStatus;
        if (a.promptReview !== b.promptReview) return a.promptReview ? -1 : 1;
        return group.ids.indexOf(left.slice(6)) - group.ids.indexOf(right.slice(6));
      });
    } else if (group.vald) {
      metricIds = valdMetrics
        .filter((metric) => valdGroupKind(valdTestOf.get(metric.id) ?? "") === group.vald)
        .map((metric) => metric.id);
    } else {
      metricIds = group.ids.filter((id) => Boolean(metrics[id]));
    }
    return { id: group.id, label: group.label, about: group.about, source: group.source, metricIds, notTested };
  };

  const buildPillar = (def: PillarDef): WholeHealthPillar => {
    const groups = def.groups.map(buildGroup);
    const counts = emptyCounts();
    const seen = new Set<string>();
    for (const group of groups) {
      for (const id of group.metricIds) {
        if (seen.has(id)) continue;
        seen.add(id);
        count(counts, metrics[id].status);
      }
    }

    const flagged = [...seen]
      .map((id) => metrics[id])
      .filter((metric) => metric.status === "out_of_range" || metric.status === "suboptimal")
      .sort((a, b) => {
        const byStatus = FOCUS_ORDER[a.status ?? "unclassified"] - FOCUS_ORDER[b.status ?? "unclassified"];
        if (byStatus !== 0) return byStatus;
        if (a.promptReview !== b.promptReview) return a.promptReview ? -1 : 1;
        return a.label.localeCompare(b.label);
      })
      .slice(0, FOCUS_FLAGGED)
      .map((metric) => metric.id);
    const focus = [...flagged];
    for (const id of def.headline) {
      if (focus.length >= FOCUS_MAX) break;
      if (metrics[id] && !focus.includes(id)) focus.push(id);
    }
    // One result from each strength or balance test, so the summary shows the testing is there.
    const testsShown = new Set<string>();
    for (const group of groups) {
      if (group.source !== "vald") continue;
      for (const id of group.metricIds) {
        if (focus.length >= FOCUS_MAX) break;
        const test = valdTestOf.get(id) ?? "";
        if (testsShown.has(test) || id.endsWith(":asymmetry")) continue;
        testsShown.add(test);
        if (testsShown.size > 3) break;
        if (!focus.includes(id)) focus.push(id);
      }
    }

    const missing: string[] = [];
    for (const kind of SOURCE_KINDS) {
      if (def.groups.some((group) => group.source === kind) && !onFile[kind]) missing.push(MISSING_TEXT[kind]);
    }
    if (def.id === "cancer" && profile.familyHistory.answer === "unanswered") {
      missing.push("Family history is not filled in on your health background");
    }

    return {
      id: def.id,
      label: def.label,
      about: def.about,
      groups,
      counts,
      focus,
      missing,
      caution: def.caution,
    };
  };

  const pillars = PILLARS.map(buildPillar);

  const sources: WholeHealthSource[] = [
    {
      kind: "blood",
      label: SOURCE_LABEL.blood,
      onFile: onFile.blood,
      count: bloodDayList.length,
      latestDate: panelDate,
      earliestDate: bloodDayList[0] ?? null,
      readings: Object.keys(summary.markers).length,
    },
    {
      kind: "dexa",
      label: SOURCE_LABEL.dexa,
      onFile: onFile.dexa,
      count: input.dexa.length,
      latestDate: dexaNow?.scanDate ?? null,
      earliestDate: input.dexa[input.dexa.length - 1]?.scanDate ?? null,
      readings: dexaMetrics.length,
    },
    {
      kind: "vo2",
      label: SOURCE_LABEL.vo2,
      onFile: onFile.vo2,
      count: input.vo2.length,
      latestDate: vo2Now?.testDate ?? null,
      earliestDate: input.vo2[input.vo2.length - 1]?.testDate ?? null,
      readings: vo2Metrics.length,
    },
    {
      kind: "vald",
      label: SOURCE_LABEL.vald,
      onFile: onFile.vald,
      count: input.vald.length,
      latestDate: valdNow?.reportDate ?? null,
      earliestDate: input.vald[input.vald.length - 1]?.reportDate ?? null,
      readings: valdMetrics.length,
    },
  ];

  const counts = {
    tested: summary.counts.tested,
    optimal: summary.counts.optimal,
    suboptimal: summary.counts.suboptimal,
    outOfRange: summary.counts.outOfRange,
    unclassified: summary.counts.unclassified,
    promptReview: summary.counts.promptReview,
  };

  const hash = factsFingerprint(
    JSON.stringify({
      v: WHOLE_HEALTH_VERSION,
      // Age is left out: a birthday is not a change in results.
      profile: { ...profile, ageYears: null },
      metrics: Object.keys(metrics)
        .sort()
        .map((id) => {
          const metric = metrics[id];
          return [id, metric.display, metric.unit, metric.date, metric.status, metric.printed, metric.previous?.display ?? null];
        }),
      dexaReports: dexaReports.map((report) => [report.scanDate, report.summary, report.nextSteps, report.categories, report.statuses]),
    })
  );

  return {
    version: WHOLE_HEALTH_VERSION,
    builtAt: input.now.toISOString(),
    hash,
    profile,
    sources,
    counts,
    metrics,
    pillars,
    dexaReports,
  };
}

/** True when there is at least one number to write about. */
export function factsHaveResults(facts: WholeHealthFacts): boolean {
  return Object.keys(facts.metrics).length > 0;
}
