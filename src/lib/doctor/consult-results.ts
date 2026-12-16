import type { BloodPanelCategoryKey } from "@/data/bloodPanelConfig";
import { STATUS_LABEL, toMemberStatus, type MemberStatus } from "@/lib/biomarkers/status/vocabulary";

export const CONSULT_GROUPS = [
  {
    id: "cardiovascular",
    label: "Cardiovascular",
    summary: "Heart and lipid markers on file.",
  },
  {
    id: "metabolic",
    label: "Metabolic",
    summary: "Glucose and metabolic markers on file.",
  },
  {
    id: "musculoskeletal",
    label: "Musculoskeletal",
    summary: "Bone markers on file.",
  },
  {
    id: "cancer",
    label: "Cancer risk",
    summary: "Markers linked to cancer risk on file.",
  },
  {
    id: "organ",
    label: "Organ Function",
    summary: "Liver, kidney, thyroid, and blood markers on file.",
  },
  {
    id: "other",
    label: "Other",
    summary: "Nutrients, hormones, and inflammation markers on file.",
  },
] as const;

export type ConsultGroupId = (typeof CONSULT_GROUPS)[number]["id"];

const PANEL_GROUP: Record<BloodPanelCategoryKey, ConsultGroupId> = {
  heart: "cardiovascular",
  metabolism: "metabolic",
  thyroid: "organ",
  liver: "organ",
  kidney: "organ",
  blood: "organ",
  hormones: "other",
  nutrients: "other",
  inflammation: "other",
};

const MARKER_GROUP: Record<string, ConsultGroupId> = {
  calcium: "musculoskeletal",
  corrected_calcium: "musculoskeletal",
};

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
  return MARKER_GROUP[markerId] ?? PANEL_GROUP[panel];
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
    grouped[consultGroupFor(marker.id, marker.panel)].push({
      id: marker.id,
      name: marker.name,
      valueLabel: `${trimNumber(marker.value)}${marker.unit ? ` ${marker.unit}` : ""}`,
      status,
      statusLabel: STATUS_LABEL[status],
      testedAt: marker.testedAt,
      position,
    });
  }
  for (const group of CONSULT_GROUPS) {
    grouped[group.id].sort((left, right) => statusRank(left.status) - statusRank(right.status));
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
