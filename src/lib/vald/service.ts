/**
 * VALD test reports on a member's file.
 * Staff import a report from the provider's PDF and check it before it is saved.
 * The original PDF is kept in Cloudflare R2. The person's name is never read.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { compareBirthDates, type BirthDateCheck } from "@/lib/dexa/import-policy";
import {
  deleteRecordObject,
  isR2Configured,
  putRecordObject,
  readRecordObject,
} from "@/lib/records/r2";
import { safeDownloadName } from "@/lib/records/upload-policy";
import { valdFileError, type ValdSourceFile } from "@/lib/vald/import-policy";
import { parseValdPages, type ValdParseResult } from "@/lib/vald/parse-report";
import { readValdPdf } from "@/lib/vald/read-pdf";
import { checkValdReport, valdReportedAt, type ValdReportData } from "@/lib/vald/report";

export type { BirthDateCheck, ValdSourceFile };

interface StoredValdFile {
  kind: "report";
  key: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  /** True when the birth date on the PDF matched the member's when it was imported. */
  memberMayDownload: boolean;
}

export interface ValdReportView {
  id: string;
  /** YYYY-MM-DD. */
  reportDate: string;
  report: ValdReportData;
  /** The provider's original PDF, by its place in the report's file list. */
  documents: Array<{ index: number; fileName: string }>;
  /** YYYY-MM-DD the report was added to the file. */
  importedOn: string;
  state: string;
  publishedAt: string | null;
  reviewerId: string | null;
}

type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

/** Read a report PDF. Null when it is not a VALD report we can read. */
export async function readValdFile(file: ValdSourceFile): Promise<ValdParseResult | null> {
  return parseValdPages(await readValdPdf(file.bytes));
}

export async function memberValdBirthDateCheck(
  userId: string,
  onReport: string | null
): Promise<BirthDateCheck | null> {
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { dateOfBirth: true } });
  if (!member) return null;
  return compareBirthDates(onReport, member.dateOfBirth);
}

function storageKey(userId: string, reportId: string, name: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(userId) || !/^[A-Za-z0-9_-]+$/.test(reportId) || !/^[a-z0-9.-]+$/.test(name)) {
    throw new Error("Invalid storage key");
  }
  return `members/${userId}/vald/${reportId}/${name}`;
}

function storedFiles(value: Prisma.JsonValue | null): StoredValdFile[] {
  if (!Array.isArray(value)) return [];
  const files: StoredValdFile[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const entry = item as Record<string, unknown>;
    if (entry.kind !== "report") continue;
    if (typeof entry.key !== "string" || typeof entry.fileName !== "string") continue;
    if (typeof entry.contentType !== "string" || typeof entry.byteSize !== "number") continue;
    files.push({
      kind: "report",
      key: entry.key,
      fileName: entry.fileName,
      contentType: entry.contentType,
      byteSize: entry.byteSize,
      memberMayDownload: entry.memberMayDownload === true,
    });
  }
  return files;
}

function toView(
  row: {
    id: string;
    report: Prisma.JsonValue;
    files: Prisma.JsonValue | null;
    createdAt: Date;
    state?: string | null;
    publishedAt?: Date | null;
    reviewerId?: string | null;
  },
  audience: "staff" | "member"
): ValdReportView | null {
  // A saved report is never refused for its date, so "today" is set far ahead.
  const checked = checkValdReport(row.report, new Date("9999-01-01T00:00:00.000Z"));
  if (!checked.ok) return null;
  return {
    id: row.id,
    reportDate: checked.report.reportDate,
    report: checked.report,
    documents: storedFiles(row.files).flatMap((file, index) =>
      audience === "staff" || file.memberMayDownload ? [{ index, fileName: file.fileName }] : []
    ),
    importedOn: row.createdAt.toISOString().slice(0, 10),
    state: row.state ?? "published",
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    reviewerId: row.reviewerId ?? null,
  };
}

const VIEW_FIELDS = {
  id: true,
  report: true,
  files: true,
  createdAt: true,
  state: true,
  publishedAt: true,
  reviewerId: true,
} as const;

async function list(
  userId: string,
  audience: "staff" | "member",
  options?: { publishedOnly?: boolean }
): Promise<ValdReportView[]> {
  const rows = await prisma.valdReport.findMany({
    where: options?.publishedOnly ? { userId, state: "published" } : { userId },
    orderBy: { reportDate: "desc" },
    select: VIEW_FIELDS,
  });
  return rows.flatMap((row) => {
    const view = toView(row, audience);
    return view ? [view] : [];
  });
}

/** Every VALD report on a member's file, newest first, with every original file. */
export function listValdReports(userId: string): Promise<ValdReportView[]> {
  return list(userId, "staff");
}

/**
 * The member's own view of published reports. The original PDF is offered only when the birth
 * date on it matched theirs at import, so a member is never handed a PDF that names someone else.
 */
export function listMemberValdReports(userId: string): Promise<ValdReportView[]> {
  return list(userId, "member", { publishedOnly: true });
}

