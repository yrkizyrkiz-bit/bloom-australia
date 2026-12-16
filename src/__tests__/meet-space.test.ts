import { describe, expect, it } from "vitest";
import { meetingCodeFromUrl, openMeetPatch, personMeetName } from "@/lib/telehealth/meet-space";

describe("open Meet settings", () => {
  it("reads a Meet code from the join link", () => {
    expect(meetingCodeFromUrl("https://meet.google.com/abc-defg-hij")).toBe("abc-defg-hij");
    expect(meetingCodeFromUrl("https://meet.google.com/lookup/abc-defg-hij?hs=122")).toBe("abc-defg-hij");
    expect(meetingCodeFromUrl("https://example.com/abc-defg-hij")).toBeNull();
  });

  it("opens the link and arms automatic recording", () => {
    expect(openMeetPatch(true)).toEqual({
      config: {
        accessType: "OPEN",
        entryPointAccess: "ALL",
        artifactConfig: {
          recordingConfig: { autoRecordingGeneration: "ON" },
        },
      },
    });
  });

  it("leaves recording off when the member has not agreed", () => {
    expect(openMeetPatch(false).config.artifactConfig.recordingConfig.autoRecordingGeneration).toBe("OFF");
  });

  it("uses the portal name the person should paste into Meet", () => {
    expect(personMeetName({ firstName: "Phil", lastName: "Example" }, "doctor")).toBe("Dr. Phil Example");
    expect(personMeetName({ firstName: "Dr. Phil", lastName: "Example" }, "doctor")).toBe("Dr. Phil Example");
    expect(personMeetName({ firstName: "George", lastName: "Example" }, "member")).toBe("George Example");
  });
});
