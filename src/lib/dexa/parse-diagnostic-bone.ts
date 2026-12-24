/**
 * Read lumbar spine and hip t-scores and z-scores from a site-specific bone page.
 * Whole-body scores stay in boneSummary. Nothing is estimated from BMD.
 */
import { numbersIn, rowText, type LayoutPage } from "@/lib/dexa/layout";
import type { DexaReportData } from "@/lib/dexa/report";

type Site = "spine" | "left_hip" | "right_hip" | null;

function emptyDiagnostic(): NonNullable<DexaReportData["diagnosticBone"]> {
  return {
    spineTScore: null,
    spineZScore: null,
    hipLeftTScore: null,
    hipLeftZScore: null,
    hipRightTScore: null,
    hipRightZScore: null,
  };
}

export function hasDiagnosticBone(report: DexaReportData): boolean {
  const bone = report.diagnosticBone;
  if (!bone) return false;
  return Object.values(bone).some((value) => typeof value === "number" && Number.isFinite(value));
}

function scoresFromNumbers(values: number[]): { tScore: number; zScore: number } | null {
  if (values.length < 5) return null;
  const bmd = values[2];
  if (bmd < 0.2 || bmd > 3) return null;
  const tScore = values[3];
  const zScore = values.length >= 7 ? values[5] : values[4];
  if (tScore < -15 || tScore > 15 || zScore < -15 || zScore > 15) return null;
  return { tScore, zScore };
}

function siteFromText(text: string): Site {
  if (/lumbar spine/i.test(text)) return "spine";
  if (/left hip/i.test(text)) return "left_hip";
  if (/right hip/i.test(text)) return "right_hip";
  return null;
}

/** Fill diagnostic spine and hip scores from any page that printed them. */
export function readDiagnosticBone(pages: readonly LayoutPage[]): NonNullable<DexaReportData["diagnosticBone"]> {
  const bone = emptyDiagnostic();
  let site: Site = null;
  let hipNeck = { left: false, right: false };

  for (const page of pages) {
    for (const row of page.rows) {
      const text = rowText(row);
      const nextSite = siteFromText(text);
      if (nextSite) site = nextSite;

      const first = row.cells[0]?.text ?? "";
      const scores = scoresFromNumbers(numbersIn(row.cells.slice(1), 8));
      if (!scores) continue;

      if ((site === "spine" || site === null) && /^l1-l4$/i.test(first)) {
        bone.spineTScore = scores.tScore;
        bone.spineZScore = scores.zScore;
        continue;
      }

      const hipSide = site === "right_hip" ? "right" : site === "left_hip" ? "left" : null;
      if (!hipSide) continue;

      if (/^neck$/i.test(first)) {
        if (hipSide === "left") {
          bone.hipLeftTScore = scores.tScore;
          bone.hipLeftZScore = scores.zScore;
          hipNeck = { ...hipNeck, left: true };
        } else {
          bone.hipRightTScore = scores.tScore;
          bone.hipRightZScore = scores.zScore;
          hipNeck = { ...hipNeck, right: true };
        }
        continue;
      }

      if (/^total$/i.test(first)) {
        if (hipSide === "left" && !hipNeck.left && bone.hipLeftTScore === null) {
          bone.hipLeftTScore = scores.tScore;
          bone.hipLeftZScore = scores.zScore;
        }
        if (hipSide === "right" && !hipNeck.right && bone.hipRightTScore === null) {
          bone.hipRightTScore = scores.tScore;
          bone.hipRightZScore = scores.zScore;
        }
      }
    }
  }

  return bone;
}

export function applyDiagnosticBone(pages: readonly LayoutPage[], report: DexaReportData): DexaReportData {
  if (hasDiagnosticBone(report)) return report;
  const diagnosticBone = readDiagnosticBone(pages);
  return { ...report, diagnosticBone };
}

export function mergeDiagnosticBone(
  report: DexaReportData,
  incoming: DexaReportData["diagnosticBone"]
): DexaReportData {
  if (hasDiagnosticBone(report) || !incoming) return report;
  return { ...report, diagnosticBone: incoming };
}
