/**
 * VO2 max tests on a member's file.
 * Staff import a test from the analyser's two export files and check it before it is saved.
 * The original files are kept in Cloudflare R2 for staff. The athlete's name is never read.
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
import { pairVo2Files, type Vo2SourceFile } from "@/lib/vo2/import-policy";
import { parseVo2Test, type Vo2ParseResult } from "@/lib/vo2/parse-test";
import { checkVo2Report, vo2TestedAt, type Vo2ReportData } from "@/lib/vo2/report";
import { readXlsxSheet } from "@/lib/vo2/xlsx";

export type { BirthDateCheck, Vo2SourceFile };

interface StoredVo2File {
  kind: "details" | "readings";
  key: string;
  fileName: string;
  contentType: string;
  byteSize: number;
}

export interface Vo2TestView {
  id: string;
  /** YYYY-MM-DD. */
  testDate: string;
  report: Vo2ReportData;
  /** The analyser's original export files, by their place in the test's file list. Staff only. */
  documents: Array<{ index: number; fileName: string }>;
  /** YYYY-MM-DD the test was added to the file. */
  importedOn: string;
  state: string;
  publishedAt: string | null;
  reviewerId: string | null;
}

type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Read the two export files of one test. Null when they are not the analyser's files. */
export function readVo2Files(files: readonly Vo2SourceFile[]): ServiceResult<Vo2ParseResult | null> {
  const pair = pairVo2Files(files);
  if (!pair.ok) return { ok: false, error: pair.error, status: 400 };
  const sheet = readXlsxSheet(pair.readings.bytes);
  if (!sheet) return { ok: true, value: null };
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: false }).decode(pair.details.bytes);
  } catch {
    return { ok: true, value: null };
  }
  return { ok: true, value: parseVo2Test(text, sheet) };
}

export async function memberVo2BirthDateCheck(
  userId: string,
  onReport: string | null
): Promise<BirthDateCheck | null> {
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { dateOfBirth: true } });
  if (!member) return null;
  return compareBirthDates(onReport, member.dateOfBirth);
}

function storageKey(userId: string, testId: string, name: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(userId) || !/^[A-Za-z0-9_-]+$/.test(testId) || !/^[a-z0-9.-]+$/.test(name)) {
    throw new Error("Invalid storage key");
  }
  return `members/${userId}/vo2/${testId}/${name}`;
}

function storedFiles(value: Prisma.JsonValue | null): StoredVo2File[] {
  if (!Array.isArray(value)) return [];
  const files: StoredVo2File[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const entry = item as Record<string, unknown>;
    if (entry.kind !== "details" && entry.kind !== "readings") continue;
    if (typeof entry.key !== "string" || typeof entry.fileName !== "string") continue;
    if (typeof entry.contentType !== "string" || typeof entry.byteSize !== "number") continue;
    files.push({
      kind: entry.kind,
      key: entry.key,
      fileName: entry.fileName,
      contentType: entry.contentType,
      byteSize: entry.byteSize,
    });
  }
  return files;
}

