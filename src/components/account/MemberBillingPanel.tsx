"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, badgeVariants } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
  CreditCard,
  Calendar,
  Loader2,
  Receipt,
  Sparkles,
  ArrowUpRight,
  AlertTriangle,
  MessageSquare,
} from "lucide-react";
import { formatAud } from "@/lib/membership-display";
import type {
  MemberBillingOverview,
  MemberBillingSummary,
} from "@/lib/billing/member-billing-summary";
import { LIVER_BIOMARKER_INSIGHTS_PRODUCT_SLUG } from "@/lib/membership/checkout-product-select";
import { MEMBER_PROGRAMS_HOME } from "@/lib/portal/member-home";

type InvoiceRow = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  description: string | null;
  issuedAt: string;
  paidAt: string | null;
};

const PROGRAM_SUPPORT_ROUTES: Record<string, string> = {
  weight_management: "/dashboard/weight-management/support",
  hair_loss: "/dashboard/mens-health/hair-loss",
  mens_health_vitality: "/dashboard/mens-health/vitality",
  mens_health_sexual: "/dashboard/mens-health/sexual-health",
  womens_health_sexual: "/dashboard/womens-health",
  womens_health_vitality: "/dashboard/womens-health",
  biological_clock: "/dashboard/biological-age",
  organ_care: "/dashboard/health/organs",
  sanative_membership: "/dashboard/billing",
};

export type MemberBillingPanelData =
  | MemberBillingOverview
  | MemberBillingSummary
  | null;

function normalizeBillingOverview(
  billing: MemberBillingPanelData
): MemberBillingOverview | null {
  if (!billing) return null;
  if ("programs" in billing && Array.isArray(billing.programs)) {
    return billing;
  }
  const summary = billing as MemberBillingSummary;
  if (summary.program === "other") return null;
  return {
    programs: [summary],
    journeyStatus: summary.journeyStatus,
    journeyLabel: summary.journeyLabel,
  };
}

type MemberBillingPanelProps = {
  billing: MemberBillingPanelData;
  invoices?: InvoiceRow[];
  loading?: boolean;
  compact?: boolean;
  showUpgradeRequest?: boolean;
};

