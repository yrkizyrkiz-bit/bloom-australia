export type RescheduleDialogKind = "consult" | "dexa" | "vo2" | "appointment";

/** Which reschedule calendar Booking Details should open. */
export function rescheduleDialogKind(input: {
  source?: "appointment" | "consultation" | string | null;
  type?: string | null;
}): RescheduleDialogKind {
  if (input.source === "consultation" || input.type === "DOCTOR_CONSULT") return "consult";
  if (input.type === "DEXA_SCAN") return "dexa";
  if (input.type === "PHYSICAL_TEST") return "vo2";
  if (input.source === "appointment") return "appointment";
  return "consult";
}
