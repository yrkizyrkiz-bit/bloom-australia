import { describe, expect, it } from "vitest";
import {
  clinicComingUpAdvice,
  clinicComingUpReminderDueAt,
  clinicComingUpTasks,
  formatClinicComingUpWhen,
} from "@/lib/portal/clinic-coming-up";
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

describe("clinic coming up", () => {
  it("lists a rescheduled VO2 visit ahead of a later DEXA visit", () => {
    const tasks = clinicComingUpTasks(dexaBooked, vo2Booked);
    expect(tasks.map((task) => task.id)).toEqual(["vo2-appointment", "dexa-appointment"]);
    expect(tasks[0]?.detail).toBe("Mon 21 Dec 2026, 9:00 am");
    expect(tasks[1]?.detail).toBe("Thu 24 Dec 2026, 9:00 am");
    expect(clinicComingUpAdvice("Maria", tasks[0]!, dexaBooked, vo2Booked)).toContain(
      "your assessment is booked"
    );
  });

  it("keeps DEXA first when that visit is sooner", () => {
    const laterVo2 = {
      ...vo2Booked,
      appointment: { ...vo2Booked.appointment!, scheduledAt: "2026-12-27T22:00:00.000Z" },
    };
    expect(clinicComingUpTasks(dexaBooked, laterVo2).map((task) => task.id)).toEqual([
      "dexa-appointment",
      "vo2-appointment",
    ]);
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
});
