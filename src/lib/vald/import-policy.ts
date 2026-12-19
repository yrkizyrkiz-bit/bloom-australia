/**
 * What staff may send when importing a VALD report.
 * A report is one PDF, exported from the provider's VALD account.
 * No imports beyond the shared PDF check, so the dialog and the server use the same rules.
 */
import { isPdf } from "@/lib/dexa/import-policy";

export const MAX_VALD_BYTES = 5 * 1024 * 1024;

export const VALD_FILE_HINT = "Choose the VALD report PDF";

export interface ValdSourceFile {
  fileName: string;
  bytes: Uint8Array;
}

/** Why the chosen file cannot be read, or null when it can. */
export function valdFileError(files: readonly ValdSourceFile[]): string | null {
  if (files.length === 0) return VALD_FILE_HINT;
  if (files.length > 1) return "Choose one report PDF at a time";
  if (files[0].bytes.byteLength > MAX_VALD_BYTES) return "The report must be 5 MB or smaller";
  if (!isPdf(files[0].bytes)) return "The report must be a PDF";
  return null;
}
