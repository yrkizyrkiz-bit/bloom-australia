import { describe, expect, it } from "vitest";
import { consultGroupFor, groupConsultMarkers, selectedServiceIds } from "@/lib/doctor/consult-results";

describe("consult results groups", () => {
  it("puts heart markers in cardiovascular and calcium in musculoskeletal", () => {
    expect(consultGroupFor("ldl_cholesterol", "heart")).toBe("cardiovascular");
    expect(consultGroupFor("calcium", "kidney")).toBe("musculoskeletal");
    expect(consultGroupFor("vitamin_d", "nutrients")).toBe("other");
    expect(consultGroupFor("alt", "liver")).toBe("organ");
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
    expect(grouped.musculoskeletal).toEqual([]);
    expect(grouped.cancer).toEqual([]);
    expect(grouped.cardiovascular[0]?.position).toBe(100);
  });

  it("keeps the action plan to the four catalogue services", () => {
    expect(selectedServiceIds(["dexa-scan", "not-a-service", "doctor-consult"])).toEqual([
      "doctor-consult",
      "dexa-scan",
    ]);
  });
});
