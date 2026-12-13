import { prisma } from "@/lib/prisma";
import { createConsentRecord } from "@/lib/legal/consent-record";
import { dateKeyInZone, resolveTimelineTimezone } from "@/lib/portal/timeline";
import { getJunctionConfig } from "./config";
import {
  hasActiveWearablesConsent,
  WEARABLES_CONSENT_LABEL,
  WEARABLES_CONSENT_SOURCE,
  WEARABLES_CONSENT_TYPE,
  WEARABLES_CONSENT_VERSION,
  WEARABLES_WITHDRAWAL_TYPE,
} from "./consent";
import { createJunctionClient, JunctionError, type JunctionClient } from "./junction";
import {
  buildWearableSummary,
  lastDays,
  WEARABLE_DAYS,
  type ConnectedDevice,
  type WearableSummary,
} from "./summary";

export interface WearablesState {
  /** Device connections are switched on for this site. */
  enabled: boolean;
  consented: boolean;
  devices: ConnectedDevice[];
  summary: WearableSummary | null;
  /** The device service could not be reached; what is shown may be incomplete. */
  degraded: boolean;
}

const OFF: WearablesState = {
  enabled: false,
  consented: false,
  devices: [],
  summary: null,
  degraded: false,
};

export function getWearablesClient(): JunctionClient | null {
  const config = getJunctionConfig();
  return config ? createJunctionClient({ config }) : null;
}

export async function memberHasWearablesConsent(userId: string): Promise<boolean> {
  const events = await prisma.consentRecord.findMany({
    where: { userId, consentType: { in: [WEARABLES_CONSENT_TYPE, WEARABLES_WITHDRAWAL_TYPE] } },
    select: { consentType: true, consentVersion: true, acceptedAt: true },
    orderBy: { acceptedAt: "desc" },
    take: 20,
  });
  return hasActiveWearablesConsent(events);
}

export async function recordWearablesConsent(
  userId: string,
  meta: { ipAddress: string | null; userAgent: string | null }
) {
  await createConsentRecord({
    consentType: WEARABLES_CONSENT_TYPE,
    consentVersion: WEARABLES_CONSENT_VERSION,
    sourcePage: WEARABLES_CONSENT_SOURCE,
    userId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    payload: { method: "explicit_checkbox", checkboxLabels: [WEARABLES_CONSENT_LABEL] },
  });
}

/**
 * Withdraw consent: disconnect every device, close the member's account
 * with the device service, then record the withdrawal. If any of that could
 * not be done the withdrawal is still recorded, so nothing more is read, and
 * the caller is told so the care team can finish it.
 */
export async function withdrawWearablesConsent(
  userId: string,
  meta: { ipAddress: string | null; userAgent: string | null }
): Promise<{ allDisconnected: boolean }> {
  let allDisconnected = true;
  const client = getWearablesClient();
  if (client) {
    try {
      const deviceUser = await client.findUser(userId);
      if (deviceUser) {
        const devices = await client.listDevices(deviceUser);
        const results = await Promise.allSettled(
          devices.map((device) => client.disconnectDevice(deviceUser, device.slug))
        );
        allDisconnected = results.every((result) => result.status === "fulfilled");
        // The device service keeps readings while the account exists.
        await client.deleteUser(deviceUser);
      }
    } catch (error) {
      allDisconnected = false;
      logJunctionFailure("withdraw", error);
    }
  }

  await createConsentRecord({
    consentType: WEARABLES_WITHDRAWAL_TYPE,
    consentVersion: WEARABLES_CONSENT_VERSION,
    sourcePage: WEARABLES_CONSENT_SOURCE,
    userId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    payload: { method: "explicit_checkbox", checkboxLabels: [] },
  });
  return { allDisconnected };
}

/** Log a device-service failure without the request, the key or any reading. */
export function logJunctionFailure(step: string, error: unknown) {
  const status = error instanceof JunctionError ? error.status : null;
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`[wearables] ${step} failed${status ? ` (${status})` : ""}: ${message}`);
}

/** Everything the Wearables page shows for one member. */
export async function loadWearablesState(userId: string): Promise<WearablesState> {
  const client = getWearablesClient();
  if (!client) return OFF;

  const consented = await memberHasWearablesConsent(userId);
  if (!consented) return { ...OFF, enabled: true };

  const base: WearablesState = { enabled: true, consented: true, devices: [], summary: null, degraded: false };

  let deviceUser: string | null;
  try {
    deviceUser = await client.findUser(userId);
  } catch (error) {
    logJunctionFailure("find user", error);
    return { ...base, degraded: true };
  }
  if (!deviceUser) return base;

  let devices: ConnectedDevice[];
  try {
    devices = await client.listDevices(deviceUser);
  } catch (error) {
    logJunctionFailure("list devices", error);
    return { ...base, degraded: true };
  }
  if (!devices.some((device) => device.connected)) return { ...base, devices };

  const member = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const endDate = dateKeyInZone(new Date(), resolveTimelineTimezone(member?.timezone));
  const dates = lastDays(endDate, WEARABLE_DAYS);
  const startDate = dates[0] ?? endDate;

  const [activity, sleep] = await Promise.allSettled([
    client.activity(deviceUser, startDate, endDate),
    client.sleep(deviceUser, startDate, endDate),
  ]);
  if (activity.status === "rejected") logJunctionFailure("activity", activity.reason);
  if (sleep.status === "rejected") logJunctionFailure("sleep", sleep.reason);

  return {
    ...base,
    devices,
    summary: buildWearableSummary({
      endDate,
      // Only what the member's linked devices sent; see buildWearableSummary.
      devices: devices.map((device) => device.slug),
      activity: activity.status === "fulfilled" ? activity.value : [],
      sleep: sleep.status === "fulfilled" ? sleep.value : [],
    }),
    degraded: activity.status === "rejected" || sleep.status === "rejected",
  };
}
