export type TelehealthVideoState = "waiting" | "ready";

/** The member may open the meeting only after the doctor has started it. */
export function memberMeetState(input: {
  doctorStartedAt: Date | null;
  meetUrl: string | null;
}): TelehealthVideoState | null {
  if (!input.meetUrl) return null;
  return input.doctorStartedAt ? "ready" : "waiting";
}
