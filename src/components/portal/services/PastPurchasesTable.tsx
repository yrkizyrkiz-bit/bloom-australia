"use client";

import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import type { PastPurchaseRow } from "@/lib/portal/past-purchases";

function formatPurchaseDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** Completed service purchases, each linked to the matching Timeline item. */
export function PastPurchasesTable() {
  const { data } = useApi<{ purchases: PastPurchaseRow[] }>("/api/portal/services/purchases");
  const purchases = data?.purchases ?? [];
  if (purchases.length === 0) return null;

  return (
    <section aria-labelledby="past-purchases-heading" className="mt-10">
      <h2 id="past-purchases-heading" className="font-serif text-xl text-[#2c3628] sm:text-2xl">
        Past purchases
      </h2>
      <p className="mt-1 text-sm text-[#5c7a52]">Finished services stay on your health journey.</p>
      <div className="mt-4 overflow-x-auto rounded-[20px] border border-border bg-card">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Service</th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {purchases.map((row) => (
              <tr key={row.id} className="border-b border-border last:border-0">
                <td className="px-4 py-3 font-medium text-foreground">{row.serviceName}</td>
                <td className="px-4 py-3 text-muted-foreground">{formatPurchaseDate(row.date)}</td>
                <td className="px-4 py-3 text-foreground">{row.status}</td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={row.timelineHref}
                    className="font-medium text-primary underline-offset-2 hover:underline"
                  >
                    View on Health Journey
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
