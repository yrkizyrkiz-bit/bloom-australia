"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WholeHealthMemberView } from "@/lib/whole-health/types";

function isView(value: unknown): value is WholeHealthMemberView {
  return Boolean(
    value &&
      typeof value === "object" &&
      "facts" in value &&
      typeof (value as { facts?: { metrics?: unknown } }).facts?.metrics === "object"
  );
}

/** Load the member's Whole health report. Generation stays with admin and doctor. */
export function useWholeHealthReport() {
  const [view, setView] = useState<WholeHealthMemberView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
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

  return {
    view,
    loading,
    loadError,
    reload: load,
  };
}
