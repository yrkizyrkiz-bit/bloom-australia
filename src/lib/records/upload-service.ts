/**
 * Store a member's document in Cloudflare R2 and index it.
 * Nothing here writes a biomarker result or reads a value out of the file.
 */
import { prisma } from "@/lib/prisma";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import {
  UPLOAD_CONSENT_VERSION,
  decideStoredUpload,
  documentTitle,
  uploadStatusLabel,
  uploadStorageKey,
  fileMatchesDeclaredType,
  type AllowedContentType,
  type RecordType,
  type UploadRequest,
} from "@/lib/records/upload-policy";
import {
  deleteRecordObject,
  headRecordObject,
  isR2Configured,
  presignRecordPut,
  putRecordObject,
  readRecordObject,
  readRecordPrefix,
} from "@/lib/records/r2";

export interface MemberDocument {
  id: string;
  title: string;
  type: RecordType;
  provider: string | null;
  dateLabel: string | null;
  fileName: string;
  byteSize: number;
  status: string;
  statusLabel: string;
  downloadable: boolean;
}

type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

export async function listMemberDocuments(userId: string): Promise<{
  configured: boolean;
  documents: MemberDocument[];
}> {
  const rows = await prisma.memberUpload.findMany({
    where: { userId, status: { in: ["PENDING_REVIEW", "FAILED"] } },
    orderBy: { createdAt: "desc" },
    include: { record: { select: { title: true, provider: true, recordDate: true, type: true } } },
  });
  return {
    configured: isR2Configured(),
    documents: rows.map((row) => toDocument(row)),
  };
}

/** Store the file in R2 and index it for a person to review. */
export async function storeMemberDocument(
  userId: string,
  request: UploadRequest,
  bytes: Uint8Array
): Promise<ServiceResult<MemberDocument>> {
  if (!isR2Configured()) {
    return { ok: false, error: "File storage is not set up", status: 503 };
  }
  if (bytes.byteLength !== request.byteSize || !fileMatchesDeclaredType(bytes, request.contentType)) {
    return { ok: false, error: "That file did not match what was sent", status: 400 };
  }
  const id = crypto.randomUUID();
  const storageKey = uploadStorageKey(userId, id);
  try {
    await putRecordObject({ key: storageKey, contentType: request.contentType, body: bytes });
  } catch {
    return { ok: false, error: "The file could not be stored", status: 503 };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const record = await tx.medicalRecord.create({
        data: {
          userId,
          type: request.recordType,
          title: documentTitle(request.fileName),
          provider: request.provider,
          recordDate: request.recordDate ? new Date(`${request.recordDate}T12:00:00.000Z`) : null,
        },
      });
      await tx.medicalReport.create({
        data: {
          recordId: record.id,
          name: documentTitle(request.fileName),
          storageKey,
          fileName: request.fileName,
          contentType: request.contentType,
          byteSize: request.byteSize,
        },
      });
      await tx.memberUpload.create({
        data: {
          id,
          userId,
          recordId: record.id,
          storageKey,
          fileName: request.fileName,
          contentType: request.contentType,
          byteSize: request.byteSize,
          recordType: request.recordType,
          provider: request.provider,
          recordDate: request.recordDate ? new Date(`${request.recordDate}T12:00:00.000Z`) : null,
          status: "PENDING_REVIEW",
          consentVersion: UPLOAD_CONSENT_VERSION,
          consentedAt: new Date(),
        },
      });
    });
  } catch {
    await deleteRecordObject(storageKey).catch(() => undefined);
    return { ok: false, error: "We could not save that document", status: 500 };
  }

  const saved = await prisma.memberUpload.findFirst({
    where: { id, userId, status: "PENDING_REVIEW" },
    include: { record: { select: { title: true, provider: true, recordDate: true, type: true } } },
  });
  if (!saved) return { ok: false, error: "We could not save that document", status: 500 };
  return { ok: true, value: toDocument(saved) };
}

export async function beginMemberUpload(
  userId: string,
  request: UploadRequest
): Promise<ServiceResult<{ uploadId: string; putUrl: string }>> {
  if (!isR2Configured()) {
    return { ok: false, error: "File storage is not set up", status: 503 };
  }
  const id = crypto.randomUUID();
  const storageKey = uploadStorageKey(userId, id);
  await prisma.memberUpload.create({
    data: {
      id,
      userId,
      storageKey,
      fileName: request.fileName,
      contentType: request.contentType,
      byteSize: request.byteSize,
      recordType: request.recordType,
      provider: request.provider,
      recordDate: request.recordDate ? new Date(`${request.recordDate}T12:00:00.000Z`) : null,
      status: "RECEIVED",
      consentVersion: UPLOAD_CONSENT_VERSION,
      consentedAt: new Date(),
    },
  });
  try {
    const putUrl = await presignRecordPut({
      key: storageKey,
      contentType: request.contentType,
      byteSize: request.byteSize,
    });
    return { ok: true, value: { uploadId: id, putUrl } };
  } catch {
    await prisma.memberUpload.delete({ where: { id } }).catch(() => undefined);
    return { ok: false, error: "File storage is not set up", status: 503 };
  }
}

