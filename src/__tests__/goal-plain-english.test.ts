import { describe, expect, it } from "vitest";
import { defaultGoalPlainEnglish, goalPlainEnglishText } from "@/lib/goals/plain-english";

describe("goal plain English", () => {
  it("writes improve and reduce sentences for Home", () => {
    expect(
      defaultGoalPlainEnglish({
        biomarkerId: "ferritin",
        name: "Ferritin",
        currentValue: 8,
        targetValue: 100,
        unit: "µg/L",
      })
    ).toBe("Improve iron level");
    expect(
      defaultGoalPlainEnglish({
        biomarkerId: "ldl_cholesterol",
        name: "LDL",
        currentValue: 4.2,
        targetValue: 2.5,
        unit: "mmol/L",
      })
    ).toBe("Reduce cholesterol by 1.7 mmol/L");
    expect(
      goalPlainEnglishText("Improve iron level", {
        biomarkerId: "ferritin",
        name: "Ferritin",
        currentValue: 8,
        targetValue: 100,
        unit: "µg/L",
      })
    ).toBe("Improve iron level");
  });
});
