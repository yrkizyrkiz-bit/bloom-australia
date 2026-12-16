import { describe, expect, it } from "vitest";
import { consultationAttendees } from "@/lib/google-calendar";

describe("consultation attendees", () => {
  it("invites the assigned doctor and keeps them accepted", () => {
    expect(consultationAttendees([], "Doctor@Clinic.example")).toEqual([
      { email: "doctor@clinic.example", responseStatus: "accepted" },
    ]);
  });

  it("does not add a second copy of an email already on the event", () => {
    expect(
      consultationAttendees(
        [{ email: "doctor@clinic.example", responseStatus: "needsAction" }],
        "doctor@clinic.example"
      )
    ).toEqual([{ email: "doctor@clinic.example", responseStatus: "accepted" }]);
  });

  it("leaves the guest list alone when no doctor email is known", () => {
    expect(consultationAttendees([{ email: "kept@clinic.example" }], null)).toEqual([
      { email: "kept@clinic.example", responseStatus: "needsAction" },
    ]);
  });
});
