"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useApi } from "@/hooks/useApi";
import { ValdReports } from "@/components/vald/ValdReports";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { ValdReportView } from "@/lib/vald/service";

/** Reports, VALD report: the published strength, power and balance report. */
export function ValdMemberReport() {
  const { data, error, isLoading } = useApi<{ reports: ValdReportView[] }>("/api/portal/vald");
  const reports = data?.reports ?? [];

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading your VALD report…</p>;
  }
  if (error) {
    return (
      <p className="text-sm text-muted-foreground">Your VALD report could not be loaded. Refresh and try again.</p>
    );
  }
  if (reports.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-3 py-8 text-center">
          <p className="text-sm text-muted-foreground">No VALD report is on file yet.</p>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={MEMBER_ROUTES.vald}>Open VALD</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl text-foreground">VALD report</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Strength, power and balance from your published testing session.
          </p>
        </div>
        <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
          <Link href={MEMBER_ROUTES.vald}>Open VALD</Link>
        </Button>
      </div>
      <ValdReports
        reports={reports}
        fileHref={(report, index) => `/api/portal/vald/${encodeURIComponent(report.id)}/files/${index}`}
      />
    </div>
  );
}
