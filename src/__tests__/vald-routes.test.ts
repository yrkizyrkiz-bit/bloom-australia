import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

/**
 * The VALD endpoints, end to end, with the session, the database and file storage replaced by
 * stand-ins held in memory. The person, the clinic and every number are invented.
 */

interface Row {
  id: string;
  userId: string;
  reportDate: Date;
  report: unknown;
  files: unknown;
  importedByUserId: string | null;
  state: string;
  publishedAt: Date | null;
  reviewerId: string | null;
  createdAt: Date;
}

const state = vi.hoisted(() => ({
  session: null as { user: { id?: string; role?: string } } | null,
  members: new Map<string, { id: string; dateOfBirth: Date | null }>(),
  rows: [] as Row[],
  objects: new Map<string, Uint8Array>(),
}));

vi.mock("next-auth", () => ({ getServerSession: async () => state.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => state.members.get(where.id) ?? null,
    },
    valdReport: {
      findUnique: async ({ where }: { where: { userId_reportDate: { userId: string; reportDate: Date } } }) => {
        const { userId, reportDate } = where.userId_reportDate;
        return (
          state.rows.find((row) => row.userId === userId && row.reportDate.getTime() === reportDate.getTime()) ?? null
        );
      },
      findFirst: async ({ where }: { where: { id: string; userId: string; state?: string } }) =>
        state.rows.find(
          (row) =>
            row.id === where.id &&
            row.userId === where.userId &&
            (where.state ? row.state === where.state : true)
        ) ?? null,
      findMany: async ({ where }: { where: { userId: string; state?: string } }) =>
        state.rows
          .filter((row) => row.userId === where.userId && (where.state ? row.state === where.state : true))
          .sort((a, b) => b.reportDate.getTime() - a.reportDate.getTime()),
      create: async ({ data }: { data: Omit<Row, "createdAt"> }) => {
        const row: Row = {
          ...data,
          state: data.state ?? "extracted",
          publishedAt: data.publishedAt ?? null,
          reviewerId: data.reviewerId ?? null,
          createdAt: new Date("2026-03-20T01:00:00.000Z"),
        };
        state.rows.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        const row = state.rows.find((entry) => entry.id === where.id);
        if (!row) throw new Error("missing");
        Object.assign(row, data);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        state.rows = state.rows.filter((row) => row.id !== where.id);
      },
    },
  },
}));

vi.mock("@/lib/notifications/member-notify", () => ({
  notifyMember: async () => undefined,
}));

vi.mock("@/lib/records/r2", () => ({
  isR2Configured: () => true,
  putRecordObject: async ({ key, body }: { key: string; body: Uint8Array }) => {
    state.objects.set(key, body);
  },
  readRecordObject: async (key: string) => state.objects.get(key) ?? null,
  deleteRecordObject: async (key: string) => {
    state.objects.delete(key);
  },
}));

import { GET as listForStaff, POST as save } from "@/app/api/admin/vald/[userId]/route";
import { POST as parse } from "@/app/api/admin/vald/[userId]/parse/route";
import { DELETE as remove, PATCH as publish } from "@/app/api/admin/vald/[userId]/[reportId]/route";
import { GET as staffFile } from "@/app/api/admin/vald/[userId]/[reportId]/files/[index]/route";
import { GET as listForMember } from "@/app/api/portal/vald/route";
import { GET as memberFile } from "@/app/api/portal/vald/[reportId]/files/[index]/route";

const PERSON = "Jordan Example";
const CLINIC = "Invented Performance Clinic";
const STAFF = { user: { id: "staff-1", role: "ADMIN" } };
const MATCH = "member-match";
const OTHER = "member-other";

let reportPdf: Uint8Array;
let otherPdf: Uint8Array;

