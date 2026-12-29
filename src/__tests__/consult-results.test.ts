import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { consultGroupFor, groupConsultMarkers, selectedServiceIds } from "@/lib/doctor/consult-results";

describe("consult results groups", () => {
  it("puts heart markers in cardiovascular and leftover panel markers in Sanative", () => {
    expect(consultGroupFor("ldl_cholesterol", "heart")).toBe("cardiovascular");
    expect(consultGroupFor("calcium", "kidney")).toBe("frailty");
    expect(consultGroupFor("vitamin_d", "nutrients")).toBe("frailty");
    expect(consultGroupFor("alt", "liver")).toBe("liver");
    expect(consultGroupFor("tsh", "thyroid")).toBe("sanative");
  });

  it("shows only markers that have a result, out of range first", () => {
    const grouped = groupConsultMarkers([
      {
        id: "ldl_cholesterol",
        name: "LDL Cholesterol",
        unit: "mmol/L",
        panel: "heart",
        value: 3.2,
        status: "optimal",
        testedAt: "3 Sep 2026",
        normalLow: 0,
        normalHigh: 4,
      },
      {
        id: "hdl_cholesterol",
        name: "HDL Cholesterol",
        unit: "mmol/L",
        panel: "heart",
        value: null,
        status: null,
        testedAt: null,
        normalLow: 1,
        normalHigh: 2,
      },
      {
        id: "triglycerides",
        name: "Triglycerides",
        unit: "mmol/L",
        panel: "heart",
        value: 4,
        status: "out of range",
        testedAt: "3 Sep 2026",
        normalLow: 0,
        normalHigh: 2,
      },
    ]);
    expect(grouped.cardiovascular.map((marker) => marker.id)).toEqual(["triglycerides", "ldl_cholesterol"]);
    expect(grouped.strength).toEqual([]);
    expect(grouped.cancer).toEqual([]);
    expect(grouped.sanative).toEqual([]);
    expect(grouped.cardiovascular[0]?.position).toBe(100);
  });

  it("keeps the action plan to the four catalogue services", () => {
    expect(selectedServiceIds(["dexa-scan", "not-a-service", "doctor-consult"])).toEqual([
      "doctor-consult",
      "dexa-scan",
    ]);
  });

  it("keeps present-results ticks on the draft until publish", () => {
    const service = readFileSync(join(process.cwd(), "src/lib/doctor/consult-results-service.ts"), "utf8");
    const board = readFileSync(join(process.cwd(), "src/components/admin/ConsultResultsBoard.tsx"), "utf8");
    expect(service).toContain('writeActionPlanIds(memberId, ids, "DRAFT")');
    expect(service).toContain('writeActionPlanIds(memberId, ids, "LIVE")');
    expect(service).toContain("notifyActionPlanPublished");
    expect(service).toContain("authorName: doctorName");
    expect(service).toContain("member pending purchase");
    expect(service).toContain("createdBy: consultKey");
    expect(board).toContain("Saved to the draft. Publish when the member should see it.");
    expect(board).toContain("Published to the member's action plan");
    expect(board).toContain("Member pending purchase");
    expect(board).toContain("Purchased by member");
    expect(service).toContain("getHealthCheckRecordStatus");
    expect(readFileSync(join(process.cwd(), "src/lib/doctor/consult-results.ts"), "utf8")).toContain("PILLARS");
    expect(readFileSync(join(process.cwd(), "src/lib/whole-health/pillars.ts"), "utf8")).toContain("sanativeBloodMarkerIds");
  });
});
