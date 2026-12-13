import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getServerSession = vi.fn();
const loadMemberBiomarkerSummary = vi.fn();

vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => getServerSession(...args) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/biomarkers/status/load-summary", () => ({
  loadMemberBiomarkerSummary: (...args: unknown[]) => loadMemberBiomarkerSummary(...args),
}));

import { GET } from "@/app/api/biomarkers/summary/route";
import { buildBiomarkerSummary } from "@/lib/biomarkers/status";

function request(query = "") {
  return new NextRequest(`http://localhost:3000/api/biomarkers/summary${query}`);
}

const summary = buildBiomarkerSummary(
  [
    { id: "r1", biomarkerId: "ferritin", value: 8, testedAt: "2026-09-03T00:00:00.000Z" },
    { id: "r2", biomarkerId: "tsh", value: 2, testedAt: "2026-09-03T00:00:00.000Z" },
  ],
  "FEMALE"
);

describe("GET /api/biomarkers/summary", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    loadMemberBiomarkerSummary.mockReset();
    loadMemberBiomarkerSummary.mockResolvedValue({ summary, results: [] });
  });

  it("refuses a request with no session", async () => {
    getServerSession.mockResolvedValue(null);
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(loadMemberBiomarkerSummary).not.toHaveBeenCalled();
  });

  it("refuses a session with no user id", async () => {
    getServerSession.mockResolvedValue({ user: { role: "MEMBER" } });
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(loadMemberBiomarkerSummary).not.toHaveBeenCalled();
  });

  it("returns the member's own summary and never caches it", async () => {
    getServerSession.mockResolvedValue({ user: { id: "member-1", role: "MEMBER" } });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(loadMemberBiomarkerSummary).toHaveBeenCalledWith("member-1");

    const body = await response.json();
    expect(body.summary.counts.tested).toBe(2);
    expect(body.summary.counts.optimal).toBe(1);
    expect(body.summary.counts.outOfRange).toBe(1);
    expect(body.summary.counts.promptReview).toBe(1);
    expect(body.summary.attention).toEqual(["ferritin"]);
  });

  it("stops a member reading another member's numbers", async () => {
    getServerSession.mockResolvedValue({ user: { id: "member-1", role: "MEMBER" } });
    const response = await GET(request("?userId=member-2"));
    expect(response.status).toBe(403);
    expect(loadMemberBiomarkerSummary).not.toHaveBeenCalled();
  });

  it("lets a member pass their own id", async () => {
    getServerSession.mockResolvedValue({ user: { id: "member-1", role: "MEMBER" } });
    const response = await GET(request("?userId=member-1"));
    expect(response.status).toBe(200);
    expect(loadMemberBiomarkerSummary).toHaveBeenCalledWith("member-1");
  });

  it.each(["ADMIN", "CARE_PARTNER", "DOCTOR"])("lets %s read a member's summary", async (role) => {
    getServerSession.mockResolvedValue({ user: { id: "staff-1", role } });
    const response = await GET(request("?userId=member-2"));
    expect(response.status).toBe(200);
    expect(loadMemberBiomarkerSummary).toHaveBeenCalledWith("member-2");
  });

  it("does not treat an unknown or lower-case role as staff", async () => {
    for (const role of ["admin", "COACH", "", undefined]) {
      getServerSession.mockResolvedValue({ user: { id: "someone", role } });
      const response = await GET(request("?userId=member-2"));
      expect(response.status).toBe(403);
    }
    expect(loadMemberBiomarkerSummary).not.toHaveBeenCalled();
  });

  it("returns 404 for a user that does not exist", async () => {
    getServerSession.mockResolvedValue({ user: { id: "staff-1", role: "ADMIN" } });
    loadMemberBiomarkerSummary.mockResolvedValue(null);
    const response = await GET(request("?userId=missing"));
    expect(response.status).toBe(404);
  });

  it("answers 500 without leaking the error when loading fails", async () => {
    getServerSession.mockResolvedValue({ user: { id: "member-1", role: "MEMBER" } });
    loadMemberBiomarkerSummary.mockRejectedValue(new Error("connection pool timeout: secret detail"));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("secret detail");
    errorLog.mockRestore();
  });
});
