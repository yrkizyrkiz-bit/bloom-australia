import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlanTask } from "@/lib/portal/care-journey";
import { CLINIC_DOCTOR_BOOK_ID, orderNextSteps, type NextStepInput } from "@/lib/portal/next-step";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const BOOK = "/dashboard/consult/book";

const task = (id: string, overrides: Partial<PlanTask> = {}): PlanTask => ({
  id,
  title: id,
  detail: "",
  href: BOOK,
  actionLabel: "Book",
  ...overrides,
});

const input = (overrides: Partial<NextStepInput>): NextStepInput => ({
  journeyTasks: [],
  journeyStepTypes: {},
  clinicTasks: [],
  renewTask: null,
  currentStage: "restore",
  promptReviewCount: 0,
  ...overrides,
});

const ids = (steps: ReturnType<typeof orderNextSteps>) => [steps.lead?.id, ...steps.others.map((step) => step.id)];

describe("one row for one doctor booking", () => {
  it("folds the paid consult row away while the care plan asks for the same booking", () => {
    const steps = orderNextSteps(
      input({
        journeyTasks: [task("step-consult")],
        journeyStepTypes: { "step-consult": "DOCTOR_CONSULT" },
        clinicTasks: [task(CLINIC_DOCTOR_BOOK_ID), task("dexa-book", { href: "/dashboard/services/dexa-scan/book" })],
      })
    );
    expect(ids(steps)).toEqual(["step-consult", "dexa-book"]);
  });

  it("keeps the paid consult row when the care plan has no doctor step to book", () => {
    const steps = orderNextSteps(
      input({
        journeyTasks: [task("step-plan", { href: "/dashboard/journey" })],
        journeyStepTypes: { "step-plan": "ACTION_PLAN" },
        clinicTasks: [task(CLINIC_DOCTOR_BOOK_ID)],
      })
    );
    expect(ids(steps)).toContain(CLINIC_DOCTOR_BOOK_ID);
  });

  it("keeps the paid consult row once the care plan's consult is booked, so a second consult can still be booked", () => {
    const steps = orderNextSteps(
      input({
        journeyTasks: [task("step-consult", { bookingId: "b1", actionLabel: "View" })],
        journeyStepTypes: { "step-consult": "DOCTOR_CONSULT" },
        clinicTasks: [task(CLINIC_DOCTOR_BOOK_ID)],
      })
    );
    expect(ids(steps)).toEqual(["step-consult", CLINIC_DOCTOR_BOOK_ID]);
  });

  it("keeps both rows when they open different pages", () => {
    const steps = orderNextSteps(
      input({
        journeyTasks: [task("step-consult", { href: "/dashboard/somewhere-else" })],
        journeyStepTypes: { "step-consult": "DOCTOR_CONSULT" },
        clinicTasks: [task(CLINIC_DOCTOR_BOOK_ID)],
      })
    );
    expect(ids(steps)).toEqual(["step-consult", CLINIC_DOCTOR_BOOK_ID]);
  });

  it("never folds any other clinic row", () => {
    const steps = orderNextSteps(
      input({
        journeyTasks: [task("step-consult")],
        journeyStepTypes: { "step-consult": "DOCTOR_CONSULT" },
        clinicTasks: [task("nutrition-consult-arrange"), task("vo2-review")],
      })
    );
    expect(ids(steps)).toEqual(["step-consult", "nutrition-consult-arrange", "vo2-review"]);
  });
});

describe("Home loop layout wiring", () => {
  const home = read("src/components/portal/overview/OverviewLead.tsx");

  it("leaves the result shortcuts, organ scores, action plan and goals off Home when the loop layout is on", () => {
    expect(home).toMatch(/\{loopOn \? null : \(\s*<section aria-label="My Results"/);
    expect(home).toMatch(/\{loopOn \? null : \(\s*<section\s+className=\{cn\(\s*"relative flex flex-1 flex-col overflow-hidden rounded-\[28px\] p-4 sm:p-5"/);
    expect(home).toMatch(/<LoopCareTeamCard style=\{style\} shadow=\{cardShadow\} \/>\s*<\/>\s*\) : \(\s*<div className="grid items-stretch gap-4 md:grid-cols-2 md:gap-5">\s*<HomeGeorgeCard/);
  });

  it("shows the one next step alone, with everything else in its own list below", () => {
    expect(home).toContain("others={[]}");
    expect(home).toContain("<LoopAlsoWaiting others={nextSteps.others}");
  });

  it("names the member's plan and links it to The Clinic", () => {
    expect(home).toContain("Your plan: {PLAN_TIER_LABEL[loop.planTier]}");
  });

  it("keeps today's Home intact for the switch-off branch", () => {
    for (const text of ["Coming up", "My Results", "Scores", 'label="Goals"']) {
      expect(home, text).toContain(text);
    }
    expect(home).not.toContain("Next step");
    expect(home).not.toContain("bg-white text-[#141414]");
  });
});
