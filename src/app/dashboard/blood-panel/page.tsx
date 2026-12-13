"use client";

import { useState, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useBiomarkerResults } from "@/hooks/useApi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getBiomarkerById } from "@/data/biomarkers";
import {
  evaluateMarker,
  NOT_TESTED_LABEL,
  STATUS_LABEL,
  URGENCY_LABEL,
  type MemberStatus,
} from "@/lib/biomarkers/status";
import { StatusBadge } from "@/components/portal/status/StatusBadge";
import {
  bloodPanelConfig,
  getEffectiveRange,
  hasGenderSpecificRanges,
  getDisplayRanges,
  type BloodPanelCategoryKey,
  type BloodPanelBiomarker,
  type Gender
} from "@/data/bloodPanelConfig";
import type { BiomarkerResult } from "@/types";
import {
  CheckCircle,
  AlertTriangle,
  AlertCircle,
  Info,
  Loader2,
  Droplet,
  Activity,
  User
} from "lucide-react";
import { OrganPageBackButton } from "@/components/dashboard/OrganPageBackButton";

/**
 * Status for one row, from the single status function the rest of the
 * portal uses. `status` is null when the marker has no result (coverage,
 * not a status).
 */
interface RowStatus {
  status: MemberStatus | null;
  label: string;
  /** The value in the marker's standard unit. */
  value: number | null;
  urgent: boolean;
}

function rowStatusFor(biomarkerId: string, value: number | undefined, gender: Gender): RowStatus {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { status: null, label: NOT_TESTED_LABEL, value: null, urgent: false };
  }
  const evaluation = evaluateMarker(biomarkerId, value, gender);
  return {
    status: evaluation.status,
    label: STATUS_LABEL[evaluation.status],
    value: evaluation.value,
    urgent: evaluation.urgency === "prompt_review",
  };
}

