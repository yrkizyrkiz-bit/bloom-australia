import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * DEXA, VO2 and VALD imports store the original files before the database row.
 * When an import fails part-way, no file may be left behind in storage.
 * Everything here is invented: no real member, report or file.
 */

const mocks = vi.hoisted(() => ({
  put: vi.fn(),
  remove: vi.fn(),
  createDexa: vi.fn(),
  createVo2: vi.fn(),
  createVald: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(async () => ({ id: "member1", dateOfBirth: null })) },
    dexaScan: { findUnique: vi.fn(async () => null), create: mocks.createDexa },
    vo2Test: { findUnique: vi.fn(async () => null), create: mocks.createVo2 },
    valdReport: { findUnique: vi.fn(async () => null), create: mocks.createVald },
  },
}));

vi.mock("@/lib/records/r2", () => ({
  isR2Configured: () => true,
  putRecordObject: mocks.put,
  deleteRecordObject: mocks.remove,
  readRecordObject: vi.fn(async () => null),
}));

vi.mock("@/lib/dexa/read-pdf", () => ({
  readDexaPdf: vi.fn(async () => ({ pages: [], images: [{ caption: "Bone", png: new Uint8Array([1, 2, 3]) }] })),
}));
vi.mock("@/lib/dexa/parse-report", () => ({ parseDexaPages: () => null }));
vi.mock("@/lib/dexa/report", async (original) => ({
  ...(await original<typeof import("@/lib/dexa/report")>()),
  checkDexaReport: () => ({ ok: true, report: { scanDate: "2026-01-05", provider: null, device: null } }),
}));

vi.mock("@/lib/vo2/report", async (original) => ({
  ...(await original<typeof import("@/lib/vo2/report")>()),
  checkVo2Report: () => ({ ok: true, report: { testDate: "2026-02-03", startTime: null } }),
}));

const VALD_REPORT = {
  version: 1,
  reportDate: "2026-03-04",
  ageYears: 40,
  tiles: [
    {
      test: "Invented Test",
      metric: "Invented Measure",
      unit: "N",
      left: null,
      right: null,
      total: { value: 100, decimals: 0, percentile: null },
      asymmetry: null,
      chart: null,
    },
  ],
};

vi.mock("@/lib/vald/read-pdf", () => ({ readValdPdf: vi.fn(async () => []) }));
vi.mock("@/lib/vald/parse-report", () => ({
  parseValdPages: () => ({ report: VALD_REPORT, birthDate: null, warnings: [], problems: [] }),
}));

import { createDexaScan } from "@/lib/dexa/service";
import { createValdReport } from "@/lib/vald/service";
import { createVo2Test } from "@/lib/vo2/service";

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const WORKBOOK = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);
const TEXT = new TextEncoder().encode("invented details");

const removedKeys = () => mocks.remove.mock.calls.map(([key]) => key as string).sort();
const uploadedKeys = () => mocks.put.mock.calls.map(([input]) => (input as { key: string }).key).sort();

/** Uploads succeed until the given one, which fails after it may already have reached storage. */
function failUploadNumber(count: number) {
  let calls = 0;
  mocks.put.mockImplementation(async () => {
    calls += 1;
    if (calls === count) throw new Error("storage unavailable");
  });
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.put.mockResolvedValue(undefined);
  mocks.remove.mockResolvedValue(undefined);
});

describe("DEXA import storage cleanup", () => {
  const input = {
    userId: "member1",
    staffUserId: null,
    report: {},
    files: [{ fileName: "scan.pdf", bytes: PDF }],
  };

  it("removes the report when its own upload fails", async () => {
    failUploadNumber(1);
    const result = await createDexaScan(input);
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(removedKeys()).toHaveLength(1);
    expect(mocks.createDexa).not.toHaveBeenCalled();
  });

  it("removes the report and the picture when the picture upload fails", async () => {
    failUploadNumber(2);
    const result = await createDexaScan(input);
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(removedKeys()).toHaveLength(2);
    expect(mocks.createDexa).not.toHaveBeenCalled();
  });

  it("removes every file when the scan cannot be saved", async () => {
    mocks.createDexa.mockRejectedValue(new Error("database unavailable"));
    const result = await createDexaScan(input);
    expect(result).toMatchObject({ ok: false, status: 500 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(removedKeys()).toHaveLength(2);
  });

  it("removes the uploaded report when a file has no usable name", async () => {
    const result = await createDexaScan({
      ...input,
      files: [
        { fileName: "scan.pdf", bytes: PDF },
        { fileName: undefined as unknown as string, bytes: PDF },
      ],
    });
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(mocks.createDexa).not.toHaveBeenCalled();
  });
});

describe("VO2 import storage cleanup", () => {
  const input = {
    userId: "member1",
    staffUserId: null,
    report: {},
    files: [
      { fileName: "details.txt", bytes: TEXT },
      { fileName: "readings.xlsx", bytes: WORKBOOK },
    ],
  };

  it("removes both files when the second upload fails", async () => {
    failUploadNumber(2);
    const result = await createVo2Test(input);
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(removedKeys()).toHaveLength(2);
    expect(mocks.createVo2).not.toHaveBeenCalled();
  });

  it("removes the file when the first upload fails", async () => {
    failUploadNumber(1);
    const result = await createVo2Test(input);
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(removedKeys()).toHaveLength(1);
  });

  it("removes both files when the test cannot be saved", async () => {
    mocks.createVo2.mockRejectedValue(new Error("database unavailable"));
    const result = await createVo2Test(input);
    expect(result).toMatchObject({ ok: false, status: 500 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(removedKeys()).toHaveLength(2);
  });
});

describe("VALD import storage cleanup", () => {
  const input = {
    userId: "member1",
    staffUserId: null,
    report: VALD_REPORT,
    files: [{ fileName: "report.pdf", bytes: PDF }],
  };

  it("removes the report when its upload fails", async () => {
    failUploadNumber(1);
    const result = await createValdReport(input);
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(removedKeys()).toHaveLength(1);
    expect(mocks.createVald).not.toHaveBeenCalled();
  });

  it("removes the report when it cannot be saved", async () => {
    mocks.createVald.mockRejectedValue(new Error("database unavailable"));
    const result = await createValdReport(input);
    expect(result).toMatchObject({ ok: false, status: 500 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(removedKeys()).toHaveLength(1);
  });

  it("uploads nothing when the file has no usable name", async () => {
    const result = await createValdReport({
      ...input,
      files: [{ fileName: undefined as unknown as string, bytes: PDF }],
    });
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(removedKeys()).toEqual(uploadedKeys());
    expect(mocks.createVald).not.toHaveBeenCalled();
  });
});
