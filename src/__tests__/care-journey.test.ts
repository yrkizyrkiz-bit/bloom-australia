import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_HEALTH_CHECK_STEPS,
  advanceCompletedOnboarding,
  attachVisits,
  inferHealthCheckSteps,
  isHealthCheckEnrolment,
  parseCareJourneyDraft,
  planTasks,
  plansMatch,
  stepAction,
  toStepView,
} from "../lib/portal/care-journey";
import { quoteServices } from "../lib/portal/service-catalogue";

const ROOT = process.cwd();

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

const EMPTY = {
  onboardingComplete: false,
  completedConsultations: 0,
  openConsultations: 0,
  completedBloodDraws: 0,
  openBloodDraws: 0,
  hasBiomarkerResults: false,
};

describe("health-check journey", () => {
  it("starts with the six health-check steps", () => {
    expect(DEFAULT_HEALTH_CHECK_STEPS.map((step) => step.title)).toEqual([
      "Onboarding",
      "Meet your doctor",
      "Complete blood draw",
      "Biomarker insights",
      "Doctor consultation",
      "Action plan",
    ]);
    expect(inferHealthCheckSteps(EMPTY).map((step) => step.state)).toEqual([
      "CURRENT",
      "UPCOMING",
      "UPCOMING",
      "UPCOMING",
      "UPCOMING",
      "UPCOMING",
    ]);
  });

  it("backfills progress from onboarding, bookings and results", () => {
    const booked = inferHealthCheckSteps({ ...EMPTY, onboardingComplete: true, openConsultations: 1 });
    expect(booked[0]?.state).toBe("DONE");
    expect(booked[1]).toMatchObject({ state: "CURRENT", note: "Booked" });

    const afterResults = inferHealthCheckSteps({
      ...EMPTY,
      onboardingComplete: true,
      completedConsultations: 1,
      completedBloodDraws: 1,
      hasBiomarkerResults: true,
    });
    expect(afterResults.map((step) => step.state)).toEqual([
      "DONE",
      "DONE",
      "DONE",
      "DONE",
      "CURRENT",
      "UPCOMING",
    ]);

    const planReady = inferHealthCheckSteps({
      ...EMPTY,
      onboardingComplete: true,
      completedConsultations: 2,
      completedBloodDraws: 1,
      hasBiomarkerResults: true,
    });
    expect(planReady.at(-1)?.state).toBe("CURRENT");
  });

  it("keeps biomarker insights closed until results are on file", () => {
    expect(stepAction({ stepType: "BIOMARKER_INSIGHTS", state: "CURRENT" }, false)).toEqual({
      href: null,
      label: "Waiting for results",
    });
    expect(stepAction({ stepType: "BIOMARKER_INSIGHTS", state: "DONE" }, true).href).toBe(
      "/dashboard/health/biomarkers"
    );
    expect(stepAction({ stepType: "MEET_DOCTOR", state: "CURRENT" }, false)).toEqual({
      href: "/dashboard/consult/book",
      label: "Book",
    });
    expect(stepAction({ stepType: "DOCTOR_CONSULT", state: "CURRENT" }, true)).toEqual({
      href: "/dashboard/consult/book",
      label: "Book",
    });
    expect(stepAction({ stepType: "DOCTOR_CONSULT", state: "DONE" }, true)).toEqual({
      href: "/dashboard/care-team",
      label: "Message care team",
    });
    expect(stepAction({ stepType: "ONBOARDING", state: "CURRENT" }, false).href).toBe(
      "/dashboard/settings?tab=health"
    );
    expect(stepAction({ stepType: "ACTION_PLAN", state: "CURRENT" }, false).href).toBe("/dashboard/journey");
  });

  it("publishes catalogue services only on the action plan", () => {
    const draft = parseCareJourneyDraft([
      { stepType: "ONBOARDING", title: "Onboarding", state: "DONE", serviceIds: ["dexa-scan"] },
      {
        stepType: "ACTION_PLAN",
        title: "Action plan",
        state: "CURRENT",
        serviceIds: ["dexa-scan", "doctor-consult", "vo2-max", "nutrition-consult", "dexa-scan"],
      },
    ]);
    expect(draft[0]?.serviceIds).toEqual([]);
    expect(draft[1]?.serviceIds).toEqual(["dexa-scan", "doctor-consult", "vo2-max", "nutrition-consult"]);
    expect(quoteServices(draft[1]?.serviceIds ?? [])?.amountAud).toBe(279 + 199 + 449 + 249);
    expect(() =>
      parseCareJourneyDraft([{ stepType: "ACTION_PLAN", title: "Action plan", state: "CURRENT", serviceIds: ["unknown"] }])
    ).toThrow(/catalogue/);
  });

  it("keeps a single current step and hides the draft until it matches the live plan", () => {
    const steps = parseCareJourneyDraft([
      { stepType: "ONBOARDING", title: "Onboarding", state: "CURRENT" },
      { stepType: "CUSTOM", title: "Extra", state: "CURRENT" },
    ]);
    expect(steps.map((step) => step.state)).toEqual(["CURRENT", "UPCOMING"]);
    expect(plansMatch(steps, steps)).toBe(true);
    expect(plansMatch(steps, [{ ...steps[0], title: "Changed" }, steps[1]])).toBe(false);
  });

  it("treats membership, the health-check funnel, or results already on file as enrolled", () => {
    expect(isHealthCheckEnrolment({ hasMembership: false, hasFunnelQuiz: false, hasBiomarkerResults: false })).toBe(
      false
    );
    expect(isHealthCheckEnrolment({ hasMembership: true, hasFunnelQuiz: false, hasBiomarkerResults: false })).toBe(
      true
    );
    expect(isHealthCheckEnrolment({ hasMembership: false, hasFunnelQuiz: true, hasBiomarkerResults: false })).toBe(
      true
    );
    expect(isHealthCheckEnrolment({ hasMembership: false, hasFunnelQuiz: false, hasBiomarkerResults: true })).toBe(
      true
    );
  });

  it("closes onboarding once the health background is complete", () => {
    const open = inferHealthCheckSteps(EMPTY);
    expect(advanceCompletedOnboarding(open, false)[0]?.state).toBe("CURRENT");
    const closed = advanceCompletedOnboarding(open, true);
    expect(closed.map((step) => step.state).slice(0, 2)).toEqual(["DONE", "CURRENT"]);
    const skipped = open.map((step, index) => (index === 0 ? { ...step, state: "SKIPPED" as const } : step));
    expect(advanceCompletedOnboarding(skipped, true)[0]?.state).toBe("SKIPPED");
  });

  it("shows the booked doctor visit on the meet your doctor step", () => {
    const steps = inferHealthCheckSteps({ ...EMPTY, onboardingComplete: true }).map((step, index) =>
      toStepView({ ...step, id: String(index), position: index }, false)
    );
    const withVisit = attachVisits(
      steps,
      [
        {
          bookingId: "booked-visit",
          scheduledAt: new Date("2026-12-16T22:30:00.000Z"),
          duration: 30,
          appointmentType: "PHONE_CONSULT",
        },
      ],
      new Date("2026-12-15T00:00:00.000Z")
    );
    const meet = withVisit.find((step) => step.stepType === "MEET_DOCTOR");
    expect(meet?.visit).toEqual({
      bookingId: "booked-visit",
      scheduledAt: "2026-12-16T22:30:00.000Z",
      when: "Thu 17 Dec 2026, 9:30 am",
      detail: "Video consult · 30 min",
      video: null,
    });
    expect(meet?.action).toEqual({ href: null, label: "Reschedule" });
    const waiting = attachVisits(
      steps,
      [
        {
          bookingId: "booked-visit",
          scheduledAt: new Date("2026-12-16T22:30:00.000Z"),
          duration: 30,
          appointmentType: "PHONE_CONSULT",
          meetUrl: "https://meet.google.com/example",
          doctorStartedAt: null,
        },
      ],
      new Date("2026-12-16T22:35:00.000Z")
    );
    expect(waiting.find((step) => step.stepType === "MEET_DOCTOR")?.visit?.video).toBe("ready");
    const ready = attachVisits(
      steps,
      [
        {
          bookingId: "booked-visit",
          scheduledAt: new Date("2026-12-16T22:30:00.000Z"),
          duration: 30,
          appointmentType: "PHONE_CONSULT",
          meetUrl: "https://meet.google.com/example",
          doctorStartedAt: new Date("2026-12-16T22:40:00.000Z"),
        },
      ],
      new Date("2026-12-16T22:45:00.000Z")
    );
    expect(ready.find((step) => step.stepType === "MEET_DOCTOR")?.visit?.video).toBe("ready");
    expect(ready.find((step) => step.stepType === "MEET_DOCTOR")?.visit?.detail).toContain("Video consult");
    expect(withVisit.filter((step) => step.visit).length).toBe(1);
    const past = attachVisits(
      steps,
      [
        {
          bookingId: "old-visit",
          scheduledAt: new Date("2026-09-11T08:30:00.000Z"),
          duration: 30,
          appointmentType: "PHONE_CONSULT",
        },
      ],
      new Date("2026-12-15T00:00:00.000Z")
    );
    expect(past.every((step) => step.visit === null)).toBe(true);
  });

  it("puts a later doctor booking on the doctor consultation step only", () => {
    const steps = inferHealthCheckSteps({
      ...EMPTY,
      onboardingComplete: true,
      completedConsultations: 1,
      completedBloodDraws: 1,
      hasBiomarkerResults: true,
    }).map((step, index) => toStepView({ ...step, id: String(index), position: index }, true));
    const withRepeat = [
      ...steps,
      toStepView(
        {
          id: "repeat",
          position: steps.length,
          stepType: "DOCTOR_CONSULT",
          title: "Repeat Blood test",
          note: "Discuss Iron Levels",
          state: "UPCOMING",
          serviceIds: [],
        },
        true
      ),
    ];
    const attached = attachVisits(
      withRepeat,
      [
        {
          bookingId: "later-consult",
          scheduledAt: new Date("2026-12-28T04:30:00.000Z"),
          duration: 30,
          appointmentType: "VIDEO_CONSULT",
          meetUrl: "https://meet.google.com/example",
        },
      ],
      new Date("2026-12-26T00:00:00.000Z")
    );
    const consult = attached.find((step) => step.title === "Doctor consultation");
    const repeat = attached.find((step) => step.title === "Repeat Blood test");
    expect(consult?.visit?.when).toBe("Mon 28 Dec 2026, 3:30 pm");
    expect(consult?.action).toEqual({ href: null, label: "Reschedule" });
    expect(repeat?.visit).toBeNull();
    expect(repeat?.action.label).toBe("Book");
    expect(planTasks(attached).tasks[0]).toMatchObject({
      title: "Your doctor consultation is booked for Mon 28 Dec 2026, 3:30 pm",
      href: "/dashboard/consult/book",
      actionLabel: "Join consultation",
      bookingId: "later-consult",
      video: "ready",
    });
  });

  it("turns the due plan step into a task the member can start", () => {
    const fresh = inferHealthCheckSteps(EMPTY).map((step, index) =>
      toStepView({ ...step, id: String(index), position: index }, false)
    );
    const starting = planTasks(fresh);
    expect(starting.advice).toBe("Complete your onboarding first.");
    expect(starting.tasks.length).toBeLessThanOrEqual(2);
    expect(starting.tasks.map((task) => task.title)).toEqual([
      "Complete your onboarding",
      "Book your doctor visit",
    ]);
    expect(starting.tasks[0]?.href).toBe("/dashboard/settings?tab=health");
    expect(starting.tasks[1]?.href).toBe("/dashboard/consult/book");

    const booked = inferHealthCheckSteps({ ...EMPTY, onboardingComplete: true, openConsultations: 1 }).map(
      (step, index) => toStepView({ ...step, id: String(index), position: index }, false)
    );
    const ready = planTasks(booked);
    expect(ready.tasks[0]).toMatchObject({
      title: "Get ready for your doctor appointment",
      href: "/dashboard/consult/book",
    });

    const waiting = inferHealthCheckSteps({
      ...EMPTY,
      onboardingComplete: true,
      completedConsultations: 1,
      completedBloodDraws: 1,
    }).map((step, index) => toStepView({ ...step, id: String(index), position: index }, false));
    expect(planTasks(waiting).tasks[0]?.href).toBeNull();

    const finished = fresh.map((step) => ({ ...step, state: "DONE" as const }));
    expect(planTasks(finished).tasks).toEqual([]);
  });

  it("does not write biomarker results and starts the plan after a paid health check", () => {
    const service = read("src/lib/portal/care-journey-service.ts");
    expect(service).not.toContain("biomarkerResult.create");
    expect(service).not.toContain("biomarkerResult.update");
    expect(read("src/app/api/public/membership-checkout/quiz/route.ts")).toContain("ensurePublishedCareJourney");
    expect(read("src/app/api/portal/biomarkers-checkout/confirm/route.ts")).toContain("ensurePublishedCareJourney");
    expect(service).toContain("advanceCompletedOnboarding");
    expect(service).toContain("consultationBooking");
    expect(read("src/components/portal/journey/JourneyRail.tsx")).toContain("step.visit");
    expect(read("src/components/portal/journey/JourneyRail.tsx")).toContain("RescheduleVisitButton");
    expect(read("src/app/api/portal/bookings/reschedule/route.ts")).toContain("rescheduleConsultationBooking");
    expect(read("src/components/admin/RescheduleBookingDialog.tsx")).toContain('audience === "member"');
    expect(read("src/components/admin/RescheduleBookingDialog.tsx")).not.toContain("rescheduleConsultationBooking");
    expect(read("src/lib/portal/health-background-service.ts")).toContain("syncPublishedOnboarding");
    const rail = read("src/components/portal/timeline/TimelineView.tsx");
    expect(rail).toContain("JourneyRail");
    expect(read("src/components/portal/journey/JourneyRail.tsx")).toContain("JourneyStepFrame");
    expect(read("src/app/admin/crm/customers/[id]/journey/page.tsx")).toContain("JourneyStepFrame");
    const frame = read("src/components/portal/journey/JourneyStepFrame.tsx");
    expect(frame).toContain("#4a6243");
    expect(frame).toContain("#e10600");
    expect(frame).not.toContain("rounded-full");
    expect(read("src/lib/portal/care-journey.ts")).not.toMatch(/everlab/i);
    const overview = read("src/components/portal/overview/OverviewLead.tsx");
    expect(read("src/app/dashboard/page.tsx")).toContain("usePortalHome");
    expect(read("src/app/api/portal/home/route.ts")).toContain("loadMemberCareJourney");
    expect(read("src/lib/portal/home-client-cache.ts")).toContain("/api/portal/home");
    expect(overview).not.toContain("/api/portal/journey");
    expect(overview).not.toContain("Next step");
    expect(overview).toContain("planTasks");
    expect(overview).toContain("Coming up");
    expect(overview).toContain("coming-up-card");
    expect(overview).toContain("#3a0a0a");
    expect(overview).toContain("#7a1010");
    expect(overview).toContain("#0f3d38");
    expect(overview).toContain("#1f6f68");
    expect(overview).toContain("journeyLoading || plan.advice");
    expect(overview).toContain("h-[16rem]");
    expect(overview).toContain("h-[21.5rem]");
    expect(overview).toContain("Math.max(leadTasks.length");
    expect(overview).toContain("MEMBER_ROUTES.consultBook");
    expect(overview).toContain("Your doctor consultation is booked");
    expect(overview).toContain("ConsultationVideo");
    expect(read("src/components/portal/consult/ConsultBookView.tsx")).toContain("ConsultationVideo");
    expect(overview).toContain("plan.tasks.map");
    expect(read("src/lib/portal/care-journey-service.ts")).toContain(
      "presentMemberJourneySteps(\n      live.map((step) => toStepView(step, resultsReady)),\n      closedConsults"
    );
    expect(read("src/lib/portal/care-journey-service.ts")).toContain("syncPaidActionPlanServicesFromInvoices");
    expect(read("src/lib/portal/care-journey-service.ts")).toContain("ensurePaidServiceFulfilment");
    expect(read("src/lib/portal/service-purchase.ts")).toContain("markActionPlanServicesPaid");
    expect(read("src/lib/portal/service-purchase.ts")).toContain("ensureDoctorConsultFulfilmentAfterPurchase");
    expect(read("src/app/api/portal/timeline/route.ts")).toContain("ensurePaidServiceFulfilment");
    expect(read("src/app/api/portal/checkout/service/route.ts")).toContain("alreadyPaid");
    expect(read("src/lib/portal/clinic-coming-up.ts")).not.toContain("your assessment is booked");
    expect(overview).toContain("overflow-y-auto");
    expect(overview).toContain("items-stretch");
    expect(overview).toContain("GeorgeMascot");
    expect(overview).toContain("My Results");
    expect(overview).toContain("Action plan");
    expect(overview).toContain("Open action plan");
    expect(overview).toContain("Open goals");
    expect(overview).toContain("#action-plan");
    expect(overview).toContain("coming-up-task");
    expect(overview).not.toContain("Total {journey.actionPlan.totalLabel}");
    expect(read("src/app/dashboard/journey/page.tsx")).toContain("#action-plan");
    const actionPlanPurchase = read("src/components/portal/journey/ActionPlanPurchase.tsx");
    expect(actionPlanPurchase).toContain("Checkbox");
    expect(actionPlanPurchase).toContain("checked={checked}");
    expect(actionPlanPurchase).toContain("serviceIds: selectedIds");
    expect(actionPlanPurchase).toContain("Paid");
    expect(actionPlanPurchase).toContain("unpaidIds");
    expect(actionPlanPurchase).not.toContain(">Purchase<");
    expect(actionPlanPurchase).not.toContain("servicePath");
    expect(read("src/lib/portal/home-goals.ts")).toContain("plainEnglish");
    expect(read("src/app/api/portal/home/route.ts")).toContain("loadHomeGoals");
    expect(read("src/lib/portal/care-journey-service.ts")).toContain("Your action plan is ready");
    expect(read("src/lib/portal/care-journey-service.ts")).toContain("MEMBER_ROUTES.journey");
    expect(overview).toContain("home-result-card");
    expect(overview).toContain("darkRest");
    expect(overview).toContain("text-white");
    expect(overview).toContain("categoryScores");
    expect(overview).toContain("getProgressColor");
    expect(overview).toContain("Biomarkers");
    expect(overview).toContain("DEXA");
    expect(overview).toContain("VO2");
    expect(overview).toContain("Physical strength and balance");
    expect(overview).toContain("Analysis of 85+ health markers");
    expect(overview).toContain("Track bone health and body composition");
    expect(overview).toContain("measure your cardiovascular fitness");
    expect(overview).toContain("measure your strength and balance");
    expect(overview).toContain("home-result-card-detail");
    expect(overview).toContain("group-hover:opacity-100");
    expect(overview).not.toContain("The step due now on your health check");
    expect(overview).not.toContain("useReminders");
    expect(overview).toContain("md:grid-cols-2");
    expect(overview).toContain("#e10600");
    expect(overview).toContain("#c17a58");
    expect(overview).toContain("#3DDBC8");
    expect(overview).toContain("#141414");
    expect(overview).toContain("useOverviewStyle");
    expect(overview).not.toMatch(/everlab/i);
    const healthCheck = read("src/components/portal/journey/HealthCheckCard.tsx");
    expect(healthCheck).toContain("/api/portal/journey");
    expect(healthCheck).toContain("Next step");
    expect(healthCheck).toContain("md:justify-evenly");
    expect(read("src/app/dashboard/plans/page.tsx")).toContain("HealthCheckCard");
    expect(read("src/app/dashboard/page.tsx")).not.toContain("BiomarkerSummaryCard");
    expect(read("src/app/dashboard/page.tsx")).not.toContain("Results Summary");
    expect(read("src/app/dashboard/page.tsx")).not.toContain("Results out of range");
    expect(read("src/app/dashboard/page.tsx")).not.toContain("CategoryCard");
    expect(read("src/app/dashboard/page.tsx")).not.toContain("RemindersCard");
    expect(read("src/app/dashboard/reminders/page.tsx")).toContain("RemindersCard");
    const biomarkers = read("src/app/dashboard/health/biomarkers/page.tsx");
    expect(biomarkers).toContain("BiomarkerSummaryCard");
    expect(biomarkers).toContain("CategoryCard");
    expect(biomarkers).toContain("Categories");
    expect(biomarkers).toContain("biomarker-category-");
    expect(biomarkers).toContain("showViewAll={false}");
    expect(biomarkers).toContain('data-biomarker-search="mobile"');
    expect(biomarkers.indexOf("<BiomarkerSummaryCard")).toBeLessThan(
      biomarkers.indexOf('data-biomarker-search="mobile"')
    );
    expect(biomarkers.indexOf('data-biomarker-search="mobile"')).toBeLessThan(
      biomarkers.indexOf(">Categories</h2>")
    );
    expect(biomarkers).not.toContain("By program");
    expect(biomarkers).not.toContain("Category:");
    expect(biomarkers).not.toContain("BiomarkerProgramEssentialView");
    expect(biomarkers).not.toContain("Your results:");
    expect(biomarkers).not.toContain("coverage");
    expect(biomarkers).not.toContain("Summary Stats - Based on Your Test Results");
    expect(read("src/components/dashboard/BiomarkerSummaryCard.tsx")).not.toContain(
      "VISIBLE_ORGAN_METABOLIC_HEALTH_PANELS"
    );
  });
});
