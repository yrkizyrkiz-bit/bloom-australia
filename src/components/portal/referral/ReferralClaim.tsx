"use client";

import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { clearInviteCookieString, readInviteCookie } from "@/lib/portal/referral";

/**
 * Invisible. When a signed-in member's browser is carrying a friend's invite
 * code, tell the server once and then drop the code. A failed request keeps
 * the code so the next visit can try again.
 */
export function ReferralClaim() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    const code = readInviteCookie(document.cookie);
    if (!code) return;

    const controller = new AbortController();
    fetch("/api/portal/referral/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      signal: controller.signal,
    })
      .then((response) => {
        if (response.ok) {
          document.cookie = clearInviteCookieString(window.location.protocol === "https:");
        }
      })
      .catch(() => {
        // Offline or interrupted: leave the code for next time.
      });
    return () => controller.abort();
  }, [userId]);

  return null;
}
