/**
 * What a member may add to their records.
 * The file is stored for a person to review. It is not read into biomarker results.
 */

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const UPLOAD_CONSENT_VERSION = "2026-12-13";

export const UPLOAD_CONSENT_TEXT =
  "I confirm this document is mine, or I have the right to share it with Sanative. It will be stored so the care team can review it. Results from this file are not added to my biomarkers until a person has reviewed them.";

export const RECORD_TYPES = ["PATHOLOGY", "IMAGING", "IMMUNISATION", "OTHER"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const RECORD_TYPE_LABEL: Record<RecordType, string> = {
  PATHOLOGY: "Pathology",
  IMAGING: "Imaging",
  IMMUNISATION: "Immunisation",
  OTHER: "Other",
};

const ALLOWED = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
} as const;

export type AllowedContentType = keyof typeof ALLOWED;

export interface UploadRequest {
  fileName: string;
  contentType: AllowedContentType;
  byteSize: number;
  consent: true;
  recordType: RecordType;
  provider: string | null;
  recordDate: string | null;
}

export type UploadRequestResult =
  | { ok: true; request: UploadRequest }
  | { ok: false; error: string };

const SHORT_MAX = 120;

export function parseUploadRequest(body: unknown): UploadRequestResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Nothing to add" };
  }
  const input = body as Record<string, unknown>;

  if (input.consent !== true) {
    return { ok: false, error: "Confirm you can share this document before adding it" };
  }

  const fileName = typeof input.fileName === "string" ? input.fileName.trim() : "";
  const contentType = input.contentType;
  const byteSize = input.byteSize;
  if (!fileName || fileName.length > 200) {
    return { ok: false, error: "Choose a PDF, JPEG or PNG" };
  }
  if (fileName.includes("/") || fileName.includes("\\") || fileName.includes("\0")) {
    return { ok: false, error: "Choose a PDF, JPEG or PNG" };
  }
  if (
    contentType !== "application/pdf" &&
    contentType !== "image/jpeg" &&
    contentType !== "image/png"
  ) {
    return { ok: false, error: "Choose a PDF, JPEG or PNG" };
  }
  const extension = fileExtension(fileName);
  if (!extension || !(ALLOWED[contentType] as readonly string[]).includes(extension)) {
    return { ok: false, error: "The file type does not match its name" };
  }
  if (!Number.isInteger(byteSize) || typeof byteSize !== "number" || byteSize < 1) {
    return { ok: false, error: "That file is empty" };
  }
  if (byteSize > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "Files must be 20 MB or smaller" };
  }

  const recordType = input.recordType;
  if (typeof recordType !== "string" || !RECORD_TYPES.includes(recordType as RecordType)) {
    return { ok: false, error: "Choose what kind of record this is" };
  }

  const provider = optionalShort(input.provider, "Provider");
  if (!provider.ok) return provider;
  const recordDate = optionalDay(input.recordDate);
  if (!recordDate.ok) return recordDate;

  return {
    ok: true,
    request: {
      fileName: fileName.slice(0, 200),
      contentType,
      byteSize,
      consent: true,
      recordType: recordType as RecordType,
      provider: provider.value,
      recordDate: recordDate.value,
    },
  };
}

export function fileMatchesDeclaredType(bytes: Uint8Array, contentType: AllowedContentType): boolean {
  if (contentType === "application/pdf") {
    return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  }
  if (contentType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export type StoredUploadDecision = "pending_review" | "missing" | "mismatch";

/** After the file reaches storage, decide whether a person can review it. */
export function decideStoredUpload(input: {
  declaredType: AllowedContentType;
  declaredSize: number;
  storedSize: number | null;
  prefix: Uint8Array | null;
}): StoredUploadDecision {
  if (input.storedSize === null || input.prefix === null) return "missing";
  if (input.storedSize !== input.declaredSize) return "mismatch";
  if (!fileMatchesDeclaredType(input.prefix, input.declaredType)) return "mismatch";
  return "pending_review";
}

export function uploadStorageKey(userId: string, uploadId: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(userId) || !/^[A-Za-z0-9_-]+$/.test(uploadId)) {
    throw new Error("Invalid storage key");
  }
  return `members/${userId}/records/${uploadId}`;
}

export function safeDownloadName(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() ?? "record";
  const cleaned = base
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/-\./g, ".")
    .replace(/^\.+/, "")
    .slice(0, 120);
  return cleaned || "record";
}

export function contentDisposition(fileName: string): string {
  return `attachment; filename="${safeDownloadName(fileName)}"`;
}

export function documentTitle(fileName: string): string {
  const base = safeDownloadName(fileName).replace(/\.[A-Za-z0-9]+$/, "");
  const words = base.replace(/[-_]+/g, " ").trim();
  return (words || "Uploaded record").slice(0, SHORT_MAX);
}

export function uploadStatusLabel(status: string): string {
  if (status === "RECEIVED") return "Waiting for the file";
  if (status === "EXTRACTING") return "Reading the document";
  if (status === "PENDING_REVIEW") return "Stored for review";
  if (status === "FAILED") return "Could not store the file";
  return "On file";
}

function fileExtension(fileName: string): string | null {
  const base = fileName.split(/[/\\]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return null;
  return base.slice(dot).toLowerCase();
}

function optionalShort(
  value: unknown,
  label: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: `${label} must be text` };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  return { ok: true, value: trimmed.slice(0, SHORT_MAX) };
}

function optionalDay(
  value: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === "") return { ok: true, value: null };
  if (typeof value !== "string" || !isRealDay(value)) {
    return { ok: false, error: "Enter the document date as a real day" };
  }
  return { ok: true, value };
}

function isRealDay(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
