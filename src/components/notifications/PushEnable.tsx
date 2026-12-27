"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BellRing, BellOff, Loader2 } from "lucide-react";
import { pushBlockedHelp } from "@/lib/notifications/push-blocked-help";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

type Status = "loading" | "unsupported" | "unconfigured" | "denied" | "off" | "on";

type PushEnableProps = {
  className?: string;
  /** staff = dark admin nav; member = portal / settings */
  variant?: "staff" | "member";
  /** Show the Push on / Enable push label (default true on lg for staff, always for member). */
  showLabel?: boolean;
};

/**
 * Opt in to browser / iOS home-screen PWA push for this signed-in user.
 */
export function PushEnable({
  className,
  variant = "member",
  showLabel,
}: PushEnableProps) {
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);
  const labelVisible = showLabel ?? variant === "member";

  const refresh = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setStatus("unsupported");
      return;
    }

    try {
      const keyRes = await fetch("/api/push/vapid-public-key");
      if (keyRes.status === 503) {
        setStatus("unconfigured");
        return;
      }
      if (!keyRes.ok) {
        setStatus("unsupported");
        return;
      }

      if (Notification.permission === "denied") {
        setStatus("denied");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      setStatus(existing ? "on" : "off");
    } catch {
      setStatus("unsupported");
    }
  }, []);

  useEffect(() => {
    refresh();
    const onReturn = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [refresh]);

  const enable = async () => {
    setBusy(true);
    try {
      const keyRes = await fetch("/api/push/vapid-public-key");
      if (!keyRes.ok) {
        setStatus("unconfigured");
        return;
      }
      const { publicKey } = (await keyRes.json()) as { publicKey?: string };
      if (!publicKey) {
        setStatus("unconfigured");
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        if (permission === "denied") toast.message(pushBlockedHelp());
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        });
      }

      const json = subscription.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
          userAgent: navigator.userAgent,
        }),
      });
      if (!res.ok) throw new Error("subscribe failed");
      setStatus("on");
    } catch (error) {
      console.error("[PushEnable]", error);
      setStatus("off");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setStatus("off");
    } catch (error) {
      console.error("[PushEnable] disable", error);
    } finally {
      setBusy(false);
    }
  };

  const retryBlocked = async () => {
    if (Notification.permission === "granted") {
      await enable();
      return;
    }
    if (Notification.permission === "default") {
      await enable();
      return;
    }
    toast.message(pushBlockedHelp());
  };

  if (status === "loading" || status === "unsupported" || status === "unconfigured") {
    return null;
  }

  const buttonClass =
    variant === "staff"
      ? "gap-1.5 text-slate-300 hover:text-white hover:bg-slate-800"
      : "gap-1.5 text-[#5c7a52] hover:text-[#34412f] hover:bg-[#e6ebe3]/50 rounded-xl";

  const blocked = status === "denied";
  const label = status === "on" ? "Push on" : blocked ? "Push blocked" : "Enable push";

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={busy}
      onClick={() => (status === "on" ? disable() : blocked ? retryBlocked() : enable())}
      className={`${buttonClass} ${className || ""}`}
      title={
        status === "on"
          ? "Disable push alerts on this device"
          : blocked
            ? "Notification permission blocked in browser settings"
            : "Enable push alerts on this device (iOS: add to Home Screen first)"
      }
    >
      {busy ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : status === "on" ? (
        <BellRing className={`w-4 h-4 ${variant === "staff" ? "text-emerald-400" : "text-[#1D9E75]"}`} />
      ) : (
        <BellOff className="w-4 h-4" />
      )}
      {labelVisible && (
        <span className={variant === "staff" ? "hidden lg:inline text-xs" : "text-xs sm:text-sm"}>
          {label}
        </span>
      )}
    </Button>
  );
}
