import { describe, expect, it } from "vitest";
import {
  AWAITING_RESULTS_WINDOW_DAYS,
  buildCalendarFile,
  buildMemberTimeline,
  calendarFileName,
  canAddToCalendar,
  dateKeyInZone,
  flattenTimeline,
  formatDateKey,
  formatMonthKey,
  formatTimeInZone,
  groupPastByMonth,
  isDateKey,
  parseEventParam,
  resolveTimelineTimezone,
  TIMELINE_STATE_LABEL,
  TIMELINE_STATES,
  type TimelineEvent,
  type TimelineInput,
} from "@/lib/portal/timeline";

// Midday in Sydney on Saturday 12 December 2026 (AEDT, UTC+11).
const NOW = new Date("2026-12-12T01:00:00.000Z");
const SYDNEY = "Australia/Sydney";

const build = (input: Partial<TimelineInput>) =>
  buildMemberTimeline({ now: NOW, timezone: SYDNEY, ...input });

const find = (events: TimelineEvent[], id: string) => {
  const event = events.find((candidate) => candidate.id === id);
  if (!event) throw new Error(`No event ${id}`);
  return event;
};

describe("timeline dates", () => {
  it("reads a date as the member sees it, not as UTC", () => {
    // 11:30 pm on the 13th in Sydney is still the 13th there, the 12th in UTC.
    const late = new Date("2026-12-13T12:30:00.000Z");
    expect(dateKeyInZone(late, SYDNEY)).toBe("2026-12-13");
    expect(dateKeyInZone(late, "Australia/Perth")).toBe("2026-12-13");
    const early = new Date("2026-12-12T14:30:00.000Z");
    expect(dateKeyInZone(early, SYDNEY)).toBe("2026-12-13");
    expect(dateKeyInZone(early, "Australia/Perth")).toBe("2026-12-12");
  });

  it("formats dates, months and times in Australian style", () => {
    expect(formatDateKey("2026-11-14")).toBe("Sat 14 Nov 2026");
    expect(formatMonthKey("2026-11")).toBe("November 2026");
    expect(formatTimeInZone(new Date("2026-12-14T03:30:00.000Z"), SYDNEY)).toBe("2:30 pm");
    expect(formatTimeInZone(new Date("2026-12-14T03:30:00.000Z"), "Australia/Perth")).toBe("11:30 am");
  });

  it("refuses dates that are not real", () => {
    expect(isDateKey("2026-02-28")).toBe(true);
    expect(isDateKey("2026-02-30")).toBe(false);
    expect(isDateKey("2026-13-01")).toBe(false);
    expect(isDateKey("26-1-1")).toBe(false);
    expect(isDateKey("")).toBe(false);
    expect(isDateKey(null)).toBe(false);
    expect(formatDateKey("nonsense")).toBe("");
    expect(formatMonthKey("nonsense")).toBe("");
  });

  it("falls back to Sydney for a missing or unknown time zone", () => {
    expect(resolveTimelineTimezone(null)).toBe(SYDNEY);
    expect(resolveTimelineTimezone("")).toBe(SYDNEY);
    expect(resolveTimelineTimezone("Mars/Olympus")).toBe(SYDNEY);
    expect(resolveTimelineTimezone("Australia/Perth")).toBe("Australia/Perth");
  });
});

