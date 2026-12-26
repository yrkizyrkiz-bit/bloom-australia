import { describe, expect, it } from "vitest";
import {
  INCOMPLETE_REBOOK_MESSAGE,
  isAppointmentIncomplete,
  isBookingIncomplete,
  isDerivedIncompleteReminderId,
  isVisitStillCurrent,
  visitIncompleteAt,
} from "@/lib/appointments/visit-window";

const START = "2026-12-12T00:00:00.000Z";

describe("visit window", () => {
  it("keeps a visit current through its duration and 10 minute leeway", () => {
    expect(visitIncompleteAt(START, 30)?.toISOString()).toBe("2026-12-12T00:40:00.000Z");
    expect(isVisitStillCurrent(START, 30, new Date("2026-12-12T00:40:00.000Z"))).toBe(true);
    expect(isVisitStillCurrent(START, 30, new Date("2026-12-12T00:40:00.001Z"))).toBe(false);
  });

  it("treats an unmarked open visit as incomplete only after the leeway", () => {
    const duringLeeway = new Date("2026-12-12T00:39:00.000Z");
    const afterLeeway = new Date("2026-12-12T00:41:00.000Z");
    expect(isBookingIncomplete("BOOKING_CONFIRMED", START, 30, duringLeeway)).toBe(false);
    expect(isBookingIncomplete("BOOKING_CONFIRMED", START, 30, afterLeeway)).toBe(true);
    expect(isAppointmentIncomplete("SCHEDULED", START, 30, afterLeeway)).toBe(true);
    expect(isAppointmentIncomplete("CONFIRMED", START, 30, afterLeeway)).toBe(true);
  });

  it("does not treat a closed visit as incomplete", () => {
    const afterLeeway = new Date("2026-12-12T00:41:00.000Z");
    expect(isBookingIncomplete("BOOKING_COMPLETED", START, 30, afterLeeway)).toBe(false);
    expect(isBookingIncomplete("BOOKING_CANCELLED", START, 30, afterLeeway)).toBe(false);
    expect(isAppointmentIncomplete("COMPLETED", START, 30, afterLeeway)).toBe(false);
    expect(isAppointmentIncomplete("NO_SHOW", START, 30, afterLeeway)).toBe(false);
  });

  it("uses the rebook message and derived reminder ids", () => {
    expect(INCOMPLETE_REBOOK_MESSAGE).toBe(
      "Send a message to your care team to rebook your appointment"
    );
    expect(isDerivedIncompleteReminderId("inc_bk_abc")).toBe(true);
    expect(isDerivedIncompleteReminderId("reminder-1")).toBe(false);
  });
});
