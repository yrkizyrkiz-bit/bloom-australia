/** Hosts the aggregator's hosted connection page may live on. */
const LINK_HOSTS = ["junction.com", "tryvital.io"];

/**
 * True when a hosted connection page address is one we are willing to send a
 * member to: https, and on the aggregator's own domains.
 */
export function isTrustedLinkUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return LINK_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}