describe("consultations", () => {
  const booking = (over: Record<string, unknown>) => ({
    id: "b1",
    scheduledAt: "2026-12-15T03:30:00.000Z",
    duration: 30,
    status: "BOOKING_CONFIRMED",
    doctorName: "Dr Example",
    appointmentType: "PHONE_CONSULT",
    ...over,
  });

  it("shows a confirmed future consultation as booked, with the member's local time", () => {
    const timeline = build({ bookings: [booking({})] });
    expect(timeline.upcoming).toHaveLength(1);
    const event = timeline.upcoming[0];
    expect(event).toMatchObject({
      id: "consultation:b1",
      state: "booked",
      stateLabel: "Booked",
      title: "Doctor consultation",
      subtitle: "Phone consultation with Dr Example",
      dateKey: "2026-12-15",
      dateLabel: "Tue 15 Dec 2026",
      timeLabel: "2:30 pm",
      allDay: false,
      durationMinutes: 30,
    });
    expect(event.details).toContain("About 30 minutes");
    expect(event.details.join(" ")).toContain("call the phone number on your account");
    expect(event.href).toBe("/dashboard/care-team");
    expect(event.timeZoneLabel).toBe("AEDT");
    expect(timeline.timezonePlace).toBe("Sydney");
  });

  it("shows the same consultation in Perth time for a member in Perth", () => {
    const event = build({ timezone: "Australia/Perth", bookings: [booking({})] }).upcoming[0];
    expect(event.timeLabel).toBe("11:30 am");
    expect(event.dateKey).toBe("2026-12-15");
  });

  it("names the time zone for the day of the event, so daylight saving is right", () => {
    const timeline = build({
      bookings: [
        booking({ id: "summer", status: "BOOKING_COMPLETED", scheduledAt: "2026-11-02T03:30:00.000Z" }),
        booking({ id: "winter", status: "BOOKING_COMPLETED", scheduledAt: "2026-06-02T03:30:00.000Z" }),
      ],
      reminders: [
        { id: "r", type: "TEST", title: "A", dueDate: "2026-12-30T00:00:00.000Z", isCompleted: false, isActive: true },
      ],
    });
    const all = flattenTimeline(timeline);
    expect(find(all, "consultation:summer")).toMatchObject({ timeLabel: "2:30 pm", timeZoneLabel: "AEDT" });
    expect(find(all, "consultation:winter")).toMatchObject({ timeLabel: "1:30 pm", timeZoneLabel: "AEST" });
    // Something with a date but no time has no zone to name.
    expect(find(all, "reminder:r").timeZoneLabel).toBeNull();
    expect(build({ timezone: "Australia/Broken_Hill" }).timezonePlace).toBe("Broken Hill");
  });

  it("keeps a rescheduled consultation as booked at its new time", () => {
    const timeline = build({ bookings: [booking({ status: "BOOKING_RESCHEDULED" })] });
    expect(timeline.upcoming[0].state).toBe("booked");
  });

  it("treats a consultation that is under way as still upcoming", () => {
    const timeline = build({
      bookings: [booking({ scheduledAt: "2026-12-12T00:45:00.000Z", duration: 30 })],
    });
    expect(timeline.upcoming).toHaveLength(1);
  });

  it("never shows a held checkout slot", () => {
    const timeline = build({ bookings: [booking({ status: "SLOT_HELD" })] });
    expect(flattenTimeline(timeline)).toEqual([]);
  });

  it("files completed, cancelled and missed consultations under Past", () => {
    const timeline = build({
      bookings: [
        booking({ id: "done", status: "BOOKING_COMPLETED", scheduledAt: "2026-11-02T03:00:00.000Z" }),
        booking({ id: "gone", status: "BOOKING_CANCELLED", scheduledAt: "2026-12-20T03:00:00.000Z" }),
        booking({ id: "miss", status: "BOOKING_NO_SHOW", scheduledAt: "2026-10-02T03:00:00.000Z" }),
      ],
    });
    expect(timeline.upcoming).toEqual([]);
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "consultation:done").state).toBe("completed");
    expect(find(past, "consultation:gone").state).toBe("cancelled");
    expect(find(past, "consultation:miss").state).toBe("missed");
  });

  it("does not ask to rebook a leftover consult once the matching booking is closed", () => {
    const timeline = build({
      bookings: [
        booking({
          id: "closed",
          scheduledAt: "2026-12-01T03:00:00.000Z",
          status: "BOOKING_COMPLETED",
        }),
      ],
      appointments: [
        {
          id: "legacy",
          type: "CONSULTATION",
          title: "Weight Management Doctor Review",
          scheduledAt: "2026-12-01T03:00:00.000Z",
          duration: 30,
          status: "SCHEDULED",
        },
      ],
    });
    expect(timeline.action).toEqual([]);
    expect(timeline.upcoming).toEqual([]);
    expect(timeline.past[0].events[0].state).toBe("completed");
  });

  it("asks the member to rebook a past consultation that was never closed", () => {
    const timeline = build({
      bookings: [booking({ scheduledAt: "2026-12-01T03:00:00.000Z" })],
    });
    expect(timeline.upcoming).toEqual([]);
    expect(timeline.action).toHaveLength(1);
    expect(timeline.action[0]).toMatchObject({
      id: "reminder:inc_bk_b1",
      state: "to_book",
      stateLabel: "Rebook",
      href: "/dashboard/care-team",
    });
    expect(timeline.action[0].details).toContain(
      "Send a message to your care team to rebook your appointment"
    );
  });

  it("keeps a consultation coming up through its duration and 10 minute leeway", () => {
    const timeline = build({
      bookings: [booking({ scheduledAt: "2026-12-12T00:25:00.000Z", duration: 30 })],
    });
    expect(timeline.upcoming).toHaveLength(1);
    expect(timeline.action).toEqual([]);
  });

  it("copes with a missing doctor, an unknown type and a broken date", () => {
    const timeline = build({
      bookings: [
        booking({ id: "a", doctorName: null, appointmentType: "SOMETHING_NEW" }),
        booking({ id: "b", scheduledAt: "not a date" }),
        booking({ id: "c", status: "SOMETHING_NEW" }),
      ],
    });
    expect(timeline.upcoming).toHaveLength(1);
    expect(timeline.upcoming[0].subtitle).toBe("Consultation");
  });
});

