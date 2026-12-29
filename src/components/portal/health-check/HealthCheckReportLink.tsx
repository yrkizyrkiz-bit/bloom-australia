"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { HealthCheckRecordStatus } from "@/lib/health-check/fulfilment-shared";

/** Links a report back to the Health Check cycle on the health journey. */
export function HealthCheckReportLink({
  dateKey = null,
  recordHref = null,
  resultsHref = null,
}: {
  dateKey?: string | null;
  recordHref?: string | null;
  resultsHref?: string | null;
}) {
  const [href, setHref] = useState<string | null>(recordHref);
  const [results, setResults] = useState<string | null>(resultsHref);

  useEffect(() => {
    if (recordHref) {
      setHref(recordHref);
      setResults(resultsHref);
      return;
    }
    let cancelled = false;
    const query = dateKey ? `?date=${encodeURIComponent(dateKey)}` : "";
    const url = dateKey ? `/api/portal/health-check/by-date${query}` : "/api/portal/health-check/fulfilment";
    fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as {
          record?: { recordHref?: string; resultsHref?: string | null } | null;
          status?: HealthCheckRecordStatus;
        };
        if (cancelled) return;
        const record = body.record ?? body.status?.record ?? null;
        setHref(record?.recordHref ?? null);
        setResults(record?.resultsHref ?? body.status?.resultsHref ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setHref(null);
          setResults(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dateKey, recordHref, resultsHref]);

  if (!href) return null;

  return (
    <p className="text-sm text-muted-foreground">
      Linked to your Health Check.{" "}
      <Link href={href} className="font-medium text-foreground underline underline-offset-2">
        Health Check record
      </Link>
      {results ? (
        <>
          {" · "}
          <Link href={results} className="font-medium text-foreground underline underline-offset-2">
            View results from this test
          </Link>
        </>
      ) : null}
    </p>
  );
}