/** A one-tile report in the layout the parser reads, drawn with invented values. */
async function buildReport(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const text = (value: string, x: number, y: number, size: number) =>
    sheet.drawText(value, { x, y, size, font, color: rgb(0.2, 0.2, 0.2) });
  const grey = rgb(0.9, 0.9, 0.9);

  text(CLINIC, 84, 809, 9);
  text(PERSON, 14, 732, 13.5);
  text("Age: 41 (02 Feb 1985)", 14, 717, 9);
  text("Report Date", 400, 784, 9);
  text("14 Mar 2026", 520, 784, 9);

  sheet.drawRectangle({ x: 15, y: 530, width: 278, height: 168, color: rgb(1, 1, 1), borderColor: grey, borderWidth: 2 });
  text("Countermovement Jump", 71, 673, 12);
  text("Jump Height (Flight Time)", 71, 659, 9);
  text("31.6", 25, 593, 15);
  text("cm", 68, 593, 10);
  text("42nd pct.", 238, 621, 9);
  const lineY = (value: number) => 543.4 + value * 1.05;
  for (const tick of [0, 20, 40, 60]) {
    text(String(tick), 100, lineY(tick) - 2.7, 7.5);
    sheet.drawRectangle({ x: 124, y: lineY(tick) - 0.35, width: 152, height: 0.7, color: grey });
  }
  sheet.drawRectangle({ x: 124, y: lineY(28), width: 152, height: lineY(40) - lineY(28), color: rgb(0.95, 0.94, 0.94) });
  sheet.drawCircle({ x: 200, y: lineY(31.6), size: 2.3, borderColor: rgb(0.25, 0.25, 0.25), borderWidth: 1 });
  return pdf.save();
}

async function buildOther(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage([595, 842]);
  sheet.drawText("Invoice 0001", { x: 50, y: 700, size: 12, font: await pdf.embedFont(StandardFonts.Helvetica) });
  return pdf.save();
}

function upload(
  path: string,
  fields: { file?: Uint8Array | null; fileName?: string; report?: unknown; checked?: boolean }
): NextRequest {
  const form = new FormData();
  if (fields.file) {
    form.append("files", new File([fields.file], fields.fileName ?? "report.pdf", { type: "application/pdf" }));
  }
  if (fields.report !== undefined) form.append("report", JSON.stringify(fields.report));
  if (fields.checked) form.append("checked", "true");
  return new NextRequest(`http://localhost${path}`, { method: "POST", body: form });
}

const plain = (path: string, method = "GET") => new Request(`http://localhost${path}`, { method });
const forMember = (userId: string) => ({ params: Promise.resolve({ userId }) });

async function parsed(userId: string, file: Uint8Array | null = reportPdf) {
  const response = await parse(upload(`/api/admin/vald/${userId}/parse`, { file }), forMember(userId));
  return { status: response.status, body: await response.json() };
}

async function saved(userId: string, fields: { file?: Uint8Array | null; report?: unknown; checked?: boolean }) {
  const response = await save(upload(`/api/admin/vald/${userId}`, fields), forMember(userId));
  return { status: response.status, body: await response.json() };
}

/** Read and save the invented report on a member's file, as staff. */
async function importFor(userId: string) {
  const draft = await parsed(userId);
  return saved(userId, { file: reportPdf, report: draft.body.report, checked: true });
}

