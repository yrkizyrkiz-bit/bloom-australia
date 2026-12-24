export const DEXA_SPEC_STATUSES = ["optimal", "suboptimal", "out_of_range"] as const;
export type DexaSpecStatus = (typeof DEXA_SPEC_STATUSES)[number];

export const DEXA_SPEC_CATEGORIES = ["muscle_longevity", "metabolic_health", "bone_health"] as const;
export type DexaSpecCategory = (typeof DEXA_SPEC_CATEGORIES)[number];

export const DEXA_SPEC_STATES = ["uploaded", "extracted", "drafted", "published", "failed"] as const;
export type DexaSpecState = (typeof DEXA_SPEC_STATES)[number];

export type DexaSpecSex = "female" | "male";

export interface DexaSpecSegment {
  status: DexaSpecStatus;
  min?: number;
  max?: number;
}

export interface DexaSpecMetricDef {
  key: string;
  label: string;
  unit: string;
  hasRange: boolean;
  categories: DexaSpecCategory[];
  decimals: number;
}

export interface DexaSpecMetric {
  key: string;
  label: string;
  value: number;
  display: string;
  unit: string;
  status: DexaSpecStatus | null;
  source: "extracted" | "derived";
  extractionConfidence: number | null;
  printedValue: number | null;
  mismatch: boolean;
  segments: DexaSpecSegment[];
  scanMonth: string;
}

export interface DexaSpecCategorySection {
  key: DexaSpecCategory;
  label: string;
  metricKeys: string[];
  interpretation: [string, string];
  recommendations: string[];
}

export interface DexaSpecNarrative {
  overallSummary: string;
  nextSteps: string;
  categories: DexaSpecCategorySection[];
}

export interface DexaSpecReviewer {
  id: string;
  name: string;
  credentials: string;
}

export interface DexaSpecVersion {
  at: string;
  by: string | null;
  kind: "ai" | "edit" | "publish" | "fallback";
  narrative: DexaSpecNarrative;
}

export interface DexaSpecAnalysis {
  metrics: DexaSpecMetric[];
  mismatches: Array<{ key: string; printed: number; calculated: number }>;
  narrative: DexaSpecNarrative | null;
  versions: DexaSpecVersion[];
  aiModel: string | null;
  promptVersion: string | null;
  tokenUsage: { input: number; output: number } | null;
  reviewer: DexaSpecReviewer | null;
  boneAlert: boolean;
  error: string | null;
}

export interface DexaSpecTargets {
  proteinG: number | null;
  proteinGPerKg: number;
  cardioMinPerWeek: number;
  calciumMgPerDay: number;
  vitaminDIuPerDay: number;
  limbAsymmetryNormalPct: number;
}

export interface DexaSpecLimbFacts {
  leftArmLeanKg: number | null;
  rightArmLeanKg: number | null;
  leftLegLeanKg: number | null;
  rightLegLeanKg: number | null;
}

export interface DexaSpecMemberContext {
  firstName: string | null;
  lastName: string | null;
  ageYears: number | null;
  sex: DexaSpecSex | null;
  heightCm: number | null;
  weightKg: number | null;
  healthGoals: string | null;
  healthConcerns: string | null;
  conditions: string | null;
  medications: string | null;
  specialistCare: string | null;
  familyHistory: string | null;
  conditionsAnswered: boolean | null;
  medicationsAnswered: boolean | null;
  specialistCareAnswered: boolean | null;
  familyHistoryAnswered: boolean | null;
  historyComplete: boolean;
  limbs: DexaSpecLimbFacts | null;
}
