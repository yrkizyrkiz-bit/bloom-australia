/**
 * Member uploads are read with the same blood-test parser as the admin upload.
 * The draft stays on the upload until a person confirms it. It must not become
 * a biomarker result, and George must not cite it until a clinician has signed
 * the guardrails.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { citedResultChatEnabled } from "@/lib/chat/guardrail-review";
import { r2ConfigFrom } from "@/lib/records/r2";
import { canReadAutomatically, reviewDraftFromParse } from "@/lib/records/upload-extraction";
import {
  decideStoredUpload,
  documentTitle,
  fileMatchesDeclaredType,
  parseUploadRequest,
  safeDownloadName,
  uploadStorageKey,
} from "@/lib/records/upload-policy";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function request(overrides: Record<string, unknown> = {}) {
  return parseUploadRequest({
    fileName: "panel.pdf",
    contentType: "application/pdf",
    byteSize: 1200,
    consent: true,
    recordType: "PATHOLOGY",
    provider: "Example Lab",
    recordDate: "2026-06-16",
    ...overrides,
  });
}

describe("upload rules", () => {
  it("accepts a consented PDF and keeps the date", () => {
    const parsed = request();
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.request.recordDate).toBe("2026-06-16");
    expect(parsed.request.provider).toBe("Example Lab");
  });

  it("rejects a missing consent, an oversized file, a mismatched name and a bad day", () => {
    expect(request({ consent: false }).ok).toBe(false);
    expect(request({ byteSize: 21 * 1024 * 1024 }).ok).toBe(false);
    expect(request({ fileName: "panel.exe", contentType: "application/pdf" }).ok).toBe(false);
    expect(request({ fileName: "notes.pdf.exe" }).ok).toBe(false);
    expect(request({ recordDate: "2026-02-31" }).ok).toBe(false);
    expect(request({ fileName: "../secret.pdf" }).ok).toBe(false);
  });

  it("checks the file's own bytes, not only the name", () => {
    expect(fileMatchesDeclaredType(pdf, "application/pdf")).toBe(true);
    expect(fileMatchesDeclaredType(jpeg, "application/pdf")).toBe(false);
    expect(fileMatchesDeclaredType(png, "image/png")).toBe(true);
    expect(
      decideStoredUpload({
        declaredType: "application/pdf",
        declaredSize: 5,
        storedSize: 5,
        prefix: pdf,
      })
    ).toBe("pending_review");
    expect(
      decideStoredUpload({
        declaredType: "application/pdf",
        declaredSize: 5,
        storedSize: 4,
        prefix: pdf,
      })
    ).toBe("mismatch");
    expect(
      decideStoredUpload({
        declaredType: "image/jpeg",
        declaredSize: 4,
        storedSize: null,
        prefix: null,
      })
    ).toBe("missing");
  });

  it("builds a private storage key and a safe download name", () => {
    expect(uploadStorageKey("member1", "upload1")).toBe("members/member1/records/upload1");
    expect(() => uploadStorageKey("../member", "upload1")).toThrow();
    expect(safeDownloadName("my report (final).pdf")).toBe("my-report-final.pdf");
    expect(documentTitle("lipid-panel.pdf")).toBe("lipid panel");
  });

  it("stays off unless every R2 setting is present, and ignores an unsafe endpoint", () => {
    expect(
      r2ConfigFrom({
        R2_ACCOUNT_ID: "abc",
        R2_ACCESS_KEY_ID: "key",
        R2_SECRET_ACCESS_KEY: "secret",
        R2_BUCKET: "records",
      })?.endpoint
    ).toBe("https://abc.r2.cloudflarestorage.com");
    expect(r2ConfigFrom({ R2_ACCOUNT_ID: "abc", R2_BUCKET: "records" })).toBeNull();
    expect(
      r2ConfigFrom({
        R2_ACCOUNT_ID: "abc",
        R2_ACCESS_KEY_ID: "key",
        R2_SECRET_ACCESS_KEY: "secret",
        R2_BUCKET: "records",
        R2_ENDPOINT: "http://evil.example",
      })
    ).toBeNull();
  });
});

describe("a member upload keeps a review draft and drops the patient name", () => {
  it("keeps lab, dates and values, and ignores a patient name", () => {
    const draft = reviewDraftFromParse({
      labName: "Example Lab",
      patientName: "Should not be kept",
      testDates: ["2026-12-09", "not-a-date"],
      biomarkers: [
        {
          biomarkerId: "hemoglobin",
          name: "Haemoglobin",
          value: 126,
          unit: "g/L",
          testDate: "2026-12-09",
          confidence: 0.95,
          isHistorical: false,
          flag: "L",
        },
      ],
    });
    expect(draft?.labName).toBe("Example Lab");
    expect(draft?.testDates).toEqual(["2026-12-09"]);
    expect(draft?.biomarkers).toHaveLength(1);
    expect(draft?.biomarkers[0]?.value).toBe(126);
    expect(JSON.stringify(draft)).not.toContain("Should not be kept");
    expect(reviewDraftFromParse({ biomarkers: [] })).toBeNull();
    expect(reviewDraftFromParse({ mode: "demo", data: { biomarkers: [] } })).toBeNull();
  });

  it("reads a normal PDF or image and leaves an oversized file for a person", () => {
    expect(canReadAutomatically("application/pdf", 2 * 1024 * 1024)).toBe(true);
    expect(canReadAutomatically("application/pdf", 11 * 1024 * 1024)).toBe(false);
    expect(canReadAutomatically("image/png", 1024)).toBe(true);
    expect(canReadAutomatically("image/jpeg", 6 * 1024 * 1024)).toBe(false);
    expect(canReadAutomatically("image/gif", 1024)).toBe(false);
  });
});

describe("uploads do not become results, and cited George chat stays off", () => {
  it("the upload service reads a file for review and never writes a biomarker result", () => {
    const service = read("src/lib/records/upload-service.ts");
    expect(service).toContain("parseBloodTestFiles");
    expect(service).toContain("{ allowDemo: false }");
    expect(service).toContain('status: "EXTRACTING"');
    expect(service).toContain('status: "PENDING_REVIEW"');
    expect(service).not.toMatch(/biomarkerResult/);
    expect(service).not.toMatch(/status:\s*"IMPORTED"/);
    expect(service).not.toMatch(/generateMockExtraction/);
    const parser = read("src/lib/blood-test/parse-document.ts");
    expect(parser).toContain("export async function parseBloodTestFiles");
    expect(parser).not.toMatch(/biomarkerResult/);
    const form = read("src/components/portal/records/UploadRecordForm.tsx");
    expect(form).toContain("Upload your records");
    expect(form).toContain("Drop your document here");
    expect(form).not.toMatch(/everlab/i);
  });

  it("clinical review of George's guardrails is not recorded, so cited chat is off", () => {
    expect(citedResultChatEnabled()).toBe(false);
    expect(existsSync(join(process.cwd(), "src/app/dashboard/chat/page.tsx"))).toBe(false);
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model Conversation");
    expect(schema).toContain("model InboxItem");
    expect(schema).toContain("model MedicalRecord");
    expect(schema).toContain("model MemberUpload");
  });
});