export async function finishMemberUpload(
  userId: string,
  uploadId: string
): Promise<ServiceResult<MemberDocument>> {
  const upload = await prisma.memberUpload.findFirst({
    where: { id: uploadId, userId },
    include: { record: { select: { title: true, provider: true, recordDate: true, type: true } } },
  });
  if (!upload) return { ok: false, error: "We could not find that upload", status: 404 };
  if (upload.status === "PENDING_REVIEW" && upload.recordId) {
    return { ok: true, value: toDocument(upload) };
  }
  if (upload.status === "FAILED") {
    return { ok: false, error: "That file could not be stored", status: 400 };
  }
  if (!isR2Configured()) {
    return { ok: false, error: "File storage is not set up", status: 503 };
  }

  const [head, prefix] = await Promise.all([
    headRecordObject(upload.storageKey),
    readRecordPrefix(upload.storageKey, 16),
  ]);
  const decision = decideStoredUpload({
    declaredType: upload.contentType as AllowedContentType,
    declaredSize: upload.byteSize,
    storedSize: head?.byteSize ?? null,
    prefix,
  });

  if (decision === "missing") {
    return { ok: false, error: "The file has not arrived yet. Try again.", status: 409 };
  }
  if (decision === "mismatch") {
    await prisma.memberUpload.update({
      where: { id: upload.id },
      data: { status: "FAILED", failureReason: "The stored file did not match what was sent" },
    });
    await deleteRecordObject(upload.storageKey).catch(() => undefined);
    return { ok: false, error: "That file did not match what was sent", status: 400 };
  }

  await prisma.$transaction(async (tx) => {
    const current = await tx.memberUpload.findFirst({ where: { id: upload.id, userId } });
    if (!current || (current.recordId && current.status === "PENDING_REVIEW")) return;
    const record = await tx.medicalRecord.create({
      data: {
        userId,
        type: current.recordType,
        title: documentTitle(current.fileName),
        provider: current.provider,
        recordDate: current.recordDate,
      },
    });
    await tx.medicalReport.create({
      data: {
        recordId: record.id,
        name: documentTitle(current.fileName),
        storageKey: current.storageKey,
        fileName: current.fileName,
        contentType: current.contentType,
        byteSize: current.byteSize,
      },
    });
    await tx.memberUpload.update({
      where: { id: current.id },
      data: { recordId: record.id, status: "PENDING_REVIEW", failureReason: null },
    });
  });

  const saved = await prisma.memberUpload.findFirst({
    where: { id: upload.id, userId, status: "PENDING_REVIEW" },
    include: { record: { select: { title: true, provider: true, recordDate: true, type: true } } },
  });
  if (!saved) return { ok: false, error: "We could not save that document", status: 500 };
  return { ok: true, value: toDocument(saved) };
}

export async function readMemberDocument(
  userId: string,
  uploadId: string
): Promise<ServiceResult<{ fileName: string; contentType: string; bytes: Uint8Array }>> {
  const upload = await prisma.memberUpload.findFirst({
    where: { id: uploadId, userId, status: "PENDING_REVIEW" },
    select: { storageKey: true, fileName: true, contentType: true },
  });
  if (!upload) return { ok: false, error: "We could not find that document", status: 404 };
  if (!isR2Configured()) return { ok: false, error: "File storage is not set up", status: 503 };
  const bytes = await readRecordObject(upload.storageKey);
  if (!bytes) return { ok: false, error: "The file is not available", status: 404 };
  return {
    ok: true,
    value: { fileName: upload.fileName, contentType: upload.contentType, bytes },
  };
}

function toDocument(row: {
  id: string;
  fileName: string;
  byteSize: number;
  status: string;
  recordType: RecordType;
  provider: string | null;
  recordDate: Date | null;
  record: { title: string; provider: string | null; recordDate: Date | null; type: RecordType } | null;
}): MemberDocument {
  const date = row.record?.recordDate ?? row.recordDate;
  const dateKey = date ? date.toISOString().slice(0, 10) : null;
  return {
    id: row.id,
    title: row.record?.title ?? documentTitle(row.fileName),
    type: row.record?.type ?? row.recordType,
    provider: row.record?.provider ?? row.provider,
    dateLabel: dateKey ? dayKeyLabel(dateKey) : null,
    fileName: row.fileName,
    byteSize: row.byteSize,
    status: row.status,
    statusLabel: uploadStatusLabel(row.status),
    downloadable: row.status === "PENDING_REVIEW",
  };
}