describe("blood tests and appointments", () => {
  const test = (over: Record<string, unknown>) => ({
    id: "a1",
    type: "BLOOD_TEST",
    title: "Blood test",
    scheduledAt: "2026-12-10T22:00:00.000Z",
    duration: 15,
    status: "COMPLETED",
    location: "Example Pathology, 1 Sample St",
    ...over,
  });

  it("says Awaiting results after a test until a panel dated on or after it arrives", () => {
    const waiting = build({ appointments: [test({})] });
    expect(waiting.action).toHaveLength(1);
    expect(waiting.action[0]).toMatchObject({
      id: "blood_test:a1",
      state: "awaiting_results",
      stateLabel: "Awaiting results",
      dateKey: "2026-12-11",
    });

    const older = build({
      appointments: [test({})],
      panels: [{ dateKey: "2026-11-01", markerCount: 40 }],
    });
    expect(older.action).toHaveLength(1);

    const arrived = build({
      appointments: [test({})],
      panels: [{ dateKey: "2026-12-11", markerCount: 40 }],
    });
    expect(arrived.action).toEqual([]);
    const past = arrived.past.flatMap((month) => month.events);
    expect(find(past, "blood_test:a1").state).toBe("completed");
  });

  it("stops saying Awaiting results once the test is old", () => {
    const old = new Date(NOW.getTime() - (AWAITING_RESULTS_WINDOW_DAYS + 1) * 86_400_000);
    const timeline = build({ appointments: [test({ scheduledAt: old.toISOString() })] });
    expect(timeline.action).toEqual([]);
    expect(timeline.past[0].events[0].state).toBe("completed");
  });

  it("asks the member to rebook a past blood test that was never closed", () => {
    const timeline = build({ appointments: [test({ status: "CONFIRMED" })] });
    expect(timeline.upcoming).toEqual([]);
    expect(timeline.action[0]).toMatchObject({
      id: "reminder:inc_ap_a1",
      stateLabel: "Rebook",
    });
    expect(timeline.action[0].details).toContain(
      "Send a message to your care team to rebook your appointment"
    );
  });

  it("shows a booked test with where to go", () => {
    const timeline = build({
      appointments: [test({ status: "SCHEDULED", scheduledAt: "2026-12-18T22:00:00.000Z" })],
    });
    const event = timeline.upcoming[0];
    expect(event.state).toBe("booked");
    expect(event.details[0]).toBe("Where: Example Pathology, 1 Sample St");
  });

  it("uses the appointment's own title only when it adds something", () => {
    const timeline = build({
      appointments: [
        test({ id: "x", type: "FOLLOW_UP", title: "Thyroid review", status: "SCHEDULED", scheduledAt: "2026-12-18T22:00:00.000Z" }),
        test({ id: "y", type: "GENERAL", title: "appointment", status: "SCHEDULED", scheduledAt: "2026-12-19T22:00:00.000Z" }),
      ],
    });
    expect(find(timeline.upcoming, "appointment:x")).toMatchObject({
      title: "Follow-up",
      subtitle: "Thyroid review",
    });
    expect(find(timeline.upcoming, "appointment:y").subtitle).toBeNull();
  });

  it("files cancelled and missed appointments under Past", () => {
    const timeline = build({
      appointments: [
        test({ id: "c", status: "CANCELLED", scheduledAt: "2026-12-18T22:00:00.000Z" }),
        test({ id: "n", status: "NO_SHOW" }),
      ],
    });
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "blood_test:c").state).toBe("cancelled");
    expect(find(past, "blood_test:n").state).toBe("missed");
    expect(timeline.action).toEqual([]);
  });
});

