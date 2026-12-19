"use client";

import { useCallback, useEffect, useState } from "react";
import { Dumbbell, FileUp, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ValdReports } from "@/components/vald/ValdReports";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import type { ValdReportView } from "@/lib/vald/service";

interface MemberValdPanelProps {
  userId: string;
  /** Changes when a report is imported elsewhere on the page, so the list reloads. */
  refreshKey: number;
  onImport: () => void;
}

/** The VALD tab on a member's record: their reports, as the member sees them, and the import button. */
export function MemberValdPanel({ userId, refreshKey, onImport }: MemberValdPanelProps) {
  const [reports, setReports] = useState<ValdReportView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch(`/api/admin/vald/${encodeURIComponent(userId)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("load failed");
      const body = (await response.json()) as { reports?: ValdReportView[] };
      setReports(body.reports ?? []);
    } catch {
      setFailed(true);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const remove = async (report: ValdReportView) => {
    if (removing) return;
    const sure = window.confirm(
      `Remove the VALD report from ${dayKeyLabel(report.reportDate)}? The member will no longer see it.`
    );
    if (!sure) return;
    setRemoving(report.id);
    try {
      const response = await fetch(
        `/api/admin/vald/${encodeURIComponent(userId)}/${encodeURIComponent(report.id)}`,
        { method: "DELETE" }
      );
      if (!response.ok) throw new Error("remove failed");
      toast.success("VALD report removed");
      await load();
    } catch {
      toast.error("We could not remove that report");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Dumbbell className="h-5 w-5" />
            VALD
          </CardTitle>
          <CardDescription>
            Strength, power and balance reports, imported from the VALD report PDF. The member sees the
            same report under Health, VALD. They can download the PDF only when the birth date on it
            matched theirs at import.
          </CardDescription>
        </div>
        <Button type="button" onClick={onImport} className="gap-2">
          <FileUp className="h-4 w-4" />
          Import VALD
        </Button>
      </CardHeader>
      <CardContent>
        {failed ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">We could not load this member&apos;s VALD reports.</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        ) : reports === null ? (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Loading VALD reports
          </p>
        ) : reports.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No VALD reports yet. Import one from the report PDF.
          </p>
        ) : (
          <ValdReports
            reports={reports}
            fileHref={(report, index) =>
              `/api/admin/vald/${encodeURIComponent(userId)}/${encodeURIComponent(report.id)}/files/${index}`
            }
            actions={(report) => (
              <Button
                type="button"
                variant="outline"
                className="h-10 gap-2 rounded-full text-red-700 hover:bg-red-50 hover:text-red-800"
                disabled={removing !== null}
                onClick={() => void remove(report)}
              >
                {removing === report.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Trash2 className="h-4 w-4" aria-hidden />
                )}
                Remove report
              </Button>
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}
