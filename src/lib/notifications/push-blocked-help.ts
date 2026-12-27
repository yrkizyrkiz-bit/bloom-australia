/** Chrome will not ask again after Block. The member has to Allow the site first. */
export function pushBlockedHelp(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  if (/Edg\//.test(userAgent)) {
    return "Edge has blocked notifications. Click the site information icon left of the address, open Site settings, set Notifications to Allow, reload, then click the bell again.";
  }
  if (/Chrome\//.test(userAgent) && !/Edg\//.test(userAgent)) {
    return "Chrome has blocked notifications. Click the site information icon left of the address, open Site settings, set Notifications to Allow, reload, then click the bell again.";
  }
  if (/Safari\//.test(userAgent) && !/Chrome\//.test(userAgent)) {
    return "Safari has blocked notifications. Open Safari Settings, then Websites, then Notifications, set this site to Allow, then click the bell again.";
  }
  return "This browser has blocked notifications. Allow notifications for Sanative in the browser settings, then click the bell again.";
}
