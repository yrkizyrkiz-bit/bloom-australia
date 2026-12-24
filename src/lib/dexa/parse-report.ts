/**
 * Turn the pages of a DEXA report into a draft for staff to check.
 * Two layouts are read: Medix DR and Hologic. Anything else is refused, never guessed.
 */
import { pageHas, type LayoutPage } from "@/lib/dexa/layout";
import { isHologicPage, parseHologicPages } from "@/lib/dexa/parse-hologic";
import { applyDiagnosticBone, hasDiagnosticBone } from "@/lib/dexa/parse-diagnostic-bone";
import { isMedixPage, parseMedixPages } from "@/lib/dexa/parse-medix";
import { dexaReadingProblems, type DexaReportData } from "@/lib/dexa/report";

export interface DexaParseResult {
  report: DexaReportData;
  /** The birth date on the report, used once to check it belongs to this member. Never stored. */
  birthDate: string | null;
  /** What staff should look at before saving. */
  warnings: string[];
  /** Rows that were read from the wrong place. A report with any of these cannot be saved. */
  problems: string[];
}

export type DexaPageKind = "composition" | "bone" | "trend" | "other";

/** What a page shows, so the scan pictures on it can be captioned. */
export function dexaPageKind(page: LayoutPage): DexaPageKind {
  if (pageHas(page, /^change\/previous/i)) return "trend";
  if (pageHas(page, /^total (body % ?fat|fat mass|lean mass|mass) results$/i)) return "trend";
  if (pageHas(page, /^(composition indices|adipose indices)$/i)) return "composition";
  if (pageHas(page, /^bone data$/i)) return "bone";
  const boneTable = page.rows.some(
    (row) =>
      row.cells.some((cell) => /^region$/i.test(cell.text)) &&
      row.cells.some((cell) => /^bmd$/i.test(cell.text))
  );
  return boneTable ? "bone" : "other";
}

export function parseDexaPages(pages: readonly LayoutPage[]): DexaParseResult | null {
  const medix = pages.some(isMedixPage);
  const hologic = pages.some(isHologicPage);
  if (!medix && !hologic) return null;

  const parsed = medix ? parseMedixPages(pages) : parseHologicPages(pages);
  const report = applyDiagnosticBone(pages, parsed.report);
  const birthDate = parsed.birthDate;
  if (report.composition.length === 0 && report.bone.length === 0 && report.history.length === 0) {
    return null;
  }

  const warnings: string[] = [];
  if (!report.scanDate) warnings.push("The scan date was not found. Enter it from the report.");
  if (report.composition.length === 0) {
    warnings.push("No body composition table was found in this file.");
  } else if (!report.composition.some((row) => row.region === "total")) {
    warnings.push("The body composition table has no total row. Check it against the report.");
  }
  if (report.bone.length === 0) warnings.push("No bone table was found in this file.");
  if (!hasDiagnosticBone(report)) {
    warnings.push("Spine and hip scores were not found on this file. Whole-body bone density is not a diagnostic site scan.");
  }
  if (report.sex === null) warnings.push("The sex on the report was not found.");

  return { report, birthDate, warnings, problems: dexaReadingProblems(report) };
}
