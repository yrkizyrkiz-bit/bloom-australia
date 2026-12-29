import { describe, expect, it } from "vitest";
import {
  bookingFulfilsPaidDoctorConsult,
  invoicePaysDoctorConsult,
} from "@/lib/portal/consult-fulfilment-shared";

const PAID_AT = "2026-12-29T01:50:28.254Z";

describe("paid Doctor Consult fulfilment", () => {
  it("recognises a Doctor Consult invoice", () => {
    expect(invoicePaysDoctorConsult("Doctor Consult, Nutrition Consult")).toBe(true);
    expect(invoicePaysDoctorConsult("VO2 Max & Physical Assessment")).toBe(false);
  });

  it("does not treat an earlier health-check consult as the paid Doctor Consult", () => {
    expect(
      bookingFulfilsPaidDoctorConsult(
        { createdAt: "2026-12-26T10:54:51.773Z", status: "BOOKING_CONFIRMED" },
        PAID_AT
      )
    ).toBe(false);
  });

  it("does not treat a completed consult booked before payment as fulfilment", () => {
    expect(
      bookingFulfilsPaidDoctorConsult(
        { createdAt: "2026-09-05T01:41:37.562Z", status: "BOOKING_COMPLETED" },
        PAID_AT
      )
    ).toBe(false);
  });

  it("treats a consult booked after payment as fulfilment of the paid Doctor Consult", () => {
    expect(
      bookingFulfilsPaidDoctorConsult(
        { createdAt: "2026-12-29T04:00:00.000Z", status: "BOOKING_CONFIRMED" },
        PAID_AT
      )
    ).toBe(true);
    expect(
      bookingFulfilsPaidDoctorConsult(
        { createdAt: "2026-12-29T04:00:00.000Z", status: "BOOKING_COMPLETED" },
        PAID_AT
      )
    ).toBe(true);
  });

  it("does not treat a cancelled post-payment consult as fulfilment", () => {
    expect(
      bookingFulfilsPaidDoctorConsult(
        { createdAt: "2026-12-29T04:00:00.000Z", status: "BOOKING_CANCELLED" },
        PAID_AT
      )
    ).toBe(false);
  });
});
