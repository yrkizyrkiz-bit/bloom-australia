"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import type { WholeHealthQueueItem } from "@/lib/whole-health/approval";
import { WholeHealthReviewDialog } from "./WholeHealthReviewDialog";

type DoctorOption = { id: string; firstName: string; lastName: string; email: string };

const STATUS_LABEL: Record<string, string> = {
  pending_approval: "Waiting for review",
  held: "Held for consult",
};

/**
 * Whole health reports waiting for a practitioner. It loads its own list, so it can sit beside
 * the George report queue on any staff page. A doctor sees only the reports assigned to them.
 */
export function WholeHealthReviewQueue({
  search = "",
  onCount,
}: {
  /** Narrow the list by member name or email. */
  search?: string;
  onCount?: (count: number) => void;
}) {
  const { user } = useAuth();
  const [items, setItems] = useState<WholeHealthQueueItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [openUserId, setOpenUserId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/whole-health-reports", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load");
      const data = await res.json();
      const next: WholeHealthQueueItem[] = Array.isArray(data.items) ? data.items : [];
      setItems(next);
      setDoctors(Array.isArray(data.doctors) ? data.doctors : []);
      setFailed(false);
      onCount?.(next.length);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
    // onCount is a setter from the page; leaving it out keeps the list from reloading on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const role = String(user?.role || "");
  const isDoctor = role.toUpperCase() === "DOCTOR";
  const term = search.trim().toLowerCase();
  const shown = term ? items.filter((item) => `${item.memberName} ${item.email}`.toLowerCase().includes(term)) : items;

  return (
    <section className="space-y-3" aria-labelledby="whole-health-queue-title">
      <div>
        <h3 id="whole-health-queue-title" className="text-base font-semibold">
          Whole health reports
        </h3>
        <p className="text-sm text-muted-foreground">
          George&apos;s reading across blood tests, DEXA, VO2 max, strength testing and health background. The member
          sees the writing only after an admin or doctor publishes it from the member profile.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : failed ? (
        <div className="rounded-lg border p-4 text-sm text-muted-foreground">
          The Whole health report queue could not be loaded.{" "}
          <button type="button" className="font-medium text-foreground underline" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          {isDoctor ? "No Whole health reports assigned to you." : "No Whole health reports waiting for approval."}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((item) => (
            <li
              key={item.userId}
              className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-medium">{item.memberName}</p>
                <p className="break-all text-sm text-muted-foreground">{item.email}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>Written {new Date(item.generatedAt).toLocaleDateString("en-AU", { timeZone: "Australia/Sydney" })}</span>
                  <span>{STATUS_LABEL[item.approvalStatus] ?? item.approvalStatus}</span>
                  <span>{item.assignedDoctorName || "Unassigned"}</span>
                  {item.lastEditedByName ? <span>Edited by {item.lastEditedByName}</span> : null}
                  <Badge variant={item.flagCount > 0 ? "destructive" : "secondary"} className="h-5 px-1.5 text-xs">
                    {item.flagCount === 0 ? "Check clean" : `${item.flagCount} to check`}
                  </Badge>
                </div>
                {item.sources.length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">From: {item.sources.join(", ")}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setOpenUserId(item.userId)}>
                  {isDoctor ? "Review / publish" : "Review"}
                </Button>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/admin/crm/customers/${item.userId}`}>Member</Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <WholeHealthReviewDialog
        open={Boolean(openUserId)}
        onOpenChange={(open) => {
          if (!open) setOpenUserId(null);
        }}
        userId={openUserId}
        role={role || "ADMIN"}
        viewerId={user?.id ?? null}
        doctors={doctors}
        onChanged={() => void load()}
      />
    </section>
  );
}