describe("reminders and goals", () => {
  const reminder = (over: Record<string, unknown>) => ({
    id: "r1",
    type: "TEST",
    title: "Repeat thyroid test",
    description: "Three months after your last one.",
    dueDate: "2026-12-20T00:00:00.000Z",
    isCompleted: false,
    isActive: true,
    ...over,
  });

  it("lists an open test reminder as To book, with a way to act on it", () => {
    const event = build({ reminders: [reminder({})] }).action[0];
    expect(event).toMatchObject({
      state: "to_book",
      stateLabel: "To book",
      overdue: false,
      allDay: true,
      timeLabel: null,
      href: "/dashboard/services",
    });
    expect(event.details).toEqual(["Three months after your last one."]);
  });

  it("routes a DEXA purchase reminder to the book screen with a Book CTA", () => {
    const event = build({
      reminders: [
        reminder({
          title: "DEXA Body Composition and Bone Mineral Density",
          description: "Your referral is ready.\n[dexa-scan]",
        }),
      ],
    }).action[0];
    expect(event).toMatchObject({
      title: "DEXA Body Composition and Bone Mineral Density",
      state: "to_book",
      href: "/dashboard/services/dexa-scan/book",
      hrefLabel: "Book",
      subtitle: "Your referral is ready. Book your scan at one of our partner clinics near you.",
    });
  });

  it("routes a paid Doctor Consult reminder to the consult calendar", () => {
    const event = build({
      reminders: [
        reminder({
          type: "APPOINTMENT",
          title: "Doctor Consult",
          description: "Book a time with a Sanative doctor.\n[doctor-consult]",
        }),
      ],
    }).action[0];
    expect(event).toMatchObject({
      title: "Doctor Consult",
      state: "to_book",
      href: "/dashboard/consult/book",
      hrefLabel: "Book",
    });
  });

  it("lists a paid Nutrition Consult on Now for the care team to arrange", () => {
    const event = build({
      reminders: [
        reminder({
          type: "APPOINTMENT",
          title: "Nutrition Consult",
          description: "Your care team will arrange this consult.\n[nutrition-consult]",
        }),
      ],
    }).action[0];
    expect(event).toMatchObject({
      title: "Nutrition Consult",
      stateLabel: "To do",
      href: "/dashboard/care-team",
      hrefLabel: "Message care team",
    });
  });

  it("leaves a booked DEXA visit on the appointment and drops the coming-up reminder", () => {
    const timeline = build({
      appointments: [
        {
          id: "dexa1",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-18T22:00:00.000Z",
          duration: 15,
          status: "SCHEDULED",
          location: "Syd - Bondi Junction",
        },
      ],
      reminders: [
        reminder({
          type: "APPOINTMENT",
          title: "DEXA scan reminder",
          description: "Your DEXA appointment is coming up.\n[dexa-scan]",
        }),
      ],
    });
    expect(timeline.action).toEqual([]);
    expect(timeline.upcoming).toHaveLength(1);
    expect(timeline.upcoming[0]).toMatchObject({
      id: "appointment:dexa1",
      title: "DEXA Body Composition and Bone Mineral Density",
      subtitle: "Syd - Bondi Junction",
      state: "booked",
      stateLabel: "Booked",
      href: "/dashboard/services/dexa-scan/book?appointmentId=dexa1",
      hrefLabel: "View",
    });
  });

  it("waits for the clinic on an unmarked past DEXA visit", () => {
    const timeline = build({
      appointments: [
        {
          id: "dexa-past",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          duration: 15,
          status: "SCHEDULED",
          location: "Partner clinic",
        },
      ],
    });
    expect(timeline.upcoming).toEqual([]);
    expect(timeline.action[0]).toMatchObject({
      id: "reminder:inc_ap_dexa-past",
      state: "to_book",
      stateLabel: "Waiting for clinic",
      href: "/dashboard/care-team",
      hrefLabel: "Message care team",
      secondaryHref: "/dashboard/services/dexa-scan/book?appointmentId=dexa-past",
    });
    expect(timeline.action[0].details).toContain(
      "Your care team will update this visit once attendance is marked. Message them if you need to rebook."
    );
  });

  it("keeps a completed DEXA appointment open with View while the report is pending", () => {
    const event = build({
      appointments: [
        {
          id: "dexa1",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          duration: 15,
          status: "COMPLETED",
          location: "Partner clinic",
        },
      ],
    }).action[0];
    expect(event).toMatchObject({
      id: "appointment:dexa1",
      state: "awaiting_results",
      stateLabel: "Report in review",
      href: "/dashboard/services/dexa-scan/book?appointmentId=dexa1",
      hrefLabel: "View",
    });
  });

  it("moves a completed DEXA appointment to Past with View once a report is uploaded", () => {
    const timeline = build({
      appointments: [
        {
          id: "dexa1",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          duration: 15,
          status: "COMPLETED",
          location: "Partner clinic",
        },
      ],
      latestDexaScanAt: "2026-12-11T00:00:00.000Z",
    });
    expect(timeline.action).toEqual([]);
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "appointment:dexa1")).toMatchObject({
      state: "completed",
      stateLabel: "Report ready",
      href: "/dashboard/reports/dexa",
      hrefLabel: "View DEXA report",
      secondaryHref: "/dashboard/services/dexa-scan/book?appointmentId=dexa1",
      secondaryHrefLabel: "Booking & referral",
    });
  });

  it("clears awaiting when a DEXA scan is uploaded after the visit even if its clinical date is earlier", () => {
    const timeline = build({
      appointments: [
        {
          id: "dexa1",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          createdAt: "2026-12-01T00:00:00.000Z",
          duration: 15,
          status: "COMPLETED",
          location: "Partner clinic",
        },
      ],
      latestDexaScanAt: "2024-12-10T00:00:00.000Z",
      latestDexaScanCreatedAt: "2026-12-11T00:00:00.000Z",
    });
    expect(timeline.action).toEqual([]);
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "appointment:dexa1")).toMatchObject({
      state: "completed",
      stateLabel: "Report ready",
      href: "/dashboard/reports/dexa",
      hrefLabel: "View DEXA report",
      secondaryHref: "/dashboard/services/dexa-scan/book?appointmentId=dexa1",
      secondaryHrefLabel: "Booking & referral",
    });
  });

  it("keeps a later DEXA visit awaiting when an older report was imported before that visit", () => {
    const timeline = build({
      now: new Date("2026-12-26T01:00:00.000Z"),
      appointments: [
        {
          id: "dexa-24",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-23T22:00:00.000Z",
          createdAt: "2026-12-19T01:59:10.160Z",
          duration: 15,
          status: "COMPLETED",
          location: "Partner clinic",
        },
        {
          id: "dexa-25",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-24T23:45:00.000Z",
          createdAt: "2026-12-18T09:41:16.552Z",
          duration: 15,
          status: "COMPLETED",
          location: "Partner clinic",
        },
      ],
      latestDexaScanAt: "2024-12-10T12:00:00.000Z",
      latestDexaScanCreatedAt: "2026-12-18T12:24:18.484Z",
      dexaScanCreatedAts: ["2026-12-18T12:24:18.484Z"],
    });
    expect(timeline.action.map((event) => event.id).sort()).toEqual([
      "appointment:dexa-24",
      "appointment:dexa-25",
    ]);
    expect(find(timeline.action, "appointment:dexa-24")).toMatchObject({
      state: "awaiting_results",
      stateLabel: "Report in review",
      href: "/dashboard/services/dexa-scan/book?appointmentId=dexa-24",
    });
    expect(find(timeline.action, "appointment:dexa-25")).toMatchObject({
      state: "awaiting_results",
      stateLabel: "Report in review",
      href: "/dashboard/services/dexa-scan/book?appointmentId=dexa-25",
    });
  });

  it("keeps a later DEXA visit booked until its time, after an earlier visit has its report", () => {
    const timeline = build({
      now: new Date("2026-12-20T12:55:00.000Z"),
      appointments: [
        {
          id: "dexa-19",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-18T22:00:00.000Z",
          createdAt: "2026-12-19T01:59:10.160Z",
          duration: 15,
          status: "COMPLETED",
          location: "Syd - Bondi Junction",
        },
        {
          id: "dexa-25",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-24T23:45:00.000Z",
          createdAt: "2026-12-18T09:41:16.552Z",
          duration: 15,
          status: "COMPLETED",
          location: "Sanative partner DEXA clinic",
        },
      ],
      dexaScanCreatedAts: ["2026-12-18T12:24:18.484Z", "2026-12-20T12:50:17.435Z"],
      latestDexaScanCreatedAt: "2026-12-20T12:50:17.435Z",
    });
    const past = timeline.past.flatMap((month) => month.events);
    expect(timeline.action).toEqual([]);
    expect(find(past, "appointment:dexa-19")).toMatchObject({
      state: "completed",
      stateLabel: "Report ready",
    });
    expect(find(timeline.upcoming, "appointment:dexa-25")).toMatchObject({
      state: "booked",
      stateLabel: "Booked",
      href: "/dashboard/services/dexa-scan/book?appointmentId=dexa-25",
    });
  });

  it("attaches one uploaded report to the earlier visit and leaves the later visit awaiting", () => {
    const timeline = build({
      now: new Date("2026-12-26T01:00:00.000Z"),
      appointments: [
        {
          id: "dexa-24",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-23T22:00:00.000Z",
          duration: 15,
          status: "COMPLETED",
        },
        {
          id: "dexa-25",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-24T23:45:00.000Z",
          duration: 15,
          status: "COMPLETED",
        },
      ],
      dexaScanCreatedAts: ["2026-12-24T00:00:00.000Z"],
      latestDexaScanCreatedAt: "2026-12-24T00:00:00.000Z",
    });
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "appointment:dexa-24")).toMatchObject({
      state: "completed",
      stateLabel: "Report ready",
    });
    expect(find(timeline.action, "appointment:dexa-25")).toMatchObject({
      state: "awaiting_results",
      stateLabel: "Report in review",
      href: "/dashboard/services/dexa-scan/book?appointmentId=dexa-25",
    });
  });

  it("keeps a later DEXA visit awaiting when the only scan was imported for an earlier visit", () => {
    const event = build({
      appointments: [
        {
          id: "dexa2",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          createdAt: "2026-12-01T00:00:00.000Z",
          duration: 15,
          status: "COMPLETED",
          location: "Partner clinic",
        },
      ],
      latestDexaScanAt: "2024-12-10T00:00:00.000Z",
      latestDexaScanCreatedAt: "2026-11-01T00:00:00.000Z",
    }).action[0];
    expect(event).toMatchObject({
      id: "appointment:dexa2",
      state: "awaiting_results",
      stateLabel: "Report in review",
    });
  });

  it("keeps a completed DEXA visit in review until the member can open the report", () => {
    const old = new Date(NOW.getTime() - (AWAITING_RESULTS_WINDOW_DAYS + 1) * 86_400_000);
    const event = build({
      appointments: [
        {
          id: "dexa-old",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          scheduledAt: old.toISOString(),
          duration: 15,
          status: "COMPLETED",
        },
      ],
    }).action[0];
    expect(event).toMatchObject({
      id: "appointment:dexa-old",
      state: "awaiting_results",
      stateLabel: "Report in review",
    });
  });

  it("flags a reminder whose date has passed", () => {
    const event = build({ reminders: [reminder({ dueDate: "2026-12-01T00:00:00.000Z" })] }).action[0];
    expect(event.overdue).toBe(true);
  });

  it("is not overdue on the due day itself", () => {
    const event = build({ reminders: [reminder({ dueDate: "2026-12-12T00:30:00.000Z" })] }).action[0];
    expect(event.overdue).toBe(false);
  });

  it("calls other reminders To do and gives them no booking link", () => {
    const event = build({ reminders: [reminder({ type: "SUPPLEMENT" })] }).action[0];
    expect(event.stateLabel).toBe("To do");
    expect(event.href).toBeNull();
    expect(event.hrefLabel).toBeNull();
  });

  it("drops finished and switched-off reminders so Past lists the service itself", () => {
    const timeline = build({
      reminders: [
        reminder({ id: "done", isCompleted: true, completedAt: "2026-12-05T02:00:00.000Z" }),
        reminder({ id: "off", isActive: false }),
        reminder({
          id: "vo2-old",
          type: "APPOINTMENT",
          title: "VO2 assessment reminder",
          description: "Your VO2 Max & Physical Assessment is coming up.\n[vo2-max]",
          isCompleted: true,
          completedAt: "2026-12-05T02:00:00.000Z",
        }),
      ],
    });
    expect(timeline.action).toEqual([]);
    expect(timeline.past).toEqual([]);
  });

  it("waits for the clinic on an unmarked past VO2 visit", () => {
    const timeline = build({
      appointments: [
        {
          id: "vo2-past",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          duration: 90,
          status: "CONFIRMED",
          location: "Syd - Bondi Junction",
        },
      ],
    });
    expect(timeline.action[0]).toMatchObject({
      id: "reminder:inc_ap_vo2-past",
      stateLabel: "Waiting for clinic",
      secondaryHref: "/dashboard/services/vo2-max/book?appointmentId=vo2-past",
    });
  });

  it("lists a booked VO2 visit by service name and hides earlier reschedule reminders", () => {
    const timeline = build({
      appointments: [
        {
          id: "vo2-1",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          scheduledAt: "2026-12-20T22:00:00.000Z",
          duration: 90,
          status: "SCHEDULED",
          location: "Syd - Bondi Junction",
        },
      ],
      reminders: [
        reminder({
          id: "vo2-book",
          title: "VO2 Max & Physical Assessment",
          description: "Book your 90-minute assessment.\n[vo2-max]",
          isCompleted: true,
          completedAt: "2026-12-10T02:00:00.000Z",
        }),
        reminder({
          id: "vo2-first",
          type: "APPOINTMENT",
          title: "VO2 assessment reminder",
          description: "Your VO2 Max & Physical Assessment is coming up.\n[vo2-max]",
          dueDate: "2026-12-26T22:00:00.000Z",
          isCompleted: true,
          completedAt: "2026-12-19T02:00:00.000Z",
        }),
        reminder({
          id: "vo2-now",
          type: "APPOINTMENT",
          title: "VO2 assessment reminder",
          description: "Your VO2 Max & Physical Assessment is coming up.\n[vo2-max]",
          dueDate: "2026-12-18T22:00:00.000Z",
        }),
      ],
    });
    expect(timeline.action).toEqual([]);
    expect(timeline.upcoming.map((event) => event.id)).toEqual(["appointment:vo2-1"]);
    expect(timeline.upcoming[0]).toMatchObject({
      title: "VO2 Max & Physical Assessment",
      stateLabel: "Booked",
      dateKey: "2026-12-21",
      timeLabel: "9:00 am",
    });
    expect(timeline.past).toEqual([]);
  });

  it("keeps a later VO2 visit awaiting when an earlier report was imported before that visit", () => {
    const timeline = build({
      appointments: [
        {
          id: "vo2-10",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          createdAt: "2026-12-01T00:00:00.000Z",
          duration: 90,
          status: "COMPLETED",
          location: "Syd - Bondi Junction",
        },
        {
          id: "vo2-11",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          scheduledAt: "2026-12-11T01:00:00.000Z",
          createdAt: "2026-12-10T02:00:00.000Z",
          duration: 90,
          status: "COMPLETED",
          location: "Syd - Bondi Junction",
        },
      ],
      vo2TestCreatedAts: ["2026-12-10T12:00:00.000Z"],
    });
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "appointment:vo2-10")).toMatchObject({
      state: "completed",
      stateLabel: "Report ready",
    });
    expect(find(timeline.action, "appointment:vo2-11")).toMatchObject({
      state: "awaiting_results",
      stateLabel: "Report in review",
      href: "/dashboard/services/vo2-max/book?appointmentId=vo2-11",
    });
  });

  it("keeps a later VO2 visit booked until its time, after an earlier visit has its report", () => {
    const timeline = build({
      appointments: [
        {
          id: "vo2-10",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          createdAt: "2026-12-01T00:00:00.000Z",
          duration: 90,
          status: "COMPLETED",
          location: "Syd - Bondi Junction",
        },
        {
          id: "vo2-28",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          scheduledAt: "2026-12-27T23:30:00.000Z",
          createdAt: "2026-12-19T06:17:41.122Z",
          duration: 90,
          status: "COMPLETED",
          location: "Syd - Bondi Junction",
        },
      ],
      vo2TestCreatedAts: ["2026-12-10T12:00:00.000Z"],
    });
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "appointment:vo2-10")).toMatchObject({
      state: "completed",
      stateLabel: "Report ready",
      href: "/dashboard/reports/vo2",
      hrefLabel: "View VO2 report",
      secondaryHref: "/dashboard/services/vo2-max/book?appointmentId=vo2-10",
      secondaryHrefLabel: "Booking details",
    });
    expect(find(timeline.upcoming, "appointment:vo2-28")).toMatchObject({
      state: "booked",
      stateLabel: "Booked",
      href: "/dashboard/services/vo2-max/book?appointmentId=vo2-28",
    });
  });

  it("does not let a later VO2 report complete an earlier visit that has no report of its own", () => {
    const timeline = build({
      appointments: [
        {
          id: "vo2-10",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          scheduledAt: "2026-12-10T01:00:00.000Z",
          createdAt: "2026-12-01T00:00:00.000Z",
          duration: 90,
          status: "COMPLETED",
          location: "Syd - Bondi Junction",
        },
        {
          id: "vo2-11",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          scheduledAt: "2026-12-11T01:00:00.000Z",
          createdAt: "2026-12-10T02:00:00.000Z",
          duration: 90,
          status: "COMPLETED",
          location: "Syd - Bondi Junction",
        },
      ],
      vo2TestCreatedAts: ["2026-12-11T12:00:00.000Z"],
    });
    expect(find(timeline.action, "appointment:vo2-10")).toMatchObject({
      state: "awaiting_results",
      stateLabel: "Report in review",
    });
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "appointment:vo2-11")).toMatchObject({
      state: "completed",
      stateLabel: "Report ready",
    });
  });

  it("shows a goal's target date while it is in progress, and when it was achieved", () => {
    const goal = (over: Record<string, unknown>) => ({
      id: "g1",
      biomarkerName: "LDL cholesterol",
      targetValue: 2.5,
      unit: "mmol/L",
      targetDate: "2027-03-01T00:00:00.000Z",
      status: "IN_PROGRESS",
      ...over,
    });
    const timeline = build({
      goals: [
        goal({}),
        goal({ id: "g2", status: "ACHIEVED", completedAt: "2026-10-10T00:00:00.000Z" }),
        goal({ id: "g3", targetDate: "2026-09-01T00:00:00.000Z" }),
        goal({ id: "g4", status: "CANCELLED" }),
      ],
    });
    expect(timeline.upcoming.map((event) => event.id)).toEqual(["goal:g1"]);
    expect(timeline.upcoming[0]).toMatchObject({
      title: "Goal: LDL cholesterol",
      subtitle: "Target: 2.5 mmol/L",
      stateLabel: "Target date",
    });
    const past = timeline.past.flatMap((month) => month.events);
    expect(find(past, "goal:g2").stateLabel).toBe("Achieved");
    expect(find(past, "goal:g3").stateLabel).toBe("Target date passed");
    expect(past.some((event) => event.id === "goal:g4")).toBe(false);
  });
});

