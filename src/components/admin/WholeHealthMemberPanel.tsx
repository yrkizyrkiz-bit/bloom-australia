"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import type { WholeHealthStaffView } from "@/lib/whole-health/types";
import { WholeHealthReviewDialog } from "./WholeHealthReviewDialog";

type DoctorOption = { id: string; firstName: string; lastName: string; email: string };

const POLL_MS = 5000;

function canManage(role: string | undefined) {
  const normalized = String(role || "").toUpperCase();
  return normalized === "ADMIN" || normalized === "DOCTOR";
}

function statusLabel(view: WholeHealthStaffView): string {
  if (view.generating) return "George is writing";
  if (view.inReview) return view.report?.approvalStatus === "held" ? "Held for consult" : "Waiting for review";
  if (view.released) return "Published";
  if (view.generationError) return "Could not be written";
  return "Not generated yet";
}

/** Generate, review and publish a member's Whole health report from their profile. */
export function WholeHealthMemberPanel({ userId }: { userId: string }) {
  const { user } = useAuth();
  const role = String(user?.role || "");
  const manage = canManage(role);
  const [view, setView] = useState<WholeHealthStaffView | null>(null);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [reportRes, queueRes] = await Promise.all([
        fetch(`/api/admin/whole-health-reports/${userId}`, { cache: "no-store" }),
        fetch("/api/admin/whole-health-reports", { cache: "no-store" }),
      ]);
      const reportData = await reportRes.json().catch(() => null);
      if (!reportRes.ok) throw new Error(reportData?.error || "Failed to load the Whole health report");
      setView(reportData);
      if (queueRes.ok) {
        const queueData = await queueRes.json().catch(() => ({}));
        setDoctors(Array.isArray(queueData.doctors) ? queueData.doctors : []);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load the Whole health report");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!view?.generating) return;
    const timer = setTimeout(() => void load(), POLL_MS);
    return () => clearTimeout(timer);
  }, [view?.generating, load]);

  const generate = async () => {
    setStarting(true);
    try {
      const res = await fetch(`/api/admin/whole-health-reports/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok && res.status !== 202) {
        throw new Error(data?.error || data?.blockedReason || "The report could not be started");
      }
      setView(data);
      if (data?.generationError) throw new Error(data.generationError);
      if (data?.inReview) toast.success("George has written the report. Review it before publishing.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The report could not be started");
      void load();
    } finally {
      setStarting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-5 w-5" />
          Whole health report
        </CardTitle>
        <CardDescription>
          Ask George to read this member&apos;s results together. The report stays under review until an admin or
          doctor publishes it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : view ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{statusLabel(view)}</Badge>
              {view.report?.assignedDoctorName ? (
                <span className="text-sm text-muted-foreground">{view.report.assignedDoctorName}</span>
              ) : view.report ? (
                <span className="text-sm text-muted-foreground">Unassigned</span>
              ) : null}
              {view.report?.generatedAt ? (
                <span className="text-sm text-muted-foreground">
                  Written {new Date(view.report.generatedAt).toLocaleDateString("en-AU", { timeZone: "Australia/Sydney" })}
                </span>
              ) : null}
            </div>

            {view.generationError && (
              <p className="text-sm text-destructive">{view.generationError}</p>
            )}
            {view.blockedReason && !view.canGenerate && !view.generating && (
              <p className="text-sm text-muted-foreground">{view.blockedReason}</p>
            )}

            <div className="flex flex-wrap gap-2">
              {manage && (
                <Button
                  type="button"
                  onClick={() => void generate()}
                  disabled={starting || view.generating || !view.canGenerate}
                >
                  {starting || view.generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                  {view.generationError ? "Ask George again" : "Ask George to read your results together"}
                </Button>
              )}
              {view.report && (
                <Button type="button" variant="outline" onClick={() => setReviewOpen(true)}>
                  {view.inReview ? (manage ? "Review and publish" : "Review") : "View report"}
                </Button>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">The Whole health report could not be loaded.</p>
        )}
      </CardContent>

      <WholeHealthReviewDialog
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        userId={userId}
        role={role || "ADMIN"}
        viewerId={user?.id ?? null}
        doctors={doctors}
        onChanged={() => void load()}
      />
    </Card>
  );
}
