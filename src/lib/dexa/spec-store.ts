import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEXA_SPEC_SEED_RANGES, type DexaRangeRow } from "./spec-ranges";
import type { DexaSpecSegment, DexaSpecSex } from "./spec-types";

function asSegments(value: unknown): DexaSpecSegment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    if (row.status !== "optimal" && row.status !== "suboptimal" && row.status !== "out_of_range") return [];
    return [{
      status: row.status,
      min: typeof row.min === "number" ? row.min : undefined,
      max: typeof row.max === "number" ? row.max : undefined,
    }];
  });
}

export async function loadDexaRanges(): Promise<DexaRangeRow[]> {
  try {
    const rows = await prisma.dexaReferenceRange.findMany();
    if (rows.length === 0) return [...DEXA_SPEC_SEED_RANGES];
    return rows.map((row) => ({
      metricKey: row.metricKey,
      sex: row.sex === "female" || row.sex === "male" ? row.sex : "any",
      ageMin: row.ageMin,
      ageMax: row.ageMax,
      segments: asSegments(row.segments),
    }));
  } catch {
    return [...DEXA_SPEC_SEED_RANGES];
  }
}

export async function loadDexaClinicalConfig() {
  try {
    const row = await prisma.dexaClinicalConfig.findUnique({ where: { id: "default" } });
    return {
      proteinGPerKg: row?.proteinGPerKg ?? 1.6,
      cardioMinPerWeek: row?.cardioMinPerWeek ?? 150,
      calciumMgPerDay: row?.calciumMgPerDay ?? 1000,
      vitaminDIuPerDay: row?.vitaminDIuPerDay ?? 1000,
      limbAsymmetryNormalPct: 10,
    };
  } catch {
    return { proteinGPerKg: 1.6, cardioMinPerWeek: 150, calciumMgPerDay: 1000, vitaminDIuPerDay: 1000, limbAsymmetryNormalPct: 10 };
  }
}

export function dexaSpecTargets(
  weightKg: number | null,
  config: Awaited<ReturnType<typeof loadDexaClinicalConfig>>
) {
  return {
    proteinG: proteinTargetG(weightKg, config.proteinGPerKg),
    proteinGPerKg: config.proteinGPerKg,
    cardioMinPerWeek: config.cardioMinPerWeek,
    calciumMgPerDay: config.calciumMgPerDay,
    vitaminDIuPerDay: config.vitaminDIuPerDay,
    limbAsymmetryNormalPct: config.limbAsymmetryNormalPct,
  };
}

export function proteinTargetG(weightKg: number | null, proteinGPerKg: number): number | null {
  if (weightKg === null) return null;
  return Math.round((weightKg * proteinGPerKg) / 5) * 5;
}

export async function seedDexaRangesIfEmpty(): Promise<void> {
  const count = await prisma.dexaReferenceRange.count();
  if (count > 0) return;
  await prisma.dexaReferenceRange.createMany({
    data: DEXA_SPEC_SEED_RANGES.map((row) => ({
      metricKey: row.metricKey,
      sex: row.sex,
      ageMin: row.ageMin,
      ageMax: row.ageMax,
      segments: row.segments as unknown as Prisma.InputJsonValue,
    })),
  });
  await prisma.dexaClinicalConfig.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
}

export type { DexaSpecSex };
