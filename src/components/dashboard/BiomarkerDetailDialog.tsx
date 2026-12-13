"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { BiomarkerDefinition, BiomarkerResult, BiomarkerStatus } from "@/types";
import {
  TrendingUp,
  Lightbulb,
  Link2,
  Calendar,
  AlertTriangle,
  CheckCircle,
  MinusCircle,
  Calculator,
  Clock,
  Stethoscope,
  Info,
} from "lucide-react";
import type { BloodPanelBiomarker } from "@/data/bloodPanelConfig";
import { RangeBar } from "@/components/portal/status/RangeBar";
import { StatusBadge } from "@/components/portal/status/StatusBadge";
import { HistoryChart } from "@/components/portal/status/HistoryChart";
import { buildEvaluatedHistory } from "@/lib/biomarkers/history";
import {
  evaluateMarker,
  getMarkerRangeModel,
  memberResultHeadline,
  NOT_TESTED_LABEL,
  STATUS_LABEL,
  statusTextClass,
  URGENCY_LABEL,
  type MemberStatus,
} from "@/lib/biomarkers/status";
import { isDerivedBiomarker } from "@/lib/biomarker-medicare-eligibility";
import { interpretDerivedScore } from "@/lib/derived-biomarker-interpretations";
import { MedicareEligibilityBadge } from "@/components/dashboard/MedicareEligibilityBadge";
import {
  biomarkerCommonName,
  biomarkerResultExplanation,
  relatedBiomarkerLabel,
} from "@/lib/biomarker-patient-copy";

interface BiomarkerDetailDialogProps {
  biomarker: BiomarkerDefinition | null;
  result: BiomarkerResult | null;
  history: BiomarkerResult[];
  gender: "male" | "female";
  panelBiomarker?: BloodPanelBiomarker;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BiomarkerDetailDialog({
  biomarker,
  result,
  history,
  gender,
  panelBiomarker,
  open,
  onOpenChange,
}: BiomarkerDetailDialogProps) {
  if (!biomarker) return null;

  const isDerived = isDerivedBiomarker(biomarker.id);
  const isUntested = !result;

  // Ranges and status come from the single status engine, whoever opened
  // this view, so it always agrees with the card that led here.
  const rangeModel = getMarkerRangeModel(biomarker.id, gender);
  const evaluation = result ? evaluateMarker(biomarker.id, result.value, gender) : null;
  const memberStatus: MemberStatus | null = evaluation?.status ?? null;
  const displayValue = evaluation?.value ?? result?.value ?? null;

  const displayRange = rangeModel?.band
    ? {
        low: rangeModel.band.normalLow,
        optimal_low: rangeModel.band.optimalLow,
        optimal_high: rangeModel.band.optimalHigh,
        high: rangeModel.band.normalHigh,
        unit: rangeModel.unit,
      }
    : biomarker.ranges[gender];
  const rangeSegments = rangeModel?.segments ?? [];

  const getStatusIcon = (status: BiomarkerStatus) => {
    switch (status) {
      case "optimal":
        return CheckCircle;
      case "normal":
        return MinusCircle;
      case "out_of_range":
      case "critical":
        return AlertTriangle;
      default:
        return Info;
    }
  };

  // The older colour and icon helpers above still speak the stored enum.
  const calculatedStatus: BiomarkerStatus =
    memberStatus === "optimal"
      ? "optimal"
      : memberStatus === "out_of_range"
        ? "out_of_range"
        : "normal";
  const badgeLabel = memberStatus ? STATUS_LABEL[memberStatus] : NOT_TESTED_LABEL;
  const headline = memberStatus
    ? memberResultHeadline(biomarker.name, memberStatus, evaluation?.direction ?? null)
    : `About your ${biomarker.name}`;
  const explanation = biomarkerResultExplanation(biomarker, "unknown");
  const commonName = biomarkerCommonName(biomarker);
  const StatusIcon = isUntested ? (isDerived ? Calculator : Clock) : getStatusIcon(calculatedStatus);
  const scoreBand =
    displayValue !== null && Number.isFinite(displayValue)
      ? interpretDerivedScore(biomarker.id, displayValue)
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh]">
        <DialogHeader className="space-y-3">
          <DialogTitle className="sr-only">{biomarker.name}</DialogTitle>
          <div className="flex items-start justify-between gap-3 pr-6">
            <div className="min-w-0">
              <h2 className="text-2xl font-serif font-semibold text-foreground leading-tight">
                {biomarker.name}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">{commonName}</p>
            </div>
            <StatusBadge status={memberStatus} size="md" />
          </div>
        </DialogHeader>

        <ScrollArea className="max-h-[calc(90vh-120px)]">
          <div className="space-y-6 pr-4">
            <div className="flex flex-wrap items-center gap-2">
              <MedicareEligibilityBadge biomarkerId={biomarker.id} />
              {isUntested && (
                <Badge variant="outline" className="text-xs">
                  {isDerived ? "Awaiting calculation" : "Awaiting results"}
                </Badge>
              )}
            </div>

            {/* Hers-style clinician explainer */}
            <div className="flex gap-3 rounded-2xl border border-[#e6ebe3] bg-[#f7faf6] p-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#1D9E75]/15 text-[#1D9E75]">
                <Stethoscope className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <p
                  className={`font-semibold leading-snug ${
                    memberStatus ? statusTextClass(memberStatus) : "text-foreground"
                  }`}
                >
                  {isUntested
                    ? isDerived
                      ? `About your ${biomarker.name}`
                      : `Waiting for your ${biomarker.name} result`
                    : headline}
                </p>
                <p className="text-sm text-muted-foreground leading-relaxed">{explanation}</p>
              </div>
            </div>

