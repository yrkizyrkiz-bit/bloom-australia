"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useApi } from "@/hooks/useApi";
import { Vo2Tests } from "@/components/vo2/Vo2Tests";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { Vo2TestView } from "@/lib/vo2/service";

/** Reports, VO2 report: the published VO2 max, threshold and zone report. */
export function Vo2MemberReport() {
  const { data, error, isLoading } = useApi<{ tests: Vo2TestView[] }>("/api/portal/vo2");
  const tests = data?.tests ?? [];

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading your VO2 report…</p>;
  }
  if (error) {
    return (
      <p className="text-sm text-muted-foreground">Your VO2 report could not be loaded. Refresh and try again.</p>
    );
  }
  if (tests.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-3 py-8 text-center">
          <p className="text-sm text-muted-foreground">No VO2 max test is on file yet.</p>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={MEMBER_ROUTES.vo2}>Open VO2</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl text-foreground">VO2 report</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            VO2 max, thresholds and training zones from your assessment.
          </p>
        </div>
        <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
          <Link href={MEMBER_ROUTES.vo2}>Open VO2</Link>
        </Button>
      </div>
      <Vo2Tests tests={tests} />
    </div>
  );
}
