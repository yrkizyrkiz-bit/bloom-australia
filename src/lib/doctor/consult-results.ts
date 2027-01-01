import type { BloodPanelCategoryKey } from "@/data/bloodPanelConfig";
import { STATUS_LABEL, toMemberStatus, type MemberStatus } from "@/lib/biomarkers/status/vocabulary";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { PILLARS, pillarsForBloodMarker } from "@/lib/whole-health/pillars";
import type { PillarId, WholeHealthFacts, WholeHealthMetric } from "@/lib/whole-health/types";

export const CONSULT_GROUPS = PILLARS.map((pillar) => ({
  id: pillar.id,
  label: pillar.label,
  summary: pillar.about,
}));

export type ConsultGroupId = PillarId;

export const RECOMMENDED_SERVICE_IDS = ["doctor-consult", "dexa-scan", "vo2-max", "nutrition-consult"] as const;

export type ConsultMarkerInput = {
  id: string;
  name: string;
  unit: string;
  panel: BloodPanelCategoryKey;
  value: number | null;
  status: string | null;
  testedAt: string | null;
  normalLow: number | null;
  normalHigh: number | null;
};

export type ConsultMarkerView = {
  id: string;
  name: string;
  valueLabel: string | null;
  status: MemberStatus | null;
  statusLabel: string;
  testedAt: string | null;
  position: number | null;
};

export function consultGroupFor(markerId: string, panel: BloodPanelCategoryKey): ConsultGroupId {
  return pillarsForBloodMarker(markerId)[0] ?? (panel === "heart" ? "cardiovascular" : "sanative");
}

export function rangePosition(value: number, low: number, high: number): number | null {
  if (!Number.isFinite(value) || !Number.isFinite(low) || !Number.isFinite(high) || high <= low) return null;
  const ratio = (value - low) / (high - low);
  return Math.min(100, Math.max(0, Math.round(ratio * 100)));
}

export function groupConsultMarkers(markers: readonly ConsultMarkerInput[]): Record<ConsultGroupId, ConsultMarkerView[]> {
  const grouped = Object.fromEntries(CONSULT_GROUPS.map((group) => [group.id, [] as ConsultMarkerView[]])) as Record<
    ConsultGroupId,
    ConsultMarkerView[]
  >;
  for (const marker of markers) {
    if (marker.value == null) continue;
    const status = marker.status ? toMemberStatus(marker.status) : "unclassified";
    const position =
      marker.normalLow != null && marker.normalHigh != null
        ? rangePosition(marker.value, marker.normalLow, marker.normalHigh)
        : null;
    const view: ConsultMarkerView = {
      id: marker.id,
      name: marker.name,
      valueLabel: `${trimNumber(marker.value)}${marker.unit ? ` ${marker.unit}` : ""}`,
      status,
      statusLabel: STATUS_LABEL[status],
      testedAt: marker.testedAt,
      position,
    };
    const groups = pillarsForBloodMarker(marker.id);
    for (const groupId of groups.length > 0 ? groups : [consultGroupFor(marker.id, marker.panel)]) {
      grouped[groupId].push(view);
    }
  }
  for (const group of CONSULT_GROUPS) {
    grouped[group.id].sort((left, right) => statusRank(left.status) - statusRank(right.status));
  }
  return grouped;
}

function metricRange(metric: WholeHealthMetric): { low: number; high: number } | null {
  const mins = metric.segments.flatMap((segment) => (segment.min != null ? [segment.min] : []));
  const maxes = metric.segments.flatMap((segment) => (segment.max != null ? [segment.max] : []));
  if (mins.length === 0 || maxes.length === 0) return null;
  return { low: Math.min(...mins), high: Math.max(...maxes) };
}

function metricView(metric: WholeHealthMetric): ConsultMarkerView {
  const range = metricRange(metric);
  const status = metric.status;
  return {
    id: metric.id,
    name: metric.label,
    valueLabel: `${metric.display}${metric.unit ? ` ${metric.unit}` : ""}`,
    status,
    statusLabel: status ? STATUS_LABEL[status] : STATUS_LABEL.unclassified,
    testedAt: dayKeyLabel(metric.date) || metric.date,
    position: range ? rangePosition(metric.value, range.low, range.high) : null,
  };
}

/** Present the same sources and health areas as George's Whole health report. */
export function groupConsultFacts(facts: WholeHealthFacts): Record<ConsultGroupId, ConsultMarkerView[]> {
  const grouped = Object.fromEntries(CONSULT_GROUPS.map((group) => [group.id, [] as ConsultMarkerView[]])) as Record<
    ConsultGroupId,
    ConsultMarkerView[]
  >;
  for (const pillar of facts.pillars) {
    const seen = new Set<string>();
    for (const group of pillar.groups) {
      for (const metricId of group.metricIds) {
        if (seen.has(metricId)) continue;
        seen.add(metricId);
        const metric = facts.metrics[metricId];
        if (!metric) continue;
        grouped[pillar.id].push(metricView(metric));
      }
    }
    grouped[pillar.id].sort((left, right) => statusRank(left.status) - statusRank(right.status));
  }
  return grouped;
}

export function selectedServiceIds(input: readonly string[]): string[] {
  const allowed = new Set<string>(RECOMMENDED_SERVICE_IDS);
  return RECOMMENDED_SERVICE_IDS.filter((id) => input.includes(id) && allowed.has(id));
}

function statusRank(status: MemberStatus | null): number {
  if (status === "out_of_range") return 0;
  if (status === "suboptimal") return 1;
  if (status === "optimal") return 2;
  return 3;
}

function trimNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}
