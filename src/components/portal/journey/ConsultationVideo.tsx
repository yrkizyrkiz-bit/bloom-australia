"use client";

import { useState } from "react";

/** Join is available only after the doctor has started the consultation. */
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
  if (!video) return null;
  if (video === "waiting") {
    return <p className={className}>Your doctor will admit you</p>;
  }
  async function join() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/portal/consultations/meet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId }),
      });
      const data = (await response.json()) as { meetUrl?: string; error?: string };
      if (!response.ok || !data.meetUrl) {
        setError(data.error || "The consultation is not open yet");
        return;
      }
      window.open(data.meetUrl, "_blank", "noopener,noreferrer");
      setOpen(false);
    } catch {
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
            Be in a private place. Your doctor will confirm who you are and where you are, then admit you.
            They will ask before a recording starts. If this is an emergency, call 000.
          </span>
          <button type="button" onClick={() => void join()} disabled={busy} className="font-medium underline">
            {busy ? "Opening" : "Enter waiting room"}
          </button>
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
