/**
 * DEXA scans on a member's file.
 * Staff import a scan from the provider's report and check it before it is saved.
 * The original PDF and the scan pictures are kept in Cloudflare R2. The patient's name is never read.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseDexaPages, type DexaParseResult } from "@/lib/dexa/parse-report";
import { readDexaPdf, type DexaScanImage } from "@/lib/dexa/read-pdf";
import { checkDexaReport, type DexaReportData } from "@/lib/dexa/report";
import type { LayoutPage } from "@/lib/dexa/layout";
import {
  deleteRecordObject,
  isR2Configured,
  putRecordObject,
  readRecordObject,
} from "@/lib/records/r2";
import { safeDownloadName } from "@/lib/records/upload-policy";
import {
  compareBirthDates,
  dexaFilesError,
  type BirthDateCheck,
  type DexaSourceFile,
} from "@/lib/dexa/import-policy";

export type { BirthDateCheck, DexaSourceFile };

interface StoredDexaFile {
  kind: "report" | "image";
  key: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  caption: string | null;
}

export interface DexaScanView {
  id: string;
  /** YYYY-MM-DD. */
  scanDate: string;
  report: DexaReportData;
  /** Scan pictures, by their place in the scan's file list. */
  images: Array<{ index: number; caption: string }>;
  /** The provider's original report files. */
  documents: Array<{ index: number; fileName: string }>;
  /** YYYY-MM-DD the scan was added to the file. */
  importedOn: string;
  state: string;
  analysis: unknown;
  publishedAt: string | null;
  reviewerId: string | null;
}

type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

/** Read the report files for one scan. Null when the layout is not one we can read. */
export async function readDexaFiles(files: readonly DexaSourceFile[]): Promise<{
  parsed: DexaParseResult | null;
  images: DexaScanImage[];
}> {
  const pages: LayoutPage[] = [];
  const images: DexaScanImage[] = [];
  for (const file of files) {
    const read = await readDexaPdf(file.bytes);
    pages.push(...read.pages);
    for (const image of read.images) {
      if (!images.some((kept) => kept.caption === image.caption)) images.push(image);
    }
  }
  return { parsed: parseDexaPages(pages), images };
}

export async function memberBirthDateCheck(userId: string, onReport: string | null): Promise<BirthDateCheck | null> {
  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: { dateOfBirth: true },
  });
  if (!member) return null;
  return compareBirthDates(onReport, member.dateOfBirth);
}

function storageKey(userId: string, scanId: string, name: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(userId) || !/^[A-Za-z0-9_-]+$/.test(scanId) || !/^[a-z0-9.-]+$/.test(name)) {
    throw new Error("Invalid storage key");
  }
  return `members/${userId}/dexa/${scanId}/${name}`;
}

function storedFiles(value: Prisma.JsonValue | null): StoredDexaFile[] {
  if (!Array.isArray(value)) return [];
  const files: StoredDexaFile[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const entry = item as Record<string, unknown>;
    if (entry.kind !== "report" && entry.kind !== "image") continue;
    if (typeof entry.key !== "string" || typeof entry.fileName !== "string") continue;
    if (typeof entry.contentType !== "string" || typeof entry.byteSize !== "number") continue;
    files.push({
      kind: entry.kind,
      key: entry.key,
      fileName: entry.fileName,
      contentType: entry.contentType,
      byteSize: entry.byteSize,
      caption: typeof entry.caption === "string" ? entry.caption : null,
    });
  }
  return files;
}

function toView(row: {
  id: string;
  scanDate: Date;
  report: Prisma.JsonValue;
  files: Prisma.JsonValue | null;
  createdAt: Date;
  state?: string | null;
  analysis?: Prisma.JsonValue | null;
  publishedAt?: Date | null;
  reviewerId?: string | null;
}): DexaScanView | null {
  const checked = checkDexaReport(row.report);
  if (!checked.ok) return null;
  const files = storedFiles(row.files);
  return {
    id: row.id,
    scanDate: row.scanDate.toISOString().slice(0, 10),
    report: checked.report,
    images: files.flatMap((file, index) =>
      file.kind === "image" ? [{ index, caption: file.caption ?? "Scan" }] : []
    ),
    documents: files.flatMap((file, index) =>
      file.kind === "report" ? [{ index, fileName: file.fileName }] : []
    ),
    importedOn: row.createdAt.toISOString().slice(0, 10),
    state: row.state ?? "published",
    analysis: row.analysis ?? null,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    reviewerId: row.reviewerId ?? null,
  };
}

const VIEW_FIELDS = {
  id: true,
  scanDate: true,
  report: true,
  files: true,
  createdAt: true,
  state: true,
  analysis: true,
  publishedAt: true,
  reviewerId: true,
} as const;

/** Every DEXA scan on a member's file, newest first. */
export async function listDexaScans(userId: string, options?: { publishedOnly?: boolean }): Promise<DexaScanView[]> {
  const rows = await prisma.dexaScan.findMany({
    where: options?.publishedOnly ? { userId, state: "published" } : { userId },
    orderBy: { scanDate: "desc" },
    select: VIEW_FIELDS,
  });
  return rows.flatMap((row) => {
    const view = toView(row);
    return view ? [view] : [];
  });
}

