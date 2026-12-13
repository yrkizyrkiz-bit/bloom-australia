"use client";

import { useEffect } from "react";
import { inviteCodeFromSearch, inviteCookieString } from "@/lib/portal/referral";

/**
 * Invisible. When someone arrives through a member's personal link
 * (`?invite=CODE`), remember the code on this device so it can be matched to
 * the account they go on to create. Does nothing on any other visit.
 */
export function InviteCapture() {
  useEffect(() => {
    const code = inviteCodeFromSearch(window.location.search);
    if (!code) return;
    try {
      document.cookie = inviteCookieString(code, window.location.protocol === "https:");
    } catch {
      // Cookies are blocked: the visit still works, the referral just is not counted.
    }
  }, []);

  return null;
}