/** Save a report staff have checked. A new import stays unpublished until staff publish it. */
export async function createValdReport(input: {
  userId: string;
  /** Null when the report was loaded by a script, not by a signed-in staff member. */
  staffUserId: string | null;
  report: unknown;
  files: readonly ValdSourceFile[];
  publish?: boolean;
}): Promise<ServiceResult<ValdReportView>> {
  const checked = checkValdReport(input.report);
  if (!checked.ok) return { ok: false, error: checked.error, status: 400 };
  const fileError = valdFileError(input.files);
  if (fileError) return { ok: false, error: fileError, status: 400 };
  const file = input.files[0];

  const member = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { id: true, dateOfBirth: true },
  });
  if (!member) return { ok: false, error: "We could not find that member", status: 404 };

  const report = checked.report;
  const reportDate = valdReportedAt(report);
  const existing = await prisma.valdReport.findUnique({
    where: { userId_reportDate: { userId: input.userId, reportDate } },
    select: { id: true },
  });
  if (existing) {
    return {
      ok: false,
      error: "A report for that date is already on this member's file. Remove it to import again.",
      status: 409,
    };
  }

  let read: ValdParseResult | null = null;
  try {
    read = await readValdFile(file);
  } catch {
    read = null;
  }
  if (!read) return { ok: false, error: "That file is not a VALD report we can read", status: 422 };
  const memberMayDownload = compareBirthDates(read.birthDate, member.dateOfBirth) === "match";

  const id = crypto.randomUUID();
  const stored: StoredValdFile[] = [];
  if (isR2Configured()) {
    try {
      const key = storageKey(input.userId, id, "report.pdf");
      // Listed before the upload, so a failure part-way through still removes the object.
      stored.push({
        kind: "report",
        key,
        fileName: safeDownloadName(file.fileName),
        contentType: "application/pdf",
        byteSize: file.bytes.byteLength,
        memberMayDownload,
      });
      await putRecordObject({ key, contentType: "application/pdf", body: file.bytes });
    } catch {
      await removeObjects(stored);
      return { ok: false, error: "The report file could not be stored", status: 503 };
    }
  }

  try {
    const publish = input.publish === true;
    const row = await prisma.valdReport.create({
      data: {
        id,
        userId: input.userId,
        reportDate,
        report: report as unknown as Prisma.InputJsonValue,
        files: stored as unknown as Prisma.InputJsonValue,
        importedByUserId: input.staffUserId,
        state: publish ? "published" : "extracted",
        publishedAt: publish ? new Date() : null,
        reviewerId: publish ? input.staffUserId : null,
      },
      select: VIEW_FIELDS,
    });
    const view = toView(row, "staff");
    if (!view) throw new Error("Saved report could not be read back");
    return { ok: true, value: view };
  } catch {
    await removeObjects(stored);
    return { ok: false, error: "We could not save that report", status: 500 };
  }
}

/** Publish a checked VALD report so the member can see the results and the Insights report. */
export async function publishValdReport(input: {
  userId: string;
  reportId: string;
  reviewerId: string | null;
}): Promise<ServiceResult<ValdReportView>> {
  const row = await prisma.valdReport.findFirst({
    where: { id: input.reportId, userId: input.userId },
    select: { id: true, state: true },
  });
  if (!row) return { ok: false, error: "We could not find that report", status: 404 };
  if (row.state === "published") return { ok: false, error: "This report is already published.", status: 409 };

  try {
    const updated = await prisma.valdReport.update({
      where: { id: row.id },
      data: {
        state: "published",
        publishedAt: new Date(),
        reviewerId: input.reviewerId,
      },
      select: VIEW_FIELDS,
    });
    const view = toView(updated, "staff");
    if (!view) throw new Error("Saved report could not be read back");
    return { ok: true, value: view };
  } catch {
    return { ok: false, error: "We could not publish that report", status: 500 };
  }
}

export async function deleteValdReport(userId: string, reportId: string): Promise<ServiceResult<null>> {
  const row = await prisma.valdReport.findFirst({
    where: { id: reportId, userId },
    select: { id: true, files: true },
  });
  if (!row) return { ok: false, error: "We could not find that report", status: 404 };
  await prisma.valdReport.delete({ where: { id: row.id } });
  await removeObjects(storedFiles(row.files));
  return { ok: true, value: null };
}

/** A report's original PDF. A member gets it only when it was marked as theirs at import. */
export async function readValdReportFile(
  userId: string,
  reportId: string,
  index: number,
  audience: "staff" | "member"
): Promise<ServiceResult<{ fileName: string; contentType: string; bytes: Uint8Array }>> {
  const row = await prisma.valdReport.findFirst({
    where: audience === "member" ? { id: reportId, userId, state: "published" } : { id: reportId, userId },
    select: { files: true },
  });
  const file = row ? storedFiles(row.files)[index] : undefined;
  if (!file || (audience === "member" && !file.memberMayDownload)) {
    return { ok: false, error: "We could not find that file", status: 404 };
  }
  if (!isR2Configured()) return { ok: false, error: "File storage is not set up", status: 503 };
  const bytes = await readRecordObject(file.key);
  if (!bytes) return { ok: false, error: "The file is not available", status: 404 };
  return { ok: true, value: { fileName: file.fileName, contentType: file.contentType, bytes } };
}

async function removeObjects(files: readonly StoredValdFile[]): Promise<void> {
  if (files.length === 0 || !isR2Configured()) return;
  await Promise.all(files.map((file) => deleteRecordObject(file.key).catch(() => undefined)));
}
