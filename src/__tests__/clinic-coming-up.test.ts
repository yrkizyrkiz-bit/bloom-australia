import { describe, expect, it } from "vitest";
import {
  clinicComingUpAdvice,
  clinicComingUpReminderDueAt,
  clinicComingUpTasks,
  formatClinicComingUpWhen,
} from "@/lib/portal/clinic-coming-up";
import {
  markDexaResultsViewed,
  readDexaResultsViewed,
} from "@/lib/portal/dexa-results-viewed";
import {
  markVo2ResultsViewed,
  readVo2ResultsViewed,
} from "@/lib/portal/vo2-results-viewed";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";

const dexaBooked: DexaFulfilmentStatus = {
  purchased: true,
  needsBooking: false,
  scanCompleted: false,
  reportReady: false,
  reminderId: "dexa-rem",
  appointment: {
    id: "dexa-1",
    scheduledAt: "2026-12-23T22:00:00.000Z",
    durationMinutes: 15,
    location: "Syd - Bondi Junction",
    status: "SCHEDULED",
    title: "DEXA Body Composition and Bone Mineral Density",
  },
  bookHref: "/dashboard/services/dexa-scan/book",
  reportHref: "/dashboard/reports/dexa",
  title: "DEXA Body Composition and Bone Mineral Density",
};

const vo2Booked: Vo2FulfilmentStatus = {
  purchased: true,
  needsBooking: false,
  assessmentCompleted: false,
  reportReady: false,
  reminderId: "vo2-rem",
  appointment: {
    id: "vo2-1",
    scheduledAt: "2026-12-20T22:00:00.000Z",
    durationMinutes: 90,
    location: "Syd - Bondi Junction",
    status: "SCHEDULED",
    title: "VO2 Max & Physical Assessment",
  },
  bookHref: "/dashboard/services/vo2-max/book",
  reportHref: "/dashboard/reports/vo2",
  title: "VO2 Max & Physical Assessment",
};

const BEFORE_CLINIC_VISITS = new Date("2026-12-19T06:00:00.000Z");