/** Save a scan staff have checked. The files are read again here for the pictures. */
export async function createDexaScan(input: {
  userId: string;
  /** Null when the scan was loaded by a script, not by a signed-in staff member. */
  staffUserId: string | null;
  report: unknown;
  files: readonly DexaSourceFile[];
  analysis?: unknown;
  publish?: boolean;
  reviewerId?: string | null;
}): Promise<ServiceResult<DexaScanView>> {
  const checked = checkDexaReport(input.report);
  if (!checked.ok) return { ok: false, error: checked.error, status: 400 };
  const filesError = dexaFilesError(input.files);
  if (filesError) return { ok: false, error: filesError, status: 400 };

  const member = await prisma.user.findUnique({ where: { id: input.userId }, select: { id: true } });
  if (!member) return { ok: false, error: "We could not find that member", status: 404 };

  const report = checked.report;
  const scanDate = new Date(`${report.scanDate}T12:00:00.000Z`);
  const existing = await prisma.dexaScan.findUnique({
    where: { userId_scanDate: { userId: input.userId, scanDate } },
    select: { id: true },
  });
  if (existing) {
    return {
      ok: false,
      error: "A scan for that date is already on this member's file. Remove it to import again.",
      status: 409,
    };
  }

  const id = crypto.randomUUID();
  const stored: StoredDexaFile[] = [];
  if (isR2Configured()) {
    try {
      const read = await readDexaFiles(input.files);
      for (const [index, file] of input.files.entries()) {
        const key = storageKey(input.userId, id, `report-${index + 1}.pdf`);
        // Each file is listed before its upload, so a failure part-way through still removes it.
        stored.push({
          kind: "report",
          key,
          fileName: safeDownloadName(file.fileName),
          contentType: "application/pdf",
          byteSize: file.bytes.byteLength,
          caption: null,
        });
        await putRecordObject({ key, contentType: "application/pdf", body: file.bytes });
      }
      for (const [index, image] of read.images.entries()) {
        const key = storageKey(input.userId, id, `image-${index + 1}.png`);
        stored.push({
          kind: "image",
          key,
          fileName: `dexa-${image.caption.toLowerCase()}.png`,
          contentType: "image/png",
          byteSize: image.png.byteLength,
          caption: image.caption,
        });
        await putRecordObject({ key, contentType: "image/png", body: image.png });
      }
    } catch {
      await removeObjects(stored);
      return { ok: false, error: "The report file could not be stored", status: 503 };
    }
  }

  try {
    const row = await prisma.dexaScan.create({
      data: {
        id,
        userId: input.userId,
        scanDate,
        provider: report.provider,
        device: report.device,
        report: report as unknown as Prisma.InputJsonValue,
        files: stored as unknown as Prisma.InputJsonValue,
        importedByUserId: input.staffUserId,
        state: input.publish === false ? (input.analysis ? "drafted" : "extracted") : "published",
        analysis: input.analysis ? (input.analysis as Prisma.InputJsonValue) : Prisma.JsonNull,
        publishedAt: input.publish === false ? null : new Date(),
        reviewerId: input.publish === false ? null : input.reviewerId ?? input.staffUserId,
      },
      select: VIEW_FIELDS,
    });
    const view = toView(row);
    if (!view) throw new Error("Saved scan could not be read back");
    return { ok: true, value: view };
  } catch {
    await removeObjects(stored);
    return { ok: false, error: "We could not save that scan", status: 500 };
  }
}

export async function updateDexaScanAnalysis(input: {
  userId: string;
  scanId: string;
  analysis: unknown;
  publish?: boolean;
  reviewerId?: string | null;
}): Promise<ServiceResult<DexaScanView>> {
  const row = await prisma.dexaScan.findFirst({
    where: { id: input.scanId, userId: input.userId },
    select: { id: true, state: true },
  });
  if (!row) return { ok: false, error: "We could not find that scan", status: 404 };
  if (row.state === "published" && input.publish !== true) {
    return { ok: false, error: "This scan is already published.", status: 409 };
  }

  try {
    const updated = await prisma.dexaScan.update({
      where: { id: row.id },
      data: {
        analysis: input.analysis as Prisma.InputJsonValue,
        state: input.publish ? "published" : "drafted",
        publishedAt: input.publish ? new Date() : null,
        reviewerId: input.publish ? input.reviewerId ?? null : null,
      },
      select: VIEW_FIELDS,
    });
    const view = toView(updated);
    if (!view) throw new Error("Saved scan could not be read back");
    return { ok: true, value: view };
  } catch {
    return { ok: false, error: "We could not save that report", status: 500 };
  }
}

export async function deleteDexaScan(userId: string, scanId: string): Promise<ServiceResult<null>> {
  const row = await prisma.dexaScan.findFirst({
    where: { id: scanId, userId },
    select: { id: true, files: true },
  });
  if (!row) return { ok: false, error: "We could not find that scan", status: 404 };
  await prisma.dexaScan.delete({ where: { id: row.id } });
  await removeObjects(storedFiles(row.files));
  return { ok: true, value: null };
}

export async function readDexaFile(
  userId: string,
  scanId: string,
  index: number,
  options?: { publishedOnly?: boolean }
): Promise<ServiceResult<{ fileName: string; contentType: string; kind: "report" | "image"; bytes: Uint8Array }>> {
  const row = await prisma.dexaScan.findFirst({
    where: options?.publishedOnly ? { id: scanId, userId, state: "published" } : { id: scanId, userId },
    select: { files: true, state: true },
  });
  const file = row ? storedFiles(row.files)[index] : undefined;
  if (!file) return { ok: false, error: "We could not find that file", status: 404 };
  if (!isR2Configured()) return { ok: false, error: "File storage is not set up", status: 503 };
  const bytes = await readRecordObject(file.key);
  if (!bytes) return { ok: false, error: "The file is not available", status: 404 };
  return {
    ok: true,
    value: { fileName: file.fileName, contentType: file.contentType, kind: file.kind, bytes },
  };
}

async function removeObjects(files: readonly StoredDexaFile[]): Promise<void> {
  if (files.length === 0 || !isR2Configured()) return;
  await Promise.all(files.map((file) => deleteRecordObject(file.key).catch(() => undefined)));
}