describe("results", () => {
  it("adds each test's results to Past with a link to its record", () => {
    const timeline = build({
      panels: [
        { dateKey: "2026-12-01", markerCount: 42 },
        { dateKey: "2026-06-01", markerCount: 1 },
        { dateKey: "2026-02-30", markerCount: 5 },
        { dateKey: "2026-05-01", markerCount: 0 },
      ],
    });
    const past = timeline.past.flatMap((month) => month.events);
    expect(past.map((event) => event.id)).toEqual(["results:2026-12-01", "results:2026-06-01"]);
    expect(past[0]).toMatchObject({
      subtitle: "42 biomarkers",
      stateLabel: "Results in",
      href: "/dashboard/health/records/2026-12-01",
      hrefNeedsHealth: true,
      allDay: true,
      dateLabel: "Tue 1 Dec 2026",
    });
    expect(past[1].subtitle).toBe("1 biomarker");
  });
});

describe("the assembled timeline", () => {
  const full = () =>
    build({
      bookings: [
        { id: "b2", scheduledAt: "2027-01-10T03:00:00.000Z", status: "BOOKING_CONFIRMED" },
        { id: "b1", scheduledAt: "2026-12-15T03:00:00.000Z", status: "BOOKING_CONFIRMED" },
        { id: "b0", scheduledAt: "2026-11-15T03:00:00.000Z", status: "BOOKING_COMPLETED" },
      ],
      reminders: [
        { id: "r2", type: "TEST", title: "B", dueDate: "2026-12-30T00:00:00.000Z", isCompleted: false, isActive: true },
        { id: "r1", type: "TEST", title: "A", dueDate: "2026-12-02T00:00:00.000Z", isCompleted: false, isActive: true },
      ],
      panels: [
        { dateKey: "2026-11-20", markerCount: 30 },
        { dateKey: "2026-06-03", markerCount: 30 },
      ],
    });

  it("orders what needs doing and what is coming up soonest first", () => {
    const timeline = full();
    expect(timeline.action.map((event) => event.id)).toEqual(["reminder:r1", "reminder:r2"]);
    expect(timeline.upcoming.map((event) => event.id)).toEqual(["consultation:b1", "consultation:b2"]);
  });

  it("groups the past by month, newest month and newest event first", () => {
    const timeline = full();
    expect(timeline.past.map((month) => month.label)).toEqual(["November 2026", "June 2026"]);
    expect(timeline.past[0].events.map((event) => event.id)).toEqual([
      "results:2026-11-20",
      "consultation:b0",
    ]);
  });

  it("counts match what is listed", () => {
    const timeline = full();
    expect(timeline.counts).toEqual({ action: 2, upcoming: 2, past: 3 });
    expect(flattenTimeline(timeline)).toHaveLength(7);
  });

  it("never lists the same thing twice", () => {
    const timeline = build({
      bookings: [
        { id: "dup", scheduledAt: "2026-12-15T03:00:00.000Z", status: "BOOKING_CONFIRMED" },
        { id: "dup", scheduledAt: "2026-12-15T03:00:00.000Z", status: "BOOKING_CONFIRMED" },
      ],
    });
    expect(timeline.upcoming).toHaveLength(1);
  });

  it("is empty, not broken, for a member with nothing on file", () => {
    const timeline = build({});
    expect(timeline).toMatchObject({
      action: [],
      upcoming: [],
      past: [],
      counts: { action: 0, upcoming: 0, past: 0 },
    });
  });

  it("every state has a label a member can read", () => {
    for (const state of TIMELINE_STATES) {
      expect(TIMELINE_STATE_LABEL[state]).toMatch(/^[A-Z][a-z ]+$/);
    }
  });

  it("groupPastByMonth leaves its input alone", () => {
    const events = flattenTimeline(full());
    const copy = [...events];
    groupPastByMonth(events);
    expect(events).toEqual(copy);
  });
});