describe("clinic coming up", () => {
  it("lists a rescheduled VO2 visit ahead of a later DEXA visit", () => {
    const tasks = clinicComingUpTasks(dexaBooked, vo2Booked, { now: BEFORE_CLINIC_VISITS });
    expect(tasks.map((task) => task.id)).toEqual(["vo2-appointment", "dexa-appointment"]);
    expect(tasks[0]?.detail).toBe("Mon 21 Dec 2026, 9:00 am");
    expect(tasks[1]?.detail).toBe("Thu 24 Dec 2026, 9:00 am");
    expect(clinicComingUpAdvice("Maria", tasks[0]!, dexaBooked, vo2Booked)).toBe("");
  });

  it("adds paid consults that still need booking or arranging", () => {
    const tasks = clinicComingUpTasks(null, null, {
      doctorConsult: {
        purchased: true,
        needsBooking: true,
        reminderId: "doc-1",
        bookHref: "/dashboard/consult/book",
        title: "Doctor Consult",
      },
      nutritionConsult: {
        purchased: true,
        needsBooking: true,
        reminderId: "nut-1",
        bookHref: "/dashboard/care-team",
        title: "Nutrition Consult",
      },
    });
    expect(tasks.map((task) => task.id)).toEqual(["doctor-consult-book", "nutrition-consult-arrange"]);
  });

  it("keeps DEXA first when that visit is sooner", () => {
    const laterVo2 = {
      ...vo2Booked,
      appointment: { ...vo2Booked.appointment!, scheduledAt: "2026-12-27T22:00:00.000Z" },
    };
    expect(
      clinicComingUpTasks(dexaBooked, laterVo2, { now: BEFORE_CLINIC_VISITS }).map((task) => task.id)
    ).toEqual(["dexa-appointment", "vo2-appointment"]);
  });

  it("formats the clinic visit in Sydney time", () => {
    expect(formatClinicComingUpWhen("2026-12-20T22:00:00.000Z")).toBe("Mon 21 Dec 2026, 9:00 am");
  });

  it("keeps a coming-up reminder when the visit is inside two days", () => {
    const now = new Date("2026-12-19T06:00:00.000Z");
    const visit = new Date("2026-12-20T22:00:00.000Z");
    expect(clinicComingUpReminderDueAt(visit, now)?.toISOString()).toBe(visit.toISOString());
    expect(clinicComingUpReminderDueAt(new Date("2026-12-18T22:00:00.000Z"), now)).toBeNull();
  });

  it("still dues the reminder two days before a later visit", () => {
    const now = new Date("2026-12-19T06:00:00.000Z");
    const visit = new Date("2026-12-27T22:00:00.000Z");
    const due = clinicComingUpReminderDueAt(visit, now);
    expect(due).not.toBeNull();
    expect(due!.getTime()).toBeLessThan(visit.getTime());
    expect(due!.getTime()).toBeGreaterThan(now.getTime());
  });

  it("keeps a completed DEXA scan on Coming up while the report is in review", () => {
    const completed = {
      ...dexaBooked,
      scanCompleted: true,
      appointment: { ...dexaBooked.appointment!, status: "COMPLETED" },
    };
    const tasks = clinicComingUpTasks(completed, null);
    expect(tasks).toEqual([
      expect.objectContaining({
        id: "dexa-review",
        title: "Your DEXA report is in review",
        href: "/dashboard/services/dexa-scan/book",
        actionLabel: "View",
      }),
    ]);
    expect(clinicComingUpAdvice("Maria", tasks[0]!, completed, null)).toBe(
      "Maria, your DEXA scan is done and your report is being prepared."
    );
  });

  it("takes an unmarked past DEXA visit off Coming up", () => {
    expect(
      clinicComingUpTasks(dexaBooked, null, { now: new Date("2026-12-24T00:00:00.000Z") }).map(
        (task) => task.id
      )
    ).toEqual([]);
  });

  it("shows ready DEXA results until that visit has been opened", () => {
    const ready = {
      ...dexaBooked,
      scanCompleted: true,
      reportReady: true,
      appointment: { ...dexaBooked.appointment!, status: "COMPLETED" },
    };
    const tasks = clinicComingUpTasks(ready, null);
    expect(tasks).toEqual([
      expect.objectContaining({
        id: "dexa-results",
        title: "DEXA scan results are ready to view",
        href: "/dashboard/reports/dexa",
        actionLabel: "View",
      }),
    ]);
    expect(clinicComingUpAdvice("Maria", tasks[0]!, ready, null)).toBe(
      "Maria, your DEXA scan results are ready to view."
    );
    expect(clinicComingUpTasks(ready, null, { dexaResultsViewed: true })).toEqual([]);
  });

  it("lets George announce ready DEXA results while a VO2 visit is listed first", () => {
    const ready = {
      ...dexaBooked,
      scanCompleted: true,
      reportReady: true,
      appointment: { ...dexaBooked.appointment!, status: "COMPLETED" },
    };
    const tasks = clinicComingUpTasks(ready, vo2Booked, { now: BEFORE_CLINIC_VISITS });
    expect(tasks.map((task) => task.id)).toEqual(["vo2-appointment", "dexa-results"]);
    expect(clinicComingUpAdvice("Maria Claire", tasks[0]!, ready, vo2Booked, tasks)).toBe(
      "Maria Claire, your DEXA scan results are ready to view."
    );
    expect(
      clinicComingUpTasks(ready, vo2Booked, {
        now: BEFORE_CLINIC_VISITS,
        dexaResultsViewed: true,
      }).map((task) => task.id)
    ).toEqual(["vo2-appointment"]);
  });

  it("remembers that a ready DEXA report was opened for that visit", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    expect(readDexaResultsViewed("member-1", "visit-1", storage)).toBe(false);
    expect(markDexaResultsViewed("member-1", "visit-1", storage)).toBe(true);
    expect(readDexaResultsViewed("member-1", "visit-1", storage)).toBe(true);
    expect(readDexaResultsViewed("member-1", "visit-2", storage)).toBe(false);
  });

  it("keeps a completed VO2 assessment on Coming up while the report is in review", () => {
    const completed = {
      ...vo2Booked,
      assessmentCompleted: true,
      appointment: { ...vo2Booked.appointment!, status: "COMPLETED" },
    };
    const tasks = clinicComingUpTasks(null, completed);
    expect(tasks).toEqual([
      expect.objectContaining({
        id: "vo2-review",
        title: "Your VO2 report is in review",
        href: "/dashboard/services/vo2-max/book",
        actionLabel: "View",
      }),
    ]);
    expect(clinicComingUpAdvice("Maria", tasks[0]!, null, completed)).toBe(
      "Maria, your assessment is done and your report is being prepared."
    );
  });

  it("shows ready VO2 results until that visit has been opened", () => {
    const ready = {
      ...vo2Booked,
      assessmentCompleted: true,
      reportReady: true,
      appointment: { ...vo2Booked.appointment!, status: "COMPLETED" },
    };
    const tasks = clinicComingUpTasks(null, ready);
    expect(tasks).toEqual([
      expect.objectContaining({
        id: "vo2-results",
        title: "VO2 Max results are ready to view",
        href: "/dashboard/reports/vo2",
        actionLabel: "View",
      }),
    ]);
    expect(clinicComingUpAdvice("Maria", tasks[0]!, null, ready)).toBe(
      "Maria, your VO2 Max results are ready to view."
    );
    expect(clinicComingUpTasks(null, ready, { vo2ResultsViewed: true })).toEqual([]);
  });

  it("remembers that a ready VO2 report was opened for that visit", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    expect(readVo2ResultsViewed("member-1", "visit-1", storage)).toBe(false);
    expect(markVo2ResultsViewed("member-1", "visit-1", storage)).toBe(true);
    expect(readVo2ResultsViewed("member-1", "visit-1", storage)).toBe(true);
    expect(readVo2ResultsViewed("member-1", "visit-2", storage)).toBe(false);
  });
});