function ProgramSubscriptionCard({
  billing,
  compact,
}: {
  billing: MemberBillingSummary;
  compact?: boolean;
}) {
  const isAnnual = billing.billingModel === "annual_subscription";
  const isOneTimePurchase =
    billing.program === LIVER_BIOMARKER_INSIGHTS_PRODUCT_SLUG ||
    billing.recurring.billingInterval === "ONE_TIME";
  const supportHref =
    PROGRAM_SUPPORT_ROUTES[billing.program] || "/dashboard/messages";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{billing.programLabel}</CardTitle>
        <CardDescription>{billing.recurring.label}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border p-4">
            <p className="text-xs text-muted-foreground">Plan</p>
            <p className="font-semibold text-lg">{billing.planLabel}</p>
          </div>
          <div className="rounded-lg border p-4">
            <p className="text-xs text-muted-foreground">Recurring</p>
            <p className="font-semibold text-lg">
              {billing.recurring.amountAud != null
                ? formatAud(billing.recurring.amountAud)
                : "—"}
            </p>
            <p className="text-xs text-muted-foreground">
              {billing.recurring.billingLabel || "Monthly"}
            </p>
          </div>
          <div className="rounded-lg border p-4">
            <p className="text-xs text-muted-foreground">Status</p>
            <Badge variant="outline" className="mt-1 capitalize">
              {billing.recurring.status.replace(/_/g, " ")}
            </Badge>
          </div>
          <div className="rounded-lg border p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Paid till
            </p>
            <p className="font-semibold">
              {billing.recurring.paidTill
                ? new Date(billing.recurring.paidTill).toLocaleDateString("en-AU", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })
                : "—"}
            </p>
          </div>
        </div>

        {!isOneTimePurchase && (
          <div className="rounded-lg border p-4 bg-muted/30">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {isAnnual ? "Annual subscription" : billing.firstMonth.status === "included" ? "First 30 days" : "First month"}
            </p>
            <div className="flex items-center justify-between mt-2">
              <p className="font-medium">
                {billing.firstMonth.status === "included"
                  ? "Included with membership"
                  : billing.firstMonth.amountAud != null
                    ? formatAud(billing.firstMonth.amountAud)
                    : "—"}
              </p>
              <Badge variant="outline">
                {billing.firstMonth.status === "included" ? "included" : billing.firstMonth.status}
              </Badge>
            </div>
          </div>
        )}

        {!compact && (
          <Link href={supportHref}>
            <Button variant="outline" size="sm">
              <MessageSquare className="w-4 h-4 mr-2" />
              Contact care team
            </Button>
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

export function MemberBillingPanel({
  billing,
  invoices = [],
  loading = false,
  compact = false,
  showUpgradeRequest = true,
}: MemberBillingPanelProps) {
  const [portalLoading, setPortalLoading] = useState(false);
  const [upgradeLoading, setUpgradeLoading] = useState(false);
  const [upgradeRequested, setUpgradeRequested] = useState(false);

  const overview = normalizeBillingOverview(billing);
  const programs = overview?.programs ?? [];
  const weightProgram = programs.find((p) => p.program === "weight_management");
  const isPastDue = programs.some((p) => p.recurring.status === "past_due");
  // Legacy Core→Precision upgrade UI is retired; care bills from the Product catalog.
  const canRequestPrecision = false && showUpgradeRequest && !!weightProgram;

  const openPortal = async () => {
    setPortalLoading(true);
    try {
      const res = await fetch("/api/account/billing/portal", { method: "POST" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to open portal");
      }
      const data = await res.json();
      if (data.url) window.location.href = data.url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open payment portal");
    } finally {
      setPortalLoading(false);
    }
  };

  const requestUpgrade = async () => {
    setUpgradeLoading(true);
    try {
      const res = await fetch("/api/account/billing/request-upgrade", {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit request");
      }
      setUpgradeRequested(true);
      toast.success(data.message || "Request sent to your care team");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to submit request");
    } finally {
      setUpgradeLoading(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (programs.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <CreditCard className="w-5 h-5" />
            Billing
          </CardTitle>
          <CardDescription>No program billing on this account yet.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href={MEMBER_PROGRAMS_HOME}>
            <Button variant="outline">Browse programs</Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {isPastDue && (
        <Card className="border-red-200 bg-red-50/50">
          <CardContent className="py-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
            <div className="flex-1">
              <p className="font-medium text-red-800">Payment issue</p>
              <p className="text-sm text-red-700 mt-1">
                Please update your payment method to keep your program active.
              </p>
              <Button
                size="sm"
                className="mt-3"
                onClick={openPortal}
                disabled={portalLoading}
              >
                {portalLoading ? "Opening..." : "Update payment method"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {programs.length === 1 ? "Current subscription" : "Your subscriptions"}
          </h2>
          {programs.length > 1 && (
            <Badge variant="secondary">{programs.length} programs</Badge>
          )}
        </div>
        {programs.map((program) => (
          <ProgramSubscriptionCard
            key={program.program}
            billing={program}
            compact={compact}
          />
        ))}
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap gap-2">
            <Button onClick={openPortal} disabled={portalLoading} variant="default">
              <CreditCard className="w-4 h-4 mr-2" />
              {portalLoading ? "Opening..." : "Manage payment method"}
            </Button>
            {compact && (
              <Link href="/dashboard/billing">
                <Button variant="outline">
                  <Receipt className="w-4 h-4 mr-2" />
                  View full billing
                </Button>
              </Link>
            )}
          </div>
        </CardContent>
      </Card>

      {canRequestPrecision && !compact && weightProgram && (
        <Card className="border-violet-200 bg-gradient-to-br from-violet-50/80 to-white">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-600" />
              Weight Management Care
            </CardTitle>
            <CardDescription>
              Ongoing doctor-led care after your included first 30 days.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid sm:grid-cols-1 gap-3 text-sm">
              <div className="rounded-lg border bg-white p-3">
                <p className="font-medium">{weightProgram.programLabel || "Weight Management"}</p>
                <p className="text-muted-foreground mt-1">Your care program</p>
                <p className="font-semibold mt-2">
                  {formatAud(weightProgram.recurring.amountAud ?? 360)} every 3 months
                </p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Upgrades are reviewed by your care team for clinical suitability. Billing changes apply from your next billing period.
            </p>
            <Button
              onClick={requestUpgrade}
              disabled={upgradeLoading || upgradeRequested}
              variant="secondary"
            >
              {upgradeLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Submitting...
                </>
              ) : upgradeRequested ? (
                "Request submitted"
              ) : (
                <>
                  <ArrowUpRight className="w-4 h-4 mr-2" />
                  Request Precision upgrade
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      )}

      {!compact && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Receipt className="w-5 h-5" />
              Payment history
            </CardTitle>
          </CardHeader>
          <CardContent>
            {invoices.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                No payments recorded yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell>
                        {new Date(inv.paidAt || inv.issuedAt).toLocaleDateString("en-AU", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </TableCell>
                      <TableCell>{inv.description || "Payment"}</TableCell>
                      <TableCell>
                        {inv.status.toUpperCase() === "PAID" ? (
                          <Link
                            href={`/invoices/${inv.id}`}
                            className={badgeVariants({ variant: "outline" })}
                          >
                            Invoice
                          </Link>
                        ) : (
                          <Badge variant="outline">{inv.status}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {formatAud(inv.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