export default function BloodPanelPage() {
  const { user } = useAuth();
  const [activeCategory, setActiveCategory] = useState<string>("all");

  // Get user gender for gender-specific ranges
  const gender: Gender = user?.gender === "female" ? "female" : "male";

  // Fetch real biomarker data from API
  const { data: biomarkerData, isLoading, error } = useBiomarkerResults(undefined, {
    latest: true,
    ensureDerived: true,
  });

  // Transform API data to a lookup map (derived values persisted server-side)
  const biomarkerValues = useMemo(() => {
    const map: Record<string, { value: number; testedAt: string; status: string }> = {};
    if (biomarkerData?.results) {
      for (const r of biomarkerData.results) {
        map[r.biomarkerId] = {
          value: r.value,
          testedAt: r.testedAt,
          status: r.status?.toLowerCase() || "normal",
        };
      }
    }
    return map;
  }, [biomarkerData]);

  // Calculate summary stats (using gender-specific ranges)
  const stats = useMemo(() => {
    let optimal = 0;
    let normal = 0;
    let attention = 0;
    let noData = 0;
    const counted = new Set<string>();

    for (const category of Object.values(bloodPanelConfig)) {
      for (const biomarker of category.biomarkers) {
        // A marker listed in two categories is counted once.
        if (counted.has(biomarker.id)) continue;
        counted.add(biomarker.id);
        const data = biomarkerValues[biomarker.id];
        if (!data) {
          noData++;
          continue;
        }
        const { status } = rowStatusFor(biomarker.id, data.value, gender);
        if (status === "optimal") optimal++;
        else if (status === "suboptimal") normal++;
        else if (status === "out_of_range") attention++;
      }
    }

    const total = optimal + normal + attention;
    return { optimal, normal, attention, noData, total };
  }, [biomarkerValues, gender]);

  // Loading state
  if (isLoading) {
    return (
      <div className="space-y-4">
        <OrganPageBackButton />
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-primary" />
            <p className="text-muted-foreground">Loading blood panel data...</p>
          </div>
        </div>
      </div>
    );
  }

  const categories = activeCategory === "all"
    ? Object.entries(bloodPanelConfig)
    : Object.entries(bloodPanelConfig).filter(([key]) => key === activeCategory);

  // Count total biomarkers
  const totalBiomarkers = Object.values(bloodPanelConfig).reduce(
    (acc, cat) => acc + cat.biomarkers.length, 0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <OrganPageBackButton />
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <Droplet className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-serif text-foreground">
              Full Blood Panel
            </h1>
            <p className="text-muted-foreground text-sm">
              {totalBiomarkers}+ biomarkers across {Object.keys(bloodPanelConfig).length} vital health categories
            </p>
          </div>
        </div>
        {/* Gender indicator */}
        <div className="flex items-center gap-2 px-3 py-1.5 bg-muted/50 rounded-lg">
          <User className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">
            {gender === 'male' ? 'Male' : 'Female'} reference ranges
          </span>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Card>
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Activity className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.total}</p>
                <p className="text-xs text-muted-foreground">Tests Taken</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-green-50/50 border-green-200/50">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-green-500/10 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-green-600">{stats.optimal}</p>
                <p className="text-xs text-muted-foreground">Optimal</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-yellow-50/50 border-yellow-200/50">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-yellow-500/10 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-yellow-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-yellow-600">{stats.normal}</p>
                <p className="text-xs text-muted-foreground">{STATUS_LABEL.suboptimal}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-orange-50/50 border-orange-200/50">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-orange-500/10 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-orange-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-orange-600">{stats.attention}</p>
                <p className="text-xs text-muted-foreground">{STATUS_LABEL.out_of_range}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-gray-50/50 border-gray-200/50">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-gray-500/10 flex items-center justify-center">
                <Info className="w-5 h-5 text-gray-500" />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-500">{stats.noData}</p>
                <p className="text-xs text-muted-foreground">{NOT_TESTED_LABEL}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        <Badge
          variant={activeCategory === "all" ? "default" : "outline"}
          className="cursor-pointer px-3 py-1.5"
          onClick={() => setActiveCategory("all")}
        >
          All Panels
        </Badge>
        {Object.entries(bloodPanelConfig).map(([key, config]) => (
          <Badge
            key={key}
            variant={activeCategory === key ? "default" : "outline"}
            className="cursor-pointer px-3 py-1.5 gap-1"
            onClick={() => setActiveCategory(key)}
            style={activeCategory === key ? { backgroundColor: config.color } : undefined}
          >
            <config.icon className="w-3 h-3" />
            {config.name}
          </Badge>
        ))}
      </div>

      {/* Panel Tables */}
      <div className="space-y-8">
        {categories.map(([key, config]) => {
          const Icon = config.icon;
          const panelBiomarkers = config.biomarkers.map(b => {
            const data = biomarkerValues[b.id];
            return {
              ...b,
              data,
              ranges: getDisplayRanges(b, gender),
              hasGenderRange: hasGenderSpecificRanges(b),
              rowStatus: rowStatusFor(b.id, data?.value, gender),
            };
          });

          const panelOptimal = panelBiomarkers.filter(b => b.rowStatus.status === "optimal").length;
          const panelNormal = panelBiomarkers.filter(b => b.rowStatus.status === "suboptimal").length;
          const panelAttention = panelBiomarkers.filter(b => b.rowStatus.status === "out_of_range").length;

          return (
            <Card key={key}>
              <CardHeader className="pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl ${config.bgColor} flex items-center justify-center`}>
                      <Icon className="w-5 h-5" style={{ color: config.color }} />
                    </div>
                    <div>
                      <CardTitle className="text-lg">{config.name}</CardTitle>
                      <CardDescription>{config.description}</CardDescription>
                    </div>
                  </div>
                  <div className="flex gap-2 text-sm">
                    <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
                      {panelOptimal} Optimal
                    </Badge>
                    <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200">
                      {panelNormal} {STATUS_LABEL.suboptimal}
                    </Badge>
                    {panelAttention > 0 && (
                      <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200">
                        {panelAttention} {STATUS_LABEL.out_of_range}
                      </Badge>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="w-[200px]">Biomarker</TableHead>
                        <TableHead className="text-center">Your Value</TableHead>
                        <TableHead className="text-center">Status</TableHead>
                        <TableHead className="text-center text-green-600">Optimal Range</TableHead>
                        <TableHead className="text-center text-yellow-600">Reference Range</TableHead>
                        <TableHead className="text-center">Unit</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {panelBiomarkers.map((biomarker) => (
                        <TableRow key={biomarker.id} className={biomarker.data ? "" : "opacity-50"}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              {/* Plain name first, lab code second. */}
                              <span className="font-medium">{biomarker.name}</span>
                              {biomarker.shortName && biomarker.shortName !== biomarker.name && (
                                <span className="text-muted-foreground text-sm hidden sm:inline">
                                  {biomarker.shortName}
                                </span>
                              )}
                              {biomarker.hasGenderRange && (
                                <span title={`${gender === 'male' ? 'Male' : 'Female'} specific range`}>
                                  <User className="w-3 h-3 text-purple-500" />
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            {biomarker.data ? (
                              <span className="font-bold text-lg">
                                {biomarker.rowStatus.value ?? biomarker.data.value}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="flex flex-col items-center justify-center gap-1">
                              <StatusBadge status={biomarker.rowStatus.status} />
                              {biomarker.rowStatus.urgent && (
                                <span className="text-[11px] font-medium text-foreground">
                                  {URGENCY_LABEL}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="inline-flex items-center px-2 py-1 rounded bg-green-50 text-green-700 text-sm font-medium">
                              {biomarker.ranges.optimal}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="inline-flex items-center px-2 py-1 rounded bg-yellow-50 text-yellow-700 text-sm">
                              {biomarker.ranges.normal}
                            </div>
                          </TableCell>
                          <TableCell className="text-center text-muted-foreground text-sm">
                            {biomarker.unit}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Legend */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Info className="w-4 h-4 text-muted-foreground" />
            Reference Range Guide (Australian SI Units)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="flex items-start gap-3 p-3 rounded-lg bg-green-50">
              <CheckCircle className="w-5 h-5 text-green-600 mt-0.5" />
              <div>
                <p className="font-medium text-green-700">Optimal</p>
                <p className="text-xs text-green-600">Values in the ideal range for best health outcomes</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-lg bg-yellow-50">
              <AlertTriangle className="w-5 h-5 text-yellow-600 mt-0.5" />
              <div>
                <p className="font-medium text-yellow-700">{STATUS_LABEL.suboptimal}</p>
                <p className="text-xs text-yellow-600">Within the reference range but not optimal</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-lg bg-orange-50">
              <AlertTriangle className="w-5 h-5 text-orange-600 mt-0.5" />
              <div>
                <p className="font-medium text-orange-700">{STATUS_LABEL.out_of_range}</p>
                <p className="text-xs text-orange-600">Outside the reference range</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50">
              <AlertCircle className="w-5 h-5 text-slate-600 mt-0.5" />
              <div>
                <p className="font-medium text-slate-700">{URGENCY_LABEL}</p>
                <p className="text-xs text-slate-600">
                  Shown beside a result that is well outside the range. Talk to your doctor soon.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4 mt-4 pt-4 border-t border-border">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <User className="w-4 h-4 text-purple-500" />
              <span>Indicates gender-specific reference range</span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-3">
            Note: Reference ranges are based on Australian pathology standards (SI units) and may vary by laboratory.
            Hormone ranges for females may vary depending on menstrual cycle phase.
            Always consult with your healthcare provider for interpretation of your results.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
