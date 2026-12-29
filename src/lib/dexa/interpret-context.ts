/**
 * Load member context for DEXA grading and George's reading.
 * Read-only: never writes to production records.
 */
import { prisma } from "@/lib/prisma";
import { checkDexaReport } from "@/lib/dexa/report";
import { checkValdReport } from "@/lib/vald/report";
import { checkVo2Report } from "@/lib/vo2/report";
import { buildDexaFacts, type DexaFactsInput } from "./interpret-facts";
import type { DexaDemographics } from "./reference";

const day = (value: Date) => value.toISOString().slice(0, 10);

function ageOn(dateOfBirth: Date | string | null | undefined, on: Date): number | null {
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
  if (value === "female" || value === "f" || value === "woman" || value === "w") return "female";
  if (value === "male" || value === "m" || value === "man") return "male";
  return null;
}

export async function loadDexaDemographics(userId: string, on: Date = new Date()): Promise<DexaDemographics> {
  const [member, background] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { gender: true, dateOfBirth: true } }),
    prisma.memberHealthBackground.findUnique({ where: { userId }, select: { ethnicity: true } }),
  ]);
  return {
    ageYears: ageOn(member?.dateOfBirth ?? null, on),
    sex: sexOf(member?.gender),
    ethnicity: background?.ethnicity ?? null,
  };
}

export async function loadDexaInterpretInput(
  userId: string,
  scanId?: string | null
): Promise<DexaFactsInput | null> {
  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: { gender: true, dateOfBirth: true },
  });
  if (!member) return null;

  const [background, bloodResults, dexaRows, vo2Rows, valdRows] = await Promise.all([
    prisma.memberHealthBackground.findUnique({
      where: { userId },
      select: {
        ethnicity: true,
        healthGoals: true,
        healthConcerns: true,
        conditions: true,
        conditionsDetails: true,
      },
    }),
    prisma.biomarkerResult.findMany({
      where: { userId },
      select: { biomarkerId: true, value: true, testedAt: true },
      orderBy: { testedAt: "asc" },
    }),
    prisma.dexaScan.findMany({
      where: { userId, state: "published" },
      select: { id: true, scanDate: true, report: true },
      orderBy: { scanDate: "desc" },
    }),
    prisma.vo2Test.findMany({
      where: { userId, state: "published" },
      select: { testedAt: true, report: true },
      orderBy: { testedAt: "desc" },
      take: 1,
    }),
    prisma.valdReport.findMany({
      where: { userId, state: "published" },
      select: { reportDate: true, report: true },
      orderBy: { reportDate: "desc" },
      take: 1,
    }),
  ]);

  const checked = dexaRows.flatMap((row) => {
    const result = checkDexaReport(row.report);
    return result.ok ? [{ id: row.id, scanDate: day(row.scanDate), report: result.report }] : [];
  });
  const active = (scanId ? checked.find((row) => row.id === scanId) : null) ?? checked[0] ?? null;
  if (!active) return null;
  const previous = checked.find((row) => row.scanDate < active.scanDate) ?? null;

  const vo2 = vo2Rows[0]
    ? (() => {
        const result = checkVo2Report(vo2Rows[0].report);
        return result.ok ? { testDate: result.report.testDate, report: result.report } : null;
      })()
    : null;
  const vald = valdRows[0]
    ? (() => {
        const result = checkValdReport(valdRows[0].report);
        return result.ok ? { reportDate: result.report.reportDate, report: result.report } : null;
      })()
    : null;

  const on = new Date(`${active.scanDate}T12:00:00.000Z`);
  return {
    report: active.report,
    previous: previous ? { scanDate: previous.scanDate, report: previous.report } : null,
    demographics: {
      ageYears: ageOn(member.dateOfBirth, on),
      sex: sexOf(member.gender),
      ethnicity: background?.ethnicity ?? null,
    },
    background: background
      ? {
          ethnicity: background.ethnicity,
          healthGoals: background.healthGoals,
          healthConcerns: background.healthConcerns,
          conditions: background.conditions === true ? "Yes" : background.conditions === false ? "No" : null,
          conditionsDetails: background.conditionsDetails,
        }
      : null,
    bloodResults,
    gender: member.gender,
    vald,
    vo2,
  };
}

export async function loadDexaFactsForMember(userId: string, scanId?: string | null) {
  const input = await loadDexaInterpretInput(userId, scanId);
  if (!input) return null;
  return buildDexaFacts(input);
}
