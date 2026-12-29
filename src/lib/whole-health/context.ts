/**
 * Reads what is on a member's file and builds the Whole health facts from it.
 *
 * Read only: it writes nothing, so opening the report can never change a member's record.
 * The scans and tests are read straight from their tables and passed through the same checks
 * the Health pages use. Only published DEXA, VO2 and VALD results are included.
 */
import { prisma } from "@/lib/prisma";
import { checkDexaReport } from "@/lib/dexa/report";
import { checkValdReport } from "@/lib/vald/report";
import { checkVo2Report } from "@/lib/vo2/report";
import { buildWholeHealthFacts, type FactsInput } from "./facts";
import type { WholeHealthFacts } from "./types";

const day = (value: Date) => value.toISOString().slice(0, 10);

/** Everything the facts are built from, or null when the member does not exist. */
export async function loadWholeHealthInput(userId: string, now: Date = new Date()): Promise<FactsInput | null> {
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
        countryOfBirth: true,
        occupation: true,
        healthGoals: true,
        healthConcerns: true,
        allergies: true,
        allergiesDetails: true,
        conditions: true,
        conditionsDetails: true,
        medications: true,
        medicationsDetails: true,
        specialistCare: true,
        specialistCareDetails: true,
        familyHistory: true,
        familyHistoryDetails: true,
        completedAt: true,
      },
    }),
    prisma.biomarkerResult.findMany({
      where: { userId },
      select: { id: true, biomarkerId: true, value: true, testedAt: true },
      orderBy: { testedAt: "asc" },
    }),
    prisma.dexaScan.findMany({
      where: { userId, state: "published" },
      select: { scanDate: true, report: true },
      orderBy: { scanDate: "desc" },
    }),
    prisma.vo2Test.findMany({
      where: { userId, state: "published" },
      select: { testedAt: true, report: true },
      orderBy: { testedAt: "desc" },
    }),
    prisma.valdReport.findMany({
      where: { userId, state: "published" },
      select: { reportDate: true, report: true },
      orderBy: { reportDate: "desc" },
    }),
  ]);

  return {
    now,
    member: { gender: member.gender ?? null, dateOfBirth: member.dateOfBirth ?? null },
    background,
    bloodResults,
    dexa: dexaRows.flatMap((row) => {
      const checked = checkDexaReport(row.report);
      return checked.ok ? [{ scanDate: day(row.scanDate), report: checked.report }] : [];
    }),
    vo2: vo2Rows.flatMap((row) => {
      const checked = checkVo2Report(row.report);
      return checked.ok ? [{ testDate: checked.report.testDate, report: checked.report }] : [];
    }),
    vald: valdRows.flatMap((row) => {
      const checked = checkValdReport(row.report);
      return checked.ok ? [{ reportDate: checked.report.reportDate, report: checked.report }] : [];
    }),
  };
}

export async function loadWholeHealthFacts(userId: string, now: Date = new Date()): Promise<WholeHealthFacts | null> {
  const input = await loadWholeHealthInput(userId, now);
  return input ? buildWholeHealthFacts(input) : null;
}