            {isUntested ? (
              <div className="bg-muted/50 rounded-xl p-6">
                <p className="text-sm text-muted-foreground mb-4">
                  {isDerived
                    ? "This marker is calculated automatically from your other lab results once the required inputs are available."
                    : "This marker is in your Sanative panel but does not have a result yet. Upload a lab report or order testing to populate it."}
                </p>
                {panelBiomarker?.note && (
                  <p className="text-sm text-foreground/80 mb-4 p-3 rounded-lg bg-background border">
                    {panelBiomarker.note}
                  </p>
                )}
                <p className="text-sm font-medium text-foreground mb-3">Reference ranges</p>
                {rangeSegments.length > 0 && (
                  <div className="space-y-2">
                    <RangeBar segments={rangeSegments} unit={displayRange.unit} size="lg" />
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-emerald-700">
                        Optimal {displayRange.optimal_low} – {displayRange.optimal_high}
                      </span>
                      <span className="mx-1.5">·</span>
                      Unit: {displayRange.unit || "—"}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="rounded-xl border bg-background p-6">
                  <div className="flex items-end justify-between gap-4 mb-5">
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Current result</p>
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`text-4xl font-bold tabular-nums tracking-tight ${
                            memberStatus ? statusTextClass(memberStatus) : "text-foreground"
                          }`}
                        >
                          {(displayValue ?? result.value).toLocaleString(undefined, {
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        <span className="text-base text-muted-foreground">{displayRange.unit}</span>
                      </div>
                    </div>
                    <div
                      className={`flex items-center gap-1.5 text-sm font-medium ${
                        memberStatus ? statusTextClass(memberStatus) : "text-foreground"
                      }`}
                    >
                      <StatusIcon className="h-4 w-4" />
                      {badgeLabel}
                    </div>
                  </div>

                  {evaluation?.urgency === "prompt_review" && (
                    <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                      {URGENCY_LABEL}. If you have not already heard from your care team, please
                      message them.
                    </p>
                  )}

                  {rangeSegments.length > 0 && (
                    <div className="space-y-3">
                      <RangeBar
                        segments={rangeSegments}
                        value={displayValue}
                        status={memberStatus}
                        unit={displayRange.unit}
                        size="lg"
                      />
                      <p className="text-xs text-muted-foreground">
                        <span className="font-medium text-emerald-700">
                          Optimal {displayRange.optimal_low} – {displayRange.optimal_high}{" "}
                          {displayRange.unit}
                        </span>
                        <span className="mx-1.5">·</span>
                        The marker shows where your result sits on the scale.
                      </p>
                    </div>
                  )}

                  {scoreBand && (
                    <div className="mt-4 rounded-lg border border-primary/20 bg-primary/5 p-3">
                      <p className="text-sm font-medium text-foreground">Score: {scoreBand.label}</p>
                      <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
                        {scoreBand.meaning}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center gap-2 mt-4 text-sm text-muted-foreground">
                    <Calendar className="w-4 h-4" />
                    <span>
                      Tested on{" "}
                      {new Date(result.testedAt).toLocaleDateString("en-AU", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                </div>

                {(() => {
                  const rawPoints = [
                    ...history.map((h) => ({ id: h.id, value: h.value, testedAt: h.testedAt })),
                    { id: result.id, value: result.value, testedAt: result.testedAt },
                  ];
                  const evaluatedHistory = buildEvaluatedHistory(biomarker.id, rawPoints, gender);
                  if (evaluatedHistory.length === 0) return null;
                  return (
                    <>
                      <Separator />
                      <div>
                        <h4 className="font-medium flex items-center gap-2 mb-3">
                          <TrendingUp className="w-4 h-4 text-primary" />
                          {evaluatedHistory.length > 1 ? "How this has changed" : "Your baseline"}
                        </h4>
                        <HistoryChart
                          markerName={biomarker.name}
                          unit={displayRange.unit}
                          points={evaluatedHistory}
                          segments={rangeSegments}
                        />
                      </div>
                    </>
                  );
                })()}
              </>
            )}

            {(isUntested || calculatedStatus !== "optimal") && biomarker.improvementTips.length > 0 && (
              <>
                <Separator />
                <div>
                  <h4 className="font-medium flex items-center gap-2 mb-4">
                    <Lightbulb className="w-4 h-4 text-yellow-500" />
                    {isUntested ? "What usually helps" : "What you can do"}
                  </h4>
                  <div className="space-y-3">
                    {biomarker.improvementTips.map((tip, index) => (
                      <div
                        key={index}
                        className="flex items-start gap-3 p-3 rounded-lg bg-yellow-500/5 border border-yellow-500/20"
                      >
                        <div className="w-6 h-6 rounded-full bg-yellow-500/20 flex items-center justify-center flex-shrink-0 text-yellow-700 text-sm font-medium">
                          {index + 1}
                        </div>
                        <p className="text-sm text-foreground">{tip}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {biomarker.relatedBiomarkers.length > 0 && (
              <>
                <Separator />
                <div>
                  <h4 className="font-medium flex items-center gap-2 mb-3">
                    <Link2 className="w-4 h-4 text-primary" />
                    Related markers
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {biomarker.relatedBiomarkers.map((related) => (
                      <Badge key={related} variant="secondary" className="text-xs">
                        {relatedBiomarkerLabel(related)}
                      </Badge>
                    ))}
                  </div>
                </div>
              </>
            )}

            <p className="text-xs text-muted-foreground leading-relaxed">
              Educational only — not a diagnosis. Discuss results with your GP or Sanative care team.
            </p>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
