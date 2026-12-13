/**
 * Consent for connecting a device.
 *
 * Device readings are health information and they pass through an overseas
 * service, so nothing is connected until the member has said yes to exactly
 * that. Saying yes and withdrawing are both written to the consent record;
 * whichever is most recent is the member's current choice.
 */

export const WEARABLES_CONSENT_TYPE = "WEARABLES_DATA";
export const WEARABLES_WITHDRAWAL_TYPE = "WEARABLES_DATA_WITHDRAWN";
/** Bump when the wording below changes, so everyone is asked again. */
export const WEARABLES_CONSENT_VERSION = "2026-12-12";
export const WEARABLES_CONSENT_SOURCE = "/dashboard/wearables";

export const WEARABLES_CONSENT_LABEL =
  "I agree to Sanative collecting my steps, resting heart rate and sleep from the devices I connect, using a device-connection service that receives my device readings and processes them outside Australia.";

export const WEARABLES_CONSENT_POINTS: readonly string[] = [
  "Sanative reads three things: daily steps, resting heart rate and sleep. Your device brand may send the connection service other readings too, such as workouts. Sanative does not read those.",
  "Readings come through Junction, a device-connection service based overseas, which handles them on our behalf. Sanative gives it a reference number for you, not your name, email or anything else from your Sanative file.",
  "You can disconnect a device or withdraw this consent here at any time. Withdrawing disconnects every device straight away and closes your account with the connection service.",
  "Wearable readings are a guide to your habits. They are not medical-grade measurements and are not used to diagnose anything.",
];

export interface ConsentEvent {
  consentType: string;
  consentVersion: string;
  acceptedAt: Date | string;
}

/** True when the member's most recent choice is a yes to the current wording. */
export function hasActiveWearablesConsent(events: readonly ConsentEvent[]): boolean {
  const relevant = events
    .filter(
      (event) =>
        event.consentType === WEARABLES_CONSENT_TYPE ||
        event.consentType === WEARABLES_WITHDRAWAL_TYPE
    )
    .map((event) => ({ ...event, at: new Date(event.acceptedAt).getTime() }))
    .filter((event) => Number.isFinite(event.at))
    .sort((a, b) => b.at - a.at);

  const latest = relevant[0];
  if (!latest) return false;
  return (
    latest.consentType === WEARABLES_CONSENT_TYPE &&
    latest.consentVersion === WEARABLES_CONSENT_VERSION
  );
}
