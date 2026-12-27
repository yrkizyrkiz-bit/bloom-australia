import type { Handler } from "@netlify/functions";

/** Every 15 minutes: night-before and hour-ahead DEXA / VO2 reminders. */
export const handler: Handler = async () => {
  const base = (process.env.URL || process.env.DEPLOY_PRIME_URL || "https://sanative.com.au").replace(
    /\/$/,
    ""
  );
  const secret = process.env.CRON_SECRET;
  const response = await fetch(`${base}/api/cron/clinic-visit-reminders`, {
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
  });
  return {
    statusCode: response.status,
    body: await response.text(),
  };
};