function toView(row: {
  id: string;
  report: Prisma.JsonValue;
  files: Prisma.JsonValue | null;
  createdAt: Date;
  state?: string | null;
  publishedAt?: Date | null;
  reviewerId?: string | null;
}): Vo2TestView | null {
  const checked = checkVo2Report(row.report);
  if (!checked.ok) return null;
  return {
    id: row.id,
    testDate: checked.report.testDate,
    report: checked.report,
    documents: storedFiles(row.files).map((file, index) => ({ index, fileName: file.fileName })),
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

/** Every VO2 max test on a member's file, newest first. */
export async function listVo2Tests(userId: string, options?: { publishedOnly?: boolean }): Promise<Vo2TestView[]> {
  const rows = await prisma.vo2Test.findMany({
    where: options?.publishedOnly ? { userId, state: "published" } : { userId },
    orderBy: { testedAt: "desc" },
    select: VIEW_FIELDS,
  });
  return rows.flatMap((row) => {
    const view = toView(row);
    return view ? [view] : [];
  });
}

/** The member's own view: published tests, without the list of staff files. */
export async function listMemberVo2Tests(userId: string): Promise<Vo2TestView[]> {
  return (await listVo2Tests(userId, { publishedOnly: true })).map((test) => ({ ...test, documents: [] }));
}

/** Save a test staff have checked. A new import stays unpublished until staff publish it. */
export async function createVo2Test(input: {
  userId: string;
  /** Null when the test was loaded by a script, not by a signed-in staff member. */
  staffUserId: string | null;
  report: unknown;
  files: readonly Vo2SourceFile[];
  publish?: boolean;
}): Promise<ServiceResult<Vo2TestView>> {
  const checked = checkVo2Report(input.report);
  if (!checked.ok) return { ok: false, error: checked.error, status: 400 };
  const pair = pairVo2Files(input.files);
  if (!pair.ok) return { ok: false, error: pair.error, status: 400 };

  const member = await prisma.user.findUnique({ where: { id: input.userId }, select: { id: true } });
  if (!member) return { ok: false, error: "We could not find that member", status: 404 };

  const report = checked.report;
  const testedAt = vo2TestedAt(report);
  const existing = await prisma.vo2Test.findUnique({
    where: { userId_testedAt: { userId: input.userId, testedAt } },
    select: { id: true },
  });
  if (existing) {
    return {
      ok: false,
      error: "A test for that date and time is already on this member's file. Remove it to import again.",
      status: 409,
    };
  }

  const id = crypto.randomUUID();
  const stored: StoredVo2File[] = [];
  if (isR2Configured()) {
    try {
      for (const [kind, file, name, contentType] of [
        ["details", pair.details, "details.txt", "text/plain; charset=utf-8"],
        ["readings", pair.readings, "readings.xlsx", XLSX_TYPE],
      ] as const) {
        const key = storageKey(input.userId, id, name);
        // Each file is listed before its upload, so a failure part-way through still removes it.
        stored.push({
          kind,
          key,
          fileName: safeDownloadName(file.fileName),
          contentType,
          byteSize: file.bytes.byteLength,
        });
        await putRecordObject({ key, contentType, body: file.bytes });
      }
    } catch {
      await removeObjects(stored);
      return { ok: false, error: "The export files could not be stored", status: 503 };
    }
  }

  try {
    const publish = input.publish === true;
    const row = await prisma.vo2Test.create({
      data: {
        id,
        userId: input.userId,
        testedAt,
        report: report as unknown as Prisma.InputJsonValue,
        files: stored as unknown as Prisma.InputJsonValue,
        importedByUserId: input.staffUserId,
        state: publish ? "published" : "extracted",
        publishedAt: publish ? new Date() : null,
        reviewerId: publish ? input.staffUserId : null,
      },
      select: VIEW_FIELDS,
    });
    const view = toView(row);
    if (!view) throw new Error("Saved test could not be read back");
    return { ok: true, value: view };
  } catch {
    await removeObjects(stored);
    return { ok: false, error: "We could not save that test", status: 500 };
  }
}

/** Publish a checked VO2 test so the member can see the results and the Insights report. */
export async function publishVo2Test(input: {
  userId: string;
  testId: string;
  reviewerId: string | null;
}): Promise<ServiceResult<Vo2TestView>> {
  const row = await prisma.vo2Test.findFirst({
    where: { id: input.testId, userId: input.userId },
    select: { id: true, state: true },
  });
  if (!row) return { ok: false, error: "We could not find that test", status: 404 };
  if (row.state === "published") return { ok: false, error: "This test is already published.", status: 409 };

  try {
    const updated = await prisma.vo2Test.update({
      where: { id: row.id },
      data: {
        state: "published",
        publishedAt: new Date(),
        reviewerId: input.reviewerId,
      },
      select: VIEW_FIELDS,
    });
    const view = toView(updated);
    if (!view) throw new Error("Saved test could not be read back");
    return { ok: true, value: view };
  } catch {
    return { ok: false, error: "We could not publish that test", status: 500 };
  }
}

export async function deleteVo2Test(userId: string, testId: string): Promise<ServiceResult<null>> {
  const row = await prisma.vo2Test.findFirst({
    where: { id: testId, userId },
    select: { id: true, files: true },
  });
  if (!row) return { ok: false, error: "We could not find that test", status: 404 };
  await prisma.vo2Test.delete({ where: { id: row.id } });
  await removeObjects(storedFiles(row.files));
  return { ok: true, value: null };
}

/** One of a test's original export files, for staff. */
export async function readVo2File(
  userId: string,
  testId: string,
  index: number
): Promise<ServiceResult<{ fileName: string; contentType: string; bytes: Uint8Array }>> {
  const row = await prisma.vo2Test.findFirst({
    where: { id: testId, userId },
    select: { files: true },
  });
  const file = row ? storedFiles(row.files)[index] : undefined;
  if (!file) return { ok: false, error: "We could not find that file", status: 404 };
  if (!isR2Configured()) return { ok: false, error: "File storage is not set up", status: 503 };
  const bytes = await readRecordObject(file.key);
  if (!bytes) return { ok: false, error: "The file is not available", status: 404 };
  return { ok: true, value: { fileName: file.fileName, contentType: file.contentType, bytes } };
}

async function removeObjects(files: readonly StoredVo2File[]): Promise<void> {
  if (files.length === 0 || !isR2Configured()) return;
  await Promise.all(files.map((file) => deleteRecordObject(file.key).catch(() => undefined)));
}