async function publishFor(userId: string, reportId: string) {
  const response = await publish(
    new NextRequest(`http://localhost/api/admin/vald/${userId}/${reportId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "publish" }),
    }),
    { params: Promise.resolve({ userId, reportId }) }
  );
  return { status: response.status, body: await response.json() };
}

beforeAll(async () => {
  reportPdf = await buildReport();
  otherPdf = await buildOther();
});

beforeEach(() => {
  state.session = STAFF;
  state.rows = [];
  state.objects.clear();
  state.members.clear();
  state.members.set(MATCH, { id: MATCH, dateOfBirth: new Date("1985-02-02T00:00:00.000Z") });
  state.members.set(OTHER, { id: OTHER, dateOfBirth: new Date("1990-07-07T00:00:00.000Z") });
});

describe("who may use the staff VALD endpoints", () => {
  const everyCall = () => [
    listForStaff(plain(`/api/admin/vald/${MATCH}`), forMember(MATCH)),
    parse(upload(`/api/admin/vald/${MATCH}/parse`, { file: reportPdf }), forMember(MATCH)),
    save(upload(`/api/admin/vald/${MATCH}`, { file: reportPdf, report: {}, checked: true }), forMember(MATCH)),
    remove(plain(`/api/admin/vald/${MATCH}/any`, "DELETE"), {
      params: Promise.resolve({ userId: MATCH, reportId: "any" }),
    }),
    staffFile(plain(`/api/admin/vald/${MATCH}/any/files/0`), {
      params: Promise.resolve({ userId: MATCH, reportId: "any", index: "0" }),
    }),
  ];

  it("turns away a visitor who is not signed in", async () => {
    state.session = null;
    const statuses = (await Promise.all(everyCall())).map((response) => response.status);
    expect(statuses).toEqual([401, 401, 401, 401, 401]);
    expect(state.rows).toHaveLength(0);
    expect(state.objects.size).toBe(0);
  });

  it("turns away a signed-in member", async () => {
    state.session = { user: { id: MATCH, role: "MEMBER" } };
    const statuses = (await Promise.all(everyCall())).map((response) => response.status);
    expect(statuses).toEqual([403, 403, 403, 403, 403]);
    expect(state.rows).toHaveLength(0);
    expect(state.objects.size).toBe(0);
  });

  it.each(["ADMIN", "SUPER_ADMIN", "DOCTOR", "CARE_PARTNER"])("lets %s staff list a member's reports", async (role) => {
    state.session = { user: { id: "staff-1", role } };
    const response = await listForStaff(plain(`/api/admin/vald/${MATCH}`), forMember(MATCH));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reports: [] });
  });
});

describe("reading a report for staff to check", () => {
  it("returns the draft and saves nothing", async () => {
    const { status, body } = await parsed(MATCH);
    expect(status).toBe(200);
    expect(body.problems).toEqual([]);
    expect(body.report.reportDate).toBe("2026-03-14");
    expect(body.report.ageYears).toBe(41);
    expect(body.report.tiles).toHaveLength(1);
    expect(body.report.tiles[0].total).toEqual({ value: 31.6, decimals: 1, percentile: 42 });
    expect(state.rows).toHaveLength(0);
    expect(state.objects.size).toBe(0);
  });

  it("says whether the birth date is the member's, and sends no name or birth date back", async () => {
    const match = await parsed(MATCH);
    const other = await parsed(OTHER);
    expect(match.body.birthDate).toBe("match");
    expect(other.body.birthDate).toBe("mismatch");
    const sent = JSON.stringify(match.body);
    expect(sent).not.toContain("Jordan");
    expect(sent).not.toContain("1985");
    expect(sent).not.toContain("Invented Performance");
  });

  it("cannot compare when the member has no birth date on file", async () => {
    state.members.set(MATCH, { id: MATCH, dateOfBirth: null });
    expect((await parsed(MATCH)).body.birthDate).toBe("unknown");
  });

  it("refuses a file that is not a report", async () => {
    expect((await parsed(MATCH, otherPdf)).status).toBe(422);
    expect((await parsed(MATCH, new TextEncoder().encode("not a pdf"))).status).toBe(400);
    expect((await parsed(MATCH, null)).status).toBe(400);
  });

  it("does not read a report for a member who does not exist", async () => {
    expect((await parsed("nobody")).status).toBe(404);
  });
});

describe("saving a checked report", () => {
  it("needs the confirmation", async () => {
    const draft = await parsed(MATCH);
    const { status, body } = await saved(MATCH, { file: reportPdf, report: draft.body.report });
    expect(status).toBe(400);
    expect(body.error).toMatch(/checked/i);
    expect(state.rows).toHaveLength(0);
    expect(state.objects.size).toBe(0);
  });

  it("puts the report and its PDF on the member's file", async () => {
    const { status, body } = await importFor(MATCH);
    expect(status).toBe(200);
    expect(body.report.reportDate).toBe("2026-03-14");
    expect(body.report.documents).toEqual([{ index: 0, fileName: "report.pdf" }]);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0].userId).toBe(MATCH);
    expect(state.rows[0].importedByUserId).toBe("staff-1");
    expect(state.rows[0].state).toBe("extracted");
    expect(state.rows[0].reportDate.toISOString()).toBe("2026-03-14T12:00:00.000Z");
    expect(JSON.stringify(state.rows[0].report)).not.toContain("Jordan");
    expect([...state.objects.keys()]).toEqual([`members/${MATCH}/vald/${state.rows[0].id}/report.pdf`]);
  });

  it("keeps the test name staff wrote out", async () => {
    const draft = await parsed(MATCH);
    const report = { ...draft.body.report, tiles: [{ ...draft.body.report.tiles[0], test: "Countermovement Jump, hands on hips" }] };
    const { status, body } = await saved(MATCH, { file: reportPdf, report, checked: true });
    expect(status).toBe(200);
    expect(body.report.report.tiles[0].test).toBe("Countermovement Jump, hands on hips");
  });

  it("refuses a second report for the same date and stores no second file", async () => {
    await importFor(MATCH);
    const again = await importFor(MATCH);
    expect(again.status).toBe(409);
    expect(state.rows).toHaveLength(1);
    expect(state.objects.size).toBe(1);
  });

  it("refuses a file that is not a report, whatever the draft says", async () => {
    const draft = await parsed(MATCH);
    const { status } = await saved(MATCH, { file: otherPdf, report: draft.body.report, checked: true });
    expect(status).toBe(422);
    expect(state.rows).toHaveLength(0);
    expect(state.objects.size).toBe(0);
  });

  it("refuses a draft that is not a report, or has no file", async () => {
    expect((await saved(MATCH, { file: reportPdf, report: { tiles: [] }, checked: true })).status).toBe(400);
    const draft = await parsed(MATCH);
    expect((await saved(MATCH, { report: draft.body.report, checked: true })).status).toBe(400);
    expect((await saved("nobody", { file: reportPdf, report: draft.body.report, checked: true })).status).toBe(404);
    expect(state.rows).toHaveLength(0);
    expect(state.objects.size).toBe(0);
  });
});

describe("the reports on a member's file", () => {
  it("lists them for staff and sends the PDF as a download", async () => {
    const { body } = await importFor(MATCH);
    const list = await listForStaff(plain(`/api/admin/vald/${MATCH}`), forMember(MATCH));
    expect((await list.json()).reports).toHaveLength(1);
    expect(list.headers.get("Cache-Control")).toContain("no-store");

    const file = await staffFile(plain("/file"), {
      params: Promise.resolve({ userId: MATCH, reportId: body.report.id, index: "0" }),
    });
    expect(file.status).toBe(200);
    expect(file.headers.get("Content-Type")).toBe("application/pdf");
    expect(file.headers.get("Content-Disposition")).toMatch(/^attachment/);
    expect(file.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(reportPdf);
  });

  it("does not find a report through another member's address", async () => {
    const { body } = await importFor(MATCH);
    const file = await staffFile(plain("/file"), {
      params: Promise.resolve({ userId: OTHER, reportId: body.report.id, index: "0" }),
    });
    expect(file.status).toBe(404);
    const gone = await remove(plain("/remove", "DELETE"), {
      params: Promise.resolve({ userId: OTHER, reportId: body.report.id }),
    });
    expect(gone.status).toBe(404);
    expect(state.rows).toHaveLength(1);
  });

  it("removes the report and its PDF", async () => {
    const { body } = await importFor(MATCH);
    const context = { params: Promise.resolve({ userId: MATCH, reportId: body.report.id }) };
    expect((await remove(plain("/remove", "DELETE"), context)).status).toBe(200);
    expect(state.rows).toHaveLength(0);
    expect(state.objects.size).toBe(0);
    expect((await remove(plain("/remove", "DELETE"), context)).status).toBe(404);
  });
});

describe("what the member gets", () => {
  const memberFileFor = (reportId: string) =>
    memberFile(plain("/file"), { params: Promise.resolve({ reportId, index: "0" }) });

  it("does not see a saved report until staff publish it", async () => {
    const { body } = await importFor(MATCH);
    state.session = { user: { id: MATCH, role: "MEMBER" } };
    expect((await (await listForMember()).json()).reports).toEqual([]);
    expect((await memberFileFor(body.report.id)).status).toBe(404);
  });

  it("sees their report and may download the PDF when the birth date on it was theirs", async () => {
    const { body } = await importFor(MATCH);
    state.session = STAFF;
    expect((await publishFor(MATCH, body.report.id)).status).toBe(200);
    state.session = { user: { id: MATCH, role: "MEMBER" } };
    const list = await (await listForMember()).json();
    expect(list.reports).toHaveLength(1);
    expect(list.reports[0].report.tiles[0].test).toBe("Countermovement Jump");
    expect(list.reports[0].documents).toEqual([{ index: 0, fileName: "report.pdf" }]);
    const file = await memberFileFor(body.report.id);
    expect(file.status).toBe(200);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(reportPdf);
  });

  it("sees the results but is not offered a PDF with someone else's birth date", async () => {
    const { body } = await importFor(OTHER);
    state.session = STAFF;
    expect((await publishFor(OTHER, body.report.id)).status).toBe(200);
    state.session = { user: { id: OTHER, role: "MEMBER" } };
    const list = await (await listForMember()).json();
    expect(list.reports).toHaveLength(1);
    expect(list.reports[0].documents).toEqual([]);
    expect((await memberFileFor(body.report.id)).status).toBe(404);
  });

  it("cannot reach another member's report", async () => {
    const { body } = await importFor(MATCH);
    state.session = { user: { id: OTHER, role: "MEMBER" } };
    expect((await (await listForMember()).json()).reports).toEqual([]);
    expect((await memberFileFor(body.report.id)).status).toBe(404);
  });

  it("is for member accounts only", async () => {
    await importFor(MATCH);
    state.session = null;
    expect((await listForMember()).status).toBe(401);
    expect((await memberFileFor("any")).status).toBe(401);
    state.session = STAFF;
    expect((await listForMember()).status).toBe(403);
  });
});