describe("links to an event", () => {
  it("accepts only ids the timeline could have produced", () => {
    expect(parseEventParam("consultation:clx123abc")).toBe("consultation:clx123abc");
    expect(parseEventParam(" results:2026-12-01 ")).toBe("results:2026-12-01");
    expect(parseEventParam("blood_test:a_b-C9")).toBe("blood_test:a_b-C9");
    for (const bad of [
      null,
      "",
      "consultation",
      "consultation:",
      "unknown:abc",
      "consultation:../../etc",
      "consultation:<script>",
      `consultation:${"a".repeat(65)}`,
    ]) {
      expect(parseEventParam(bad)).toBeNull();
    }
  });
});

describe("add to calendar", () => {
  const booked = () =>
    build({
      bookings: [
        {
          id: "b1",
          scheduledAt: "2026-12-15T03:30:00.000Z",
          duration: 45,
          status: "BOOKING_CONFIRMED",
          doctorName: "Dr A, B; C",
          appointmentType: "PHONE_CONSULT",
        },
      ],
    }).upcoming[0];

  it("is offered only for a booked appointment with a real time", () => {
    expect(canAddToCalendar(booked())).toBe(true);
    const timeline = build({
      bookings: [{ id: "old", scheduledAt: "2026-11-15T03:00:00.000Z", status: "BOOKING_COMPLETED" }],
      reminders: [
        { id: "r", type: "TEST", title: "A", dueDate: "2026-12-30T00:00:00.000Z", isCompleted: false, isActive: true },
      ],
      goals: [
        { id: "g", biomarkerName: "LDL", targetValue: 2, targetDate: "2027-03-01T00:00:00.000Z", status: "IN_PROGRESS" },
      ],
      panels: [{ dateKey: "2026-11-20", markerCount: 3 }],
    });
    for (const event of flattenTimeline(timeline)) {
      expect(canAddToCalendar(event), event.id).toBe(false);
      expect(buildCalendarFile(event)).toBeNull();
    }
  });

  it("writes a valid calendar file in UTC with the right start and end", () => {
    const file = buildCalendarFile(booked(), new Date("2026-12-12T01:00:00.000Z"))!;
    const lines = file.split("\r\n");
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines).toContain("UID:consultation-b1@sanative.com.au");
    expect(lines).toContain("DTSTAMP:20261212T010000Z");
    expect(lines).toContain("DTSTART:20261215T033000Z");
    expect(lines).toContain("DTEND:20261215T041500Z");
    expect(lines).toContain("SUMMARY:Sanative: Doctor consultation");
    expect(lines[lines.length - 2]).toBe("END:VCALENDAR");
    expect(file.endsWith("\r\n")).toBe(true);
    expect(file.indexOf("BEGIN:VEVENT")).toBeLessThan(file.indexOf("END:VEVENT"));
  });

  it("escapes commas, semicolons and line breaks so the file cannot be broken", () => {
    const file = buildCalendarFile(booked())!;
    expect(file).toContain("DESCRIPTION:Phone consultation with Dr A\\, B\\; C");
    const sneaky = { ...booked(), title: "Visit\nEND:VCALENDAR", subtitle: null };
    const safe = buildCalendarFile(sneaky)!;
    expect(safe.match(/END:VCALENDAR/g)).toHaveLength(2);
    expect(safe).toContain("SUMMARY:Sanative: Visit\\nEND:VCALENDAR");
  });

  it("assumes half an hour when the length is unknown, and folds long lines", () => {
    const event = { ...booked(), durationMinutes: null, subtitle: "x".repeat(200) };
    const file = buildCalendarFile(event)!;
    expect(file).toContain("DTEND:20261215T040000Z");
    for (const line of file.split("\r\n")) expect(line.length).toBeLessThanOrEqual(75);
  });

  it("names the file after what it is and when", () => {
    expect(calendarFileName(booked())).toBe("sanative-consultation-2026-12-15.ics");
  });
});
