import { describe, expect, it } from "vitest";
import type { PlanTask } from "@/lib/portal/care-journey";
import { classifyNextStep, doctorComesFirst, orderNextSteps, type NextStepInput } from "@/lib/portal/next-step";

const task = (id: string, title: string, extra: Partial<PlanTask> = {}): PlanTask => ({
  id,
  title,
  detail: "",
  href: "/dashboard",
  actionLabel: "Open",
  ...extra,
});

const INSIGHTS = task("step-insights", "View biomarker insights");
const CONSULT = task("step-consult", "Book your doctor consultation");
const BLOOD = task("step-blood", "Complete blood draw");
const DEXA_BOOK = task("dexa-book", "Book your DEXA scan");
const VO2_REVIEW = task("vo2-review", "Your VO2 report is in review");
const PAID_CONSULT = task("doctor-consult-book", "Book your Doctor Consult");
const NUTRITION = task("nutrition-consult-arrange", "Nutrition Consult");
const DEXA_RESULTS = task("dexa-results", "DEXA scan results are ready to view");
const VO2_VISIT = task("vo2-appointment", "Your VO2 Max & Physical Assessment");
const RENEW = task("membership-renew", "Renew your Sanative membership");

const STEP_TYPES = {
  "step-insights": "BIOMARKER_INSIGHTS",
  "step-consult": "DOCTOR_CONSULT",
  "step-blood": "BLOOD_DRAW",
};

const input = (over: Partial<NextStepInput>): NextStepInput => ({
  journeyTasks: [],
  journeyStepTypes: STEP_TYPES,
  clinicTasks: [],
  renewTask: null,
  currentStage: null,
  promptReviewCount: 0,
  ...over,
});

const ids = (value: ReturnType<typeof orderNextSteps>) => [value.lead?.id ?? null, ...value.others.map((item) => item.id)];

describe("classifyNextStep", () => {
  it("recognises doctor steps of the care journey by step type", () => {
    expect(classifyNextStep(CONSULT, "journey", "DOCTOR_CONSULT")).toBe("doctor");
    expect(classifyNextStep(CONSULT, "journey", "MEET_DOCTOR")).toBe("doctor");
    expect(classifyNextStep(INSIGHTS, "journey", "BIOMARKER_INSIGHTS")).toBe("journey");
    expect(classifyNextStep(INSIGHTS, "journey", null)).toBe("journey");
  });

  it("recognises clinic tasks by the ids clinic-coming-up.ts gives them", () => {
    expect(classifyNextStep(PAID_CONSULT, "clinic")).toBe("doctor");
    expect(classifyNextStep(DEXA_RESULTS, "clinic")).toBe("results");
    expect(classifyNextStep(VO2_VISIT, "clinic")).toBe("visit");
    expect(classifyNextStep(VO2_REVIEW, "clinic")).toBe("review");
    expect(classifyNextStep(DEXA_BOOK, "clinic")).toBe("book");
    expect(classifyNextStep(NUTRITION, "clinic")).toBe("book");
  });

  it("puts a consultation that can be joined above its usual kind", () => {
    const ready = task("step-consult", "Your doctor consultation", { bookingId: "b1", video: "ready" });
    expect(classifyNextStep(ready, "journey", "DOCTOR_CONSULT")).toBe("join");
    const waiting = task("step-consult", "Your doctor consultation", { bookingId: "b1", video: "waiting" });
    expect(classifyNextStep(waiting, "journey", "DOCTOR_CONSULT")).toBe("doctor");
  });

  it("treats the renewal reminder as its own kind", () => {
    expect(classifyNextStep(RENEW, "renew")).toBe("renew");
  });
});

describe("doctorComesFirst", () => {
  it("is true while Restore is the stage or a result needs prompt review", () => {
    expect(doctorComesFirst("restore", 0)).toBe(true);
    expect(doctorComesFirst("discover", 2)).toBe(true);
    expect(doctorComesFirst("discover", 0)).toBe(false);
    expect(doctorComesFirst(null, 0)).toBe(false);
  });
});

describe("orderNextSteps", () => {
  it("leads with the doctor consult, not the DEXA booking, once results need follow-up", () => {
    const result = orderNextSteps(
      input({
        journeyTasks: [INSIGHTS, CONSULT],
        clinicTasks: [DEXA_BOOK, VO2_REVIEW, PAID_CONSULT, NUTRITION],
        currentStage: "restore",
        promptReviewCount: 2,
      })
    );
    // The paid consult row is folded into the care plan's consult: both open the same booking page.
    expect(ids(result)).toEqual([
      "step-consult",
      "step-insights",
      "dexa-book",
      "nutrition-consult-arrange",
      "vo2-review",
    ]);
    expect(result.lead?.kind).toBe("doctor");
  });

  it("leads with the current journey step while the member is still in Discover", () => {
    const result = orderNextSteps(
      input({ journeyTasks: [BLOOD, CONSULT], clinicTasks: [DEXA_BOOK], currentStage: "discover" })
    );
    expect(ids(result)).toEqual(["step-blood", "step-consult", "dexa-book"]);
  });

  it("puts a consultation that can be joined first, whatever else is waiting", () => {
    const ready = task("step-consult", "Your doctor consultation", { bookingId: "b1", video: "ready" });
    const result = orderNextSteps(
      input({ journeyTasks: [BLOOD, ready], clinicTasks: [DEXA_RESULTS], currentStage: "discover" })
    );
    expect(result.lead?.id).toBe("step-consult");
    expect(result.lead?.kind).toBe("join");
  });

  it("orders renewal, ready results, booked visits, bookings, then reports in review", () => {
    const result = orderNextSteps(
      input({ clinicTasks: [VO2_REVIEW, DEXA_BOOK, VO2_VISIT, DEXA_RESULTS], renewTask: RENEW })
    );
    expect(ids(result)).toEqual(["membership-renew", "dexa-results", "vo2-appointment", "dexa-book", "vo2-review"]);
  });

  it("never leads with a report in review", () => {
    const result = orderNextSteps(input({ clinicTasks: [VO2_REVIEW] }));
    expect(result.lead).toBeNull();
    expect(result.others.map((item) => item.id)).toEqual(["vo2-review"]);
  });

  it("keeps every task exactly once, and folds only the doubled doctor booking", () => {
    const result = orderNextSteps(
      input({
        journeyTasks: [INSIGHTS, CONSULT],
        clinicTasks: [DEXA_BOOK, DEXA_BOOK, PAID_CONSULT],
        renewTask: RENEW,
        currentStage: "restore",
      })
    );
    const all = ids(result);
    expect(all).toEqual(["step-consult", "step-insights", "membership-renew", "dexa-book"]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("returns nothing when there is nothing to do", () => {
    expect(orderNextSteps(input({}))).toEqual({ lead: null, others: [] });
  });
});
