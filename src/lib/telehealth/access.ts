export type TelehealthVideoState = "waiting" | "ready";

/** The member can open the consultation from Meet your doctor once the link exists. */
export function memberMeetState(input: {
  doctorStartedAt: Date | null;
  meetUrl: string | null;
}): TelehealthVideoState | null {
  if (!input.meetUrl) return null;
  return "ready";
}
