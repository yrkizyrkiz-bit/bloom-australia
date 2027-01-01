/**
 * Reads what is on a member's file and builds the Whole health facts from it.
 *
 * Read only: it writes nothing, so opening the report can never change a member's record.
 * The scans and tests are read straight from their tables and passed through the same checks
 * the Health pages use. Only published DEXA, VO2 and VALD results are included.
 */
import { prisma } from "@/lib/prisma";
import { checkDexaReport } from "@/lib/dexa/report";
import { readAnalysis } from "@/lib/dexa/spec-analysis-draft";
import { checkValdReport } from "@/lib/vald/report";
import { checkVo2Report } from "@/lib/vo2/report";
import { buildWholeHealthFacts, type FactsInput } from "./facts";
import type { WholeHealthFacts } from "./types";

const day = (value: Date) => value.toISOString().slice(0, 10);

export type WholeHealthLoadOptions = {
  bloodPanelDate?: string | null;
  dexaDate?: string | null;
  vo2Date?: string | null;
  valdDate?: string | null;
  /** Inclusive UTC day. Cycle scans on or after this day belong to the cycle. */
  fromDate?: string | null;
  /** Exclusive UTC day. The next cycle starts here. */
  untilDate?: string | null;
};

function inWindow(dateKey: string, fromDate?: string | null, untilDate?: string | null): boolean {
  if (fromDate && dateKey < fromDate) return false;
  if (untilDate && dateKey >= untilDate) return false;
  return true;
}

function pinCurrent<T>(rows: T[], dateOf: (row: T) => string, pinned?: string | null): T[] {
  const key = pinned?.trim();
  if (!key) return rows;
  const index = rows.findIndex((row) => dateOf(row) === key);
  if (index <= 0) return rows;
  const next = [...rows];
  const [chosen] = next.splice(index, 1);
  return chosen ? [chosen, ...next] : rows;
}

function cycleRows<T>(
  rows: T[],
  dateOf: (row: T) => string,
  options?: WholeHealthLoadOptions,
  pinned?: string | null
): T[] {
  const fromDate = options?.fromDate ?? null;
  const untilDate = options?.untilDate ?? null;
  const inCycle = fromDate || untilDate ? rows.filter((row) => inWindow(dateOf(row), fromDate, untilDate)) : rows;
  const earlier = fromDate ? rows.filter((row) => dateOf(row) < fromDate) : [];
  return pinCurrent([...inCycle, ...earlier], dateOf, pinned);
}

/** Everything the facts are built from, or null when the member does not exist. */
export async function loadWholeHealthInput(
  userId: string,
  now: Date = new Date(),
  options?: WholeHealthLoadOptions
): Promise<FactsInput | null> {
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
      select: { scanDate: true, report: true, analysis: true },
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

  const dexa = cycleRows(
    dexaRows.flatMap((row) => {
      const checked = checkDexaReport(row.report);
      if (!checked.ok) return [];
      const analysis = readAnalysis(row.analysis);
      return [
        {
          scanDate: day(row.scanDate),
          report: checked.report,
          analysis: analysis ? { narrative: analysis.narrative, metrics: analysis.metrics } : null,
        },
      ];
    }),
    (row) => row.scanDate,
    options,
    options?.dexaDate
  );
  const vo2 = cycleRows(
    vo2Rows.flatMap((row) => {
      const checked = checkVo2Report(row.report);
      return checked.ok ? [{ testDate: checked.report.testDate, report: checked.report }] : [];
    }),
    (row) => row.testDate,
    options,
    options?.vo2Date
  );
  const vald = cycleRows(
    valdRows.flatMap((row) => {
      const checked = checkValdReport(row.report);
      return checked.ok ? [{ reportDate: checked.report.reportDate, report: checked.report }] : [];
    }),
    (row) => row.reportDate,
    options,
    options?.valdDate
  );

  return {
    now,
    member: { gender: member.gender ?? null, dateOfBirth: member.dateOfBirth ?? null },
    background,
    bloodResults,
    dexa,
    vo2,
    vald,
    bloodPanelDate: options?.bloodPanelDate ?? null,
  };
}

export async function loadWholeHealthFacts(
  userId: string,
  now: Date = new Date(),
  options?: WholeHealthLoadOptions
): Promise<WholeHealthFacts | null> {
  const input = await loadWholeHealthInput(userId, now, options);
  return input ? buildWholeHealthFacts(input) : null;
}
