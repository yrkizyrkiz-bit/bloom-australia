"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import {
  fetchPortalHome,
  readPortalHomeCache,
  type PortalHomePayload,
} from "@/lib/portal/home-client-cache";

/**
 * Home data for the member overview. A login warmup may already have
 * stored the payload; show that copy, then refresh in the background.
 */
export function usePortalHome() {
  const [data, setData] = useState<PortalHomePayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    const cached = readPortalHomeCache();
    if (!cached) return;
    setData(cached);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchPortalHome(true).then((payload) => {
      if (cancelled) return;
      if (payload) {
        setData(payload);
        setError(null);
      } else if (!readPortalHomeCache()) {
        setError("Could not load your results");
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return { data, isLoading, error };
}
