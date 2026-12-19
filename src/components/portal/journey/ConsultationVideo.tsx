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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      const data = (await response.json()) as { meetUrl?: string; error?: string };
      if (!response.ok || !data.meetUrl) {
        popup?.close();
        setError(data.error || "The consultation is not open yet");
        return;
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
      <button type="button" onClick={() => void join()} disabled={busy} className="font-medium underline">
        {busy ? "Opening" : "Join consultation"}
      </button>
      {error ? <span className="block text-xs">{error}</span> : null}
    </span>
  );
}
