/**
 * What staff may send when importing a DEXA scan, and how a report is matched to a member.
 * No imports, so the import dialog and the server use the same rules.
 */

export const MAX_DEXA_FILES = 3;
/** All files together. Kept under the hosting limit for one request. */
export const MAX_DEXA_BYTES = 5 * 1024 * 1024;

export interface DexaSourceFile {
  fileName: string;
  bytes: Uint8Array;
}

export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

/** Why a set of chosen files cannot be read, or null when it can. */
export function dexaFilesError(files: readonly DexaSourceFile[]): string | null {
  if (files.length === 0) return "Choose the report PDF";
  if (files.length > MAX_DEXA_FILES) return `Choose up to ${MAX_DEXA_FILES} files for one scan`;
  const total = files.reduce((sum, file) => sum + file.bytes.byteLength, 0);
  if (total > MAX_DEXA_BYTES) return "The report files must be 5 MB or smaller in total";
  if (files.some((file) => !isPdf(file.bytes))) return "The report must be a PDF";
  return null;
}

export type BirthDateCheck = "match" | "mismatch" | "unknown";

/**
 * Compare the birth date on a report with the member's own.
 * A stored date can sit a day either side because of time zones, so one day apart still matches.
 */
export function compareBirthDates(onReport: string | null, onFile: Date | null): BirthDateCheck {
  if (!onReport || !onFile) return "unknown";
  const report = Date.parse(`${onReport}T12:00:00.000Z`);
  if (Number.isNaN(report)) return "unknown";
  const days = Math.abs(report - onFile.getTime()) / 86_400_000;
  return days <= 1.5 ? "match" : "mismatch";
}
