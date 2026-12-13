/**
 * Clinical review of George's prompts and guardrails.
 *
 * The live chat prompt says George is not a clinician, must not diagnose or
 * prescribe, and must send emergencies to 000. That wording was written by
 * engineering. No clinician has signed it, and there is no approved prompt
 * version on file.
 *
 * Full-screen chat that cites a member's own results stays off until a
 * clinician reviews the prompt and this is set to true. That is a clinical
 * decision, not an engineering one.
 */
export const GEORGE_GUARDRAILS_CLINICALLY_REVIEWED = false;

export function citedResultChatEnabled(): boolean {
  return GEORGE_GUARDRAILS_CLINICALLY_REVIEWED;
}
