"use client";

import { useState } from "react";

/** Join opens the consultation from the member's Meet your doctor card. */
export function ConsultationVideo({
  bookingId,
  video,
  className,
}: {
  bookingId: string;
  video: "waiting" | "ready" | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedName, setCopiedName] = useState<string | null>(null);
  if (!video) return null;
  if (video === "waiting") {
    return <p className={className}>Your doctor will open the consultation</p>;
  }
  async function join() {
    const popup = window.open("", "_blank");
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/portal/consultations/meet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId }),
      });
      const data = (await response.json()) as { meetUrl?: string; displayName?: string; error?: string };
      if (!response.ok || !data.meetUrl) {
        popup?.close();
        setError(data.error || "The consultation is not open yet");
        return;
      }
      const name = data.displayName?.trim() || "";
      if (name) {
        await navigator.clipboard.writeText(name).catch(() => undefined);
        setCopiedName(name);
      }
      if (popup) {
        popup.opener = null;
        popup.location.replace(data.meetUrl);
      }
    } catch {
      popup?.close();
      setError("The consultation is not open yet");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className={className}>
      {open ? (
        <span className="block space-y-1">
          <span className="block text-xs leading-snug">
            Be in a private place. Your doctor will confirm who you are and where you are.
            Meet will ask for your name, and this button copies it so you can paste it in.
            A recording starts only if you have agreed. If this is an emergency, call 000.
          </span>
          <button type="button" onClick={() => void join()} disabled={busy} className="font-medium underline">
            {busy ? "Opening" : "Open consultation"}
          </button>
          {copiedName ? (
            <span className="block text-xs">Paste this name into Meet: {copiedName}</span>
          ) : null}
          {error ? <span className="block text-xs">{error}</span> : null}
        </span>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="font-medium underline">
          Join consultation
        </button>
      )}
    </span>
  );
}
