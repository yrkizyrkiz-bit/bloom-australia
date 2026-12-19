"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WholeHealthMemberView } from "@/lib/whole-health/types";

const POLL_MS = 5000;
/** George can take a few minutes, and a correction pass doubles it. */
const POLL_MAX_MS = 10 * 60 * 1000;

function isView(value: unknown): value is WholeHealthMemberView {
  return Boolean(
    value &&
      typeof value === "object" &&
      "facts" in value &&
      typeof (value as { facts?: { metrics?: unknown } }).facts?.metrics === "object"
  );
}

/**
 * Load the member's Whole health report, ask George to write one, and wait for it.
 * While George is writing, the report is checked every few seconds until it is done or fails.
 */
export function useWholeHealthReport() {
  const [view, setView] = useState<WholeHealthMemberView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [waitError, setWaitError] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/whole-health-report", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!alive.current) return null;
      if (!res.ok || !isView(data)) {
        throw new Error((data && typeof data.error === "string" && data.error) || "Your report could not be loaded");
      }
      setView(data);
      setLoadError(null);
      return data;
    } catch (error) {
      if (alive.current) setLoadError(error instanceof Error ? error.message : "Your report could not be loaded");
      return null;
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const generating = starting || Boolean(view?.generating);

  useEffect(() => {
    if (!view?.generating || starting) return;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const tick = async () => {
      const next = await load();
      if (cancelled || !next?.generating) return;
      if (Date.now() - started > POLL_MAX_MS) {
        setWaitError("George is still working. Come back to this page in a few minutes.");
        return;
      }
      timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [view?.generating, starting, load]);

  const generate = useCallback(async () => {
    setStarting(true);
    setWaitError(null);
    try {
      const res = await fetch("/api/whole-health-report", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!alive.current) return;
      if (isView(data)) {
        setView(data);
      } else {
        throw new Error((data && typeof data.error === "string" && data.error) || "Your report could not be started");
      }
    } catch (error) {
      if (alive.current) {
        setWaitError(error instanceof Error ? error.message : "Your report could not be started");
        void load();
      }
    } finally {
      if (alive.current) setStarting(false);
    }
  }, [load]);

  return {
    view,
    loading,
    loadError,
    generating: generating && !waitError,
    error: waitError || view?.generationError || null,
    generate,
    reload: load,
  };
}
