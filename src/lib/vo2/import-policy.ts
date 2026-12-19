/**
 * What staff may send when importing a VO2 max test.
 * A test is two export files from the analyser: the test details (a text file) and the
 * averaged readings (a spreadsheet). No imports, so the dialog and the server use the same rules.
 */

/** Both files together. They are a few kilobytes each. */
export const MAX_VO2_BYTES = 2 * 1024 * 1024;

export const VO2_FILES_HINT = "Choose both export files: Details.txt and DataAverage.xlsx";

export interface Vo2SourceFile {
  fileName: string;
  bytes: Uint8Array;
}

function looksLikeWorkbook(file: Vo2SourceFile): boolean {
  const { bytes } = file;
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

export type Vo2FilePair =
  | { ok: true; details: Vo2SourceFile; readings: Vo2SourceFile }
  | { ok: false; error: string };

/** Tell the details file from the readings file by what is inside, not by the file name. */
export function pairVo2Files(files: readonly Vo2SourceFile[]): Vo2FilePair {
  if (files.length !== 2) return { ok: false, error: VO2_FILES_HINT };
  const total = files.reduce((sum, file) => sum + file.bytes.byteLength, 0);
  if (total > MAX_VO2_BYTES) return { ok: false, error: "The two files must be 2 MB or smaller in total" };
  const readings = files.filter(looksLikeWorkbook);
  const details = files.filter((file) => !looksLikeWorkbook(file));
  if (readings.length !== 1 || details.length !== 1) return { ok: false, error: VO2_FILES_HINT };
  return { ok: true, details: details[0], readings: readings[0] };
}
