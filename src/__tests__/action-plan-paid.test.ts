import { describe, expect, it } from "vitest";
import { unpaidActionPlanServiceIds } from "../lib/portal/action-plan-paid";

describe("paid action-plan services", () => {
  it("charges only the services that are not already paid", () => {
    expect(unpaidActionPlanServiceIds(["doctor-consult", "nutrition-consult"], ["doctor-consult"])).toEqual([
      "nutrition-consult",
    ]);
    expect(unpaidActionPlanServiceIds(["doctor-consult", "nutrition-consult"], ["doctor-consult", "nutrition-consult"])).toEqual(
      []
    );
  });
});
