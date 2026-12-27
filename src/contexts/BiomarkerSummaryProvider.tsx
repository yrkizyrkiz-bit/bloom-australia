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
  BIOMARKER_SUMMARY_VERSION,
  type BiomarkerSummary,
} from "@/lib/biomarkers/status";

/** Re-check with the server when a page mounts and the copy is older than this. */
const STALE_AFTER_MS = 60_000;

type BiomarkerSummaryState = {
  summary: BiomarkerSummary | null;
  /** True until the first answer arrives. Background refreshes do not set it. */
  isLoading: boolean;
  error: string | null;
  /** Called by the hook; loads once, then only when stale. */
  ensureLoaded: () => void;
  refetch: () => Promise<void>;
  /** Home already computed this summary; skip a second fetch. */
  seedSummary: (summary: BiomarkerSummary) => void;
};

const BiomarkerSummaryContext = createContext<BiomarkerSummaryState | null>(null);

function isSummary(value: unknown): value is BiomarkerSummary {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<BiomarkerSummary>;
  return (
    candidate.version === BIOMARKER_SUMMARY_VERSION &&
    typeof candidate.counts === "object" &&
    candidate.counts !== null &&
    Array.isArray(candidate.categories) &&
    typeof candidate.markers === "object" &&
    candidate.markers !== null
  );
}

/**
 * Holds the member's biomarker summary for the whole portal session, so
 * every page shows the same numbers and moving between pages does not
 * refetch them.
 */
export function BiomarkerSummaryProvider({ children }: { children: ReactNode }) {
  const [summary, setSummary] = useState<BiomarkerSummary | null>(null);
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
        const response = await fetch("/api/biomarkers/summary", { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`Could not load your results (${response.status})`);
        }
        const payload = (await response.json()) as { summary?: unknown };
        if (!isSummary(payload.summary)) {
          throw new Error("Your results came back in an unexpected format");
        }
        if (!mounted.current) return;
        setSummary(payload.summary);
        setError(null);
        loadedAt.current = Date.now();
      } catch (err) {
        if (!mounted.current) return;
        // Keep showing the last good numbers; surface the error alongside them.
        setError(err instanceof Error ? err.message : "Could not load your results");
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

  const seedSummary = useCallback((next: BiomarkerSummary) => {
    if (!isSummary(next)) return;
    setSummary(next);
    setError(null);
    setIsLoading(false);
    loadedAt.current = Date.now();
  }, []);

  const value = useMemo<BiomarkerSummaryState>(
    () => ({ summary, isLoading, error, ensureLoaded, refetch: load, seedSummary }),
    [summary, isLoading, error, ensureLoaded, load, seedSummary]
  );

  return (
    <BiomarkerSummaryContext.Provider value={value}>{children}</BiomarkerSummaryContext.Provider>
  );
}

/**
 * The member's biomarker numbers. Read counts and statuses from here; do not
 * recount results in a page.
 */
export function useBiomarkerSummary() {
  const context = useContext(BiomarkerSummaryContext);
  if (!context) {
    throw new Error("useBiomarkerSummary must be used within BiomarkerSummaryProvider");
  }
  const { ensureLoaded, summary, isLoading, error, refetch } = context;

  useEffect(() => {
    ensureLoaded();
  }, [ensureLoaded]);

  return { summary, isLoading, error, refetch };
}

/** Put a summary Home already loaded into the shared store, without fetching. */
export function useSeedBiomarkerSummary() {
  const context = useContext(BiomarkerSummaryContext);
  if (!context) {
    throw new Error("useSeedBiomarkerSummary must be used within BiomarkerSummaryProvider");
  }
  return context.seedSummary;
}
