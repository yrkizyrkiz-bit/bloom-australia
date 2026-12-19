import type { MemberStatus } from "@/lib/biomarkers/status/vocabulary";
import type { DexaCategoryId } from "./reference";

export interface DexaFactMeasure {
  id: string;
  category: DexaCategoryId;
  label: string;
  display: string;
  unit: string;
  status: MemberStatus;
  badge: string;
  percentile: number | null;
  zScore: number | null;
  concern: string | null;
}

export interface DexaFactBlood {
  id: string;
  label: string;
  display: string;
  unit: string;
  status: MemberStatus;
  testedAt: string;
}

export interface DexaFactPrinted {
  id: string;
  label: string;
  display: string;
  unit: string;
  printed: string | null;
  testedAt: string;
}

export interface DexaFacts {
  scanDate: string;
  ageYears: number | null;
  sex: "female" | "male" | null;
  ethnicity: string | null;
  ethnicityNote: string | null;
  measures: DexaFactMeasure[];
  background: {
    healthGoals: string | null;
    healthConcerns: string | null;
    conditions: string | null;
  };
  blood: DexaFactBlood[];
  vald: DexaFactPrinted[];
  vo2: DexaFactPrinted[];
}

export interface DexaNarrativeSection {
  category: DexaCategoryId | "overview" | "raise";
  title: string;
  body: string;
  metricIds: string[];
}

export interface DexaNarrative {
  headline: string;
  sections: DexaNarrativeSection[];
  raise: string[];
  limitations: string[];
}

export interface DexaReviewFlag {
  where: string;
  detail: string;
  kind: "number" | "diagnosis" | "unknown_metric" | "missing_source" | "status" | "other";
}

export const DEXA_NARRATIVE_CATEGORIES = [
  "overview",
  "body",
  "metabolic",
  "muscle",
  "distribution",
  "bone",
  "energy",
  "raise",
] as const;
