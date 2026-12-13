"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  parseMarkerHistories,
  type MarkerHistories,
  type MarkerHistoryPoint,
} from "@/lib/portal/marker-history";

/** Re-check with the server when a page mounts and the copy is older than this. */
const STALE_AFTER_MS = 60_000;

type MarkerHistoryState = {
  histories: MarkerHistories | null;
  /** True until the first answer arrives. Background refreshes do not set it. */
  isLoading: boolean;
  error: string | null;
  ensureLoaded: () => void;
  refetch: () => Promise<void>;
};

const MarkerHistoryContext = createContext<MarkerHistoryState | null>(null);

/**
 * Holds every biomarker's history for the portal session, so the sparkline
 * on a card and the chart in its detail panel are drawn from the same
 * points, and opening a second marker does not ask the server again.
 */
export function MarkerHistoryProvider({ children }: { children: ReactNode }) {
  const [histories, setHistories] = useState<MarkerHistories | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const loadedAt = useRef<number | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback((): Promise<void> => {
    if (inflight.current) return inflight.current;

    const run = async () => {
      try {
        const response = await fetch("/api/portal/marker-history", { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`Could not load your result history (${response.status})`);
        }
        const payload = (await response.json()) as { histories?: unknown };
        const parsed = parseMarkerHistories(payload.histories);
        if (!parsed) {
          throw new Error("Your result history came back in an unexpected format");
        }
        if (!mounted.current) return;
        setHistories(parsed);
        setError(null);
        loadedAt.current = Date.now();
      } catch (err) {
        if (!mounted.current) return;
        // Keep the last good history on screen; a failed refresh is not a reason to drop it.
        setError(err instanceof Error ? err.message : "Could not load your result history");
      } finally {
        if (mounted.current) setIsLoading(false);
      }
    };

    inflight.current = run().finally(() => {
      inflight.current = null;
    });
    return inflight.current;
  }, []);

  const ensureLoaded = useCallback(() => {
    const fresh = loadedAt.current !== null && Date.now() - loadedAt.current < STALE_AFTER_MS;
    if (fresh) return;
    void load();
  }, [load]);

  const value = useMemo<MarkerHistoryState>(
    () => ({ histories, isLoading, error, ensureLoaded, refetch: load }),
    [histories, isLoading, error, ensureLoaded, load]
  );

  return <MarkerHistoryContext.Provider value={value}>{children}</MarkerHistoryContext.Provider>;
}

const noop = () => {};
const noopAsync = async () => {};

/**
 * Every marker's history. Outside the member portal (public previews, for
 * example) there is no provider, and this reports "nothing to show" rather
 * than failing, so shared cards can be used anywhere.
 */
export function useMarkerHistories() {
  const context = useContext(MarkerHistoryContext);
  const ensureLoaded = context?.ensureLoaded ?? noop;

  useEffect(() => {
    ensureLoaded();
  }, [ensureLoaded]);

  return {
    available: context !== null,
    histories: context?.histories ?? null,
    isLoading: context ? context.isLoading : false,
    error: context?.error ?? null,
    refetch: context?.refetch ?? noopAsync,
  };
}

const NO_POINTS: MarkerHistoryPoint[] = [];

/** One marker's history, oldest first. Empty until loaded or when it has none. */
export function useMarkerHistory(biomarkerId: string | null | undefined) {
  const { available, histories, isLoading, error, refetch } = useMarkerHistories();
  const points = (biomarkerId && histories?.[biomarkerId]) || NO_POINTS;
  return { available, points, isLoading, error, refetch, loaded: histories !== null };
}
