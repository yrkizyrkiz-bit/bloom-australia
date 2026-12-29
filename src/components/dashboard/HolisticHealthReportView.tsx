"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  type HolisticHealthReport,
  type HolisticMarkerItem,
  type HolisticPriorityBand,
  holisticReportShowsPendingOverlay,
} from "@/lib/holistic-health-report-types";
import { buildHolisticActionPlan } from "@/lib/holistic-action-plan";
import { patientFacingMarkerName, combinedTrendStatusLabel, combinedTrendStatusTone, stripAskEducationalGpClosing, stripGpHandoffLanguage, GP_NEXT_CONSULT_COPY, isGpConsultCopy } from "@/lib/holistic-patient-language";
import {
  answerReportAskQuestion,
  buildReportAskItems,
  refreshAskQuestions,
  type ReportAskItem,
} from "@/lib/holistic-report-ask";
import { cn } from "@/lib/utils";
import "@/components/promo/sage-atmosphere.css";
import "@/components/dashboard/holistic-report.css";
import {
  GeorgeReportLoader,
  preloadGeorgeLoaderFrames,
} from "@/components/dashboard/GeorgeReportLoader";
import {
  Sparkles,
  AlertTriangle,
  Brain,
  Loader2,
  TrendingUp,
  TrendingDown,
  Minus,
  CheckCircle2,
  Eye,
  Activity,
  Heart,
  Bean,
  Droplets,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  ClipboardList,
  MessageCircle,
  ArrowUp,
  Plus,
  Check,
  Target,
  type LucideIcon,
} from "lucide-react";

type ReportSection = "priorities" | "organs" | "patterns" | "actions" | "ask";

function DraftPendingWatermarkLabel() {
  return (
    <span
      style={{
        transform: "rotate(-28deg)",
        whiteSpace: "nowrap",
        fontFamily: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
        fontSize: "clamp(1.75rem, 5.5vw, 3.5rem)",
        fontWeight: 600,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        color: "rgba(204, 234, 131, 0.9)",
        textShadow: "0 1px 0 rgba(23, 60, 50, 0.15)",
        userSelect: "none",
      }}
    >
      Draft pending doctor approval
    </span>
  );
}

function DraftPendingWatermark() {
  return (
    <div
      role="status"
      aria-label="Draft pending doctor approval"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 50,
        pointerEvents: "auto",
        cursor: "default",
        background: "rgba(245, 244, 235, 0.45)",
      }}
    >
      <div
        aria-hidden
        style={{
          position: "absolute",
          top: "6.5rem",
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          pointerEvents: "none",
        }}
      >
        <DraftPendingWatermarkLabel />
      </div>
      <div
        aria-hidden
        style={{
          position: "sticky",
          top: "32%",
          display: "flex",
          justifyContent: "center",
          padding: "4.5rem 1rem",
          pointerEvents: "none",
        }}
      >
        <DraftPendingWatermarkLabel />
      </div>
    </div>
  );
}

const SECTION_CARDS: Array<{
  id: ReportSection;
  label: string;
  icon: LucideIcon;
  /** Graded sage greens — deepest → lightest */
  tone: string;
  iconBg: string;
}> = [
  {
    id: "priorities",
    label: "Priorities",
    icon: AlertTriangle,
    tone: "#2f3f28",
    iconBg: "rgba(204, 234, 131, 0.22)",
  },
  {
    id: "organs",
    label: "Organs",
    icon: Heart,
    tone: "#3a4c2c",
    iconBg: "rgba(204, 234, 131, 0.2)",
  },
  {
    id: "patterns",
    label: "Patterns",
    icon: GitBranch,
    tone: "#455734",
    iconBg: "rgba(234, 246, 200, 0.22)",
  },
  {
    id: "actions",
    label: "Actions",
    icon: ClipboardList,
    tone: "#516640",
    iconBg: "rgba(234, 246, 200, 0.25)",
  },
  {
    id: "ask",
    label: "Ask",
    icon: MessageCircle,
    tone: "#5c7a52",
    iconBg: "rgba(245, 244, 235, 0.28)",
  },
];

export function riskBadgeClass(risk: string) {
  switch (risk) {
    case "high":
      return "hhr-risk-high";
    case "elevated":
      return "hhr-risk-elevated";
    case "moderate":
      return "hhr-risk-moderate";
    default:
      return "hhr-risk-low";
  }
}

function bandMeta(band: HolisticPriorityBand) {
  switch (band) {
    case "immediate":
      return {
        label: "Immediate",
        icon: <AlertTriangle className="h-4 w-4" />,
      };
    case "needs_attention":
      return {
        label: "Needs attention",
        icon: <Eye className="h-4 w-4" />,
      };
    case "look_out":
      return {
        label: "Look out",
        icon: <Activity className="h-4 w-4" />,
      };
    default:
      return {
        label: "Looking good",
        icon: <CheckCircle2 className="h-4 w-4" />,
      };
  }
}

function uniqueOrganNotes(organ: {
  riskFactor?: string;
  gaps?: string[];
  highlights: string[];
}) {
  const seen = new Set(
    [organ.riskFactor || ""]
      .map((line) => line.toLowerCase().replace(/\s+/g, " ").trim())
      .filter(Boolean)
  );
  const uniqueGaps: string[] = [];
  for (const gap of organ.gaps || []) {
    const key = gap.toLowerCase().replace(/\s+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueGaps.push(gap);
  }
  const uniqueHighlights: string[] = [];
  for (const line of organ.highlights) {
    const key = line.toLowerCase().replace(/\s+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueHighlights.push(line);
  }
  return { uniqueGaps, uniqueHighlights };
}

function TrendCaption({
  trend,
  status,
  band,
  value,
  previousValue,
}: {
  trend?: string;
  status?: string;
  band?: string;
  value?: number;
  previousValue?: number | null;
}) {
  const input = { trend, status, band, value, previousValue };
  const tone = combinedTrendStatusTone(input);
  const color =
    tone === "alert"
      ? "text-red-600"
      : tone === "watch"
        ? "text-amber-700"
        : tone === "positive"
          ? "text-green-700"
          : "text-[#5c7a52]/70";
  return (
    <span className={cn("inline-flex items-center gap-1 text-[10px] font-medium", color)}>
      <TrendIcon trend={trend} className={color} />
      {combinedTrendStatusLabel(input)}
    </span>
  );
}

function TrendIcon({ trend, className }: { trend?: string; className?: string }) {
  if (trend === "improving") return <TrendingUp className={cn("h-3.5 w-3.5 text-green-700", className)} />;
  if (trend === "worsening" || trend === "declining") {
    return <TrendingDown className={cn("h-3.5 w-3.5 text-amber-700", className)} />;
  }
  if (trend === "stable") return <Minus className={cn("h-3.5 w-3.5 text-[#5c7a52]/70", className)} />;
  return null;
}

function organVisual(id: string) {
  if (id === "liver") {
    return { icon: <Bean className="h-4 w-4" />, color: "#65a30d" };
  }
  if (id === "heart") {
    return { icon: <Heart className="h-4 w-4" />, color: "#ef4444" };
  }
  if (id === "kidney") {
    return { icon: <Droplets className="h-4 w-4" />, color: "#0891b2" };
  }
  if (id === "thyroid") {
    return { icon: <Activity className="h-4 w-4" />, color: "#2563eb" };
  }
  if (id === "hormones") {
    return { icon: <Sparkles className="h-4 w-4" />, color: "#a855f7" };
  }
  if (id === "blood") {
    return { icon: <Droplets className="h-4 w-4" />, color: "#b45309" };
  }
  return { icon: <Activity className="h-4 w-4" />, color: "#5c7a52" };
}

function MarkerList({ items, band }: { items: HolisticMarkerItem[]; band: HolisticPriorityBand }) {
  const meta = bandMeta(band);
  if (!items.length) {
    return (
      <p className="hhr-marker-empty">
        Nothing in “{meta.label}” from your latest panel.
      </p>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <div
          key={`${band}-${item.biomarkerId}`}
          className={cn("hhr-marker-card", `hhr-marker-card--${band}`)}
        >
          <div className="flex items-start gap-2.5">
            <div className={cn("hhr-marker-icon", `hhr-marker-icon--${band}`)}>
              {meta.icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-sm font-medium hhr-ink">
                  {patientFacingMarkerName(item.biomarkerId, item.name)}
                </p>
                <Badge
                  className={cn("text-[10px] px-1.5 py-0", `hhr-badge--${band}`)}
                >
                  {meta.label}
                </Badge>
                <TrendCaption
                  trend={item.trend}
                  status={item.status}
                  band={item.band}
                  value={item.value}
                  previousValue={item.previousValue}
                />
              </div>
              <p className="mt-1 text-xs leading-relaxed hhr-body">{item.plainEnglish}</p>
              <p className="mt-1.5 text-[11px] font-medium hhr-muted">
                {item.value} {item.unit}
                {item.previousValue != null ? ` · was ${item.previousValue}` : ""}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function formatReportDate(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function SoftPanel({
  children,
  className,
  variant = "default",
}: {
  children: ReactNode;
  className?: string;
  variant?: "default" | "hero" | "ask";
}) {
  return (
    <div
      className={cn(
        "hhr-soft-panel",
        variant === "hero" && "hhr-soft-panel--hero",
        variant === "ask" && "hhr-soft-panel--ask",
        className
      )}
    >
      {children}
    </div>
  );
}

function GpConsultNote() {
  return (
    <p className="mt-4 text-center text-xs leading-relaxed hhr-muted">
      {GP_NEXT_CONSULT_COPY}
    </p>
  );
}

function cardCopy(text?: string | null): string {
  const value = stripGpHandoffLanguage(text || "");
  return isGpConsultCopy(value) ? "" : value;
}

function formatAskAnswerText(item: ReportAskItem): string {
  const parts = [stripGpHandoffLanguage(item.intro)];
  for (const bullet of item.bullets.slice(0, 2)) {
    parts.push(`• ${stripGpHandoffLanguage(bullet.title)} — ${stripGpHandoffLanguage(bullet.body)}`);
  }
  if (item.insight) parts.push(stripGpHandoffLanguage(item.insight));
  const closing = stripAskEducationalGpClosing(item.closing);
  if (closing && closing.length < 100) parts.push(stripGpHandoffLanguage(closing));
  return parts.filter(Boolean).join("\n\n");
}

function ReportAskPanel({
  report,
  userId,
}: {
  report: HolisticHealthReport;
  userId: string;
}) {
  const catalog = useMemo(() => {
    if (Array.isArray(report.askItems) && report.askItems.length > 0) {
      return refreshAskQuestions(report, report.askItems);
    }
    return buildReportAskItems(report);
  }, [report]);
  const [active, setActive] = useState<ReportAskItem | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [displayedAnswer, setDisplayedAnswer] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);

  const showAnswer = (question: string, answer: ReportAskItem) => {
    // Always echo what the member actually asked, even when the answer comes
    // from the nearest prepared item.
    setActive({
      id: answer.id || `ask-${Date.now()}`,
      question,
      intro: answer.intro,
      bullets: answer.bullets.slice(0, 2),
      insight: answer.insight,
      closing: answer.closing,
    });
    setPendingQuestion(null);
  };

  const ask = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || pendingQuestion) return;
    setActive(null);
    setDisplayedAnswer("");
    setIsTyping(false);
    setPendingQuestion(trimmed);
    setDraft("");

    // Prepared questions use the doctor-reviewed catalogue instantly.
    const prepared = catalog.find(
      (item) => item.question.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (prepared) {
      showAnswer(trimmed, answerReportAskQuestion(report, trimmed, catalog));
      return;
    }

    // Free-text goes to George (Claude) with the report as context; the local
    // matcher is the fallback if the call fails or times out.
    try {
      const res = await fetch("/api/holistic-health-report/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, question: trimmed }),
      });
      if (res.ok) {
        const data = (await res.json()) as { answer?: ReportAskItem };
        if (data.answer?.intro) {
          showAnswer(trimmed, data.answer);
          return;
        }
      }
    } catch {
      // fall through to local answer
    }
    showAnswer(trimmed, answerReportAskQuestion(report, trimmed, catalog));
  };

  useEffect(() => {
    if (!active) {
      setDisplayedAnswer("");
      setIsTyping(false);
      return;
    }

    const answer = formatAskAnswerText(active);
    setDisplayedAnswer("");
    setIsTyping(true);
    let currentIndex = 0;

    const typingInterval = window.setInterval(() => {
      if (currentIndex < answer.length) {
        // Chunk a few chars for smoother long clinical answers
        const step = answer.length > 600 ? 3 : answer.length > 300 ? 2 : 1;
        currentIndex = Math.min(answer.length, currentIndex + step);
        setDisplayedAnswer(answer.slice(0, currentIndex));
      } else {
        setIsTyping(false);
        window.clearInterval(typingInterval);
      }
    }, 12);

    return () => window.clearInterval(typingInterval);
  }, [active]);

  useEffect(() => {
    threadRef.current?.scrollTo({
      top: threadRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [pendingQuestion, displayedAnswer, active]);

  const busy = Boolean(pendingQuestion);
  const inThread = Boolean(pendingQuestion || active);
  const shownQuestion = active?.question || pendingQuestion;

  return (
    <div className="relative flex min-h-[420px] flex-col overflow-hidden rounded-2xl bg-[#fdfbf7]">
      {/* Soft white graded wash — Hers / iPhone chat feel */}
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden
        style={{
          background: `
            radial-gradient(90% 70% at 50% 0%, rgb(255 255 255 / 95%) 0%, transparent 55%),
            radial-gradient(70% 50% at 80% 100%, rgb(245 244 235 / 90%) 0%, transparent 60%),
            linear-gradient(180deg, #ffffff 0%, #fdfbf7 48%, #f5f1ea 100%)
          `,
        }}
      />

      <div className="relative flex min-h-[420px] flex-1 flex-col">
        <div ref={threadRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
          {!inThread ? (
            <>
              <h3 className="max-w-md font-serif text-2xl leading-snug text-[#2c3628] sm:text-3xl">
                Connect the dots across your health.
              </h3>
              <p className="max-w-lg text-sm text-[#7e9a72]">
                Ask George about markers from this report — answers use your actual results.
              </p>
              <div className="flex flex-col items-end gap-2.5 pt-6">
                {catalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void ask(item.question)}
                    disabled={busy}
                    className="max-w-[92%] rounded-2xl rounded-tr-md bg-[#ebe4da] px-4 py-3 text-left text-sm leading-relaxed text-[#2c3628] shadow-sm transition hover:bg-[#e3dbcf] disabled:opacity-60 sm:max-w-[80%]"
                  >
                    {item.question}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex justify-end">
                <div className="max-w-[88%] rounded-2xl rounded-tr-md bg-[#5c7a52] px-4 py-3 text-sm leading-relaxed text-white shadow-sm">
                  <p>{shownQuestion}</p>
                  <div className="mt-1.5 flex items-center justify-end gap-1">
                    <Check className="h-3.5 w-3.5 text-white/60" aria-hidden />
                    <Check className="h-3.5 w-3.5 -ml-2 text-white/60" aria-hidden />
                    <span className="ml-1 text-[10px] text-white/60">Now</span>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#5c7a52]">
                  <span className="text-xs font-bold text-white">G</span>
                </div>
                <div className="max-w-[88%] rounded-2xl rounded-tl-md border border-[#e6ebe3] bg-white px-4 py-3.5 shadow-sm">
                  {pendingQuestion && !active ? (
                    <div className="flex items-center gap-1.5 py-1" aria-label="George is typing">
                      <span className="h-2 w-2 animate-bounce rounded-full bg-[#5c7a52] [animation-delay:0ms]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-[#5c7a52] [animation-delay:120ms]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-[#5c7a52] [animation-delay:240ms]" />
                    </div>
                  ) : (
                    <>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-[#2c3628]">
                        {displayedAnswer}
                        {isTyping && (
                          <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-[#5c7a52]" />
                        )}
                      </p>
                      {active?.id.startsWith("claude-") && !isTyping && (
                        <p className="mt-2 text-[11px] leading-snug text-[#8a9b82]">
                          This information is from your report.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              {active && !isTyping && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActive(null);
                      setDisplayedAnswer("");
                      setPendingQuestion(null);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e6ebe3] bg-white text-[#5c7a52] shadow-sm transition hover:bg-[#f3efe8]"
                    aria-label="Collapse answer"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <form
          className="relative border-t border-[#e6ebe3] bg-[#fdfbf7]/95 px-4 py-3 sm:px-5"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
        >
          <div className="flex items-center gap-2 rounded-full border border-[#e6ebe3] bg-white px-3 py-1.5 shadow-sm">
            <Plus className="h-4 w-4 shrink-0 text-[#a8bb9e]" aria-hidden />
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask..."
              disabled={busy || isTyping}
              className="min-w-0 flex-1 bg-transparent text-sm text-[#2c3628] outline-none placeholder:text-[#a8bb9e] disabled:opacity-60"
              aria-label="Ask George about your report"
            />
            <button
              type="submit"
              disabled={busy || isTyping || !draft.trim()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#5c7a52] text-white transition enabled:hover:bg-[#4a6243] disabled:opacity-40"
              aria-label="Send question"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export type HolisticReportDateNav = {
  label: string;
  canGoOlder: boolean;
  canGoNewer: boolean;
  onOlder: () => void;
  onNewer: () => void;
  positionLabel?: string;
};

export function HolisticHealthReportEmpty({
  biomarkerCount,
  canGenerate,
  waitingForClaude,
  generateError,
  onGenerate,
}: {
  biomarkerCount: number;
  canGenerate: boolean;
  waitingForClaude: boolean;
  generateError: string | null;
  onGenerate: () => void;
}) {
  useEffect(() => {
    preloadGeorgeLoaderFrames();
  }, []);

  if (waitingForClaude) {
    return <GeorgeReportLoader />;
  }

  return (
    <div className="sage-atmosphere overflow-hidden rounded-3xl">
      <div className="sage-atmosphere__bg" aria-hidden />
      <div className="sage-atmosphere__glow" aria-hidden />
      <div className="sage-atmosphere__noise" aria-hidden />
      <div className="sage-atmosphere__inner px-6 py-12 text-center sm:px-10">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#3a4c2c]/15">
          <Brain className="h-8 w-8 text-[#3a4c2c]" />
        </div>
        <h3 className="font-serif text-2xl text-[#173c32]">Doctor-Assisted AI-Powered Report</h3>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#3a4c2c]/85">
          A blended, doctor-led model using AI technology that brings together your biomarkers,
          health history, previous results and questionnaire answers to prepare your personalised
          health report.
        </p>
        {biomarkerCount === 0 ? (
          <p className="mt-4 text-sm text-orange-800">
            Add blood-test results before generating a report.
          </p>
        ) : (
          <Button
            onClick={onGenerate}
            disabled={!canGenerate}
            size="lg"
            className="mt-6 gap-2 rounded-full bg-[#3a4c2c] text-[#eaf6c8] hover:bg-[#2f3f28]"
          >
            <Sparkles className="h-5 w-5" />
            Generate Holistic Report
          </Button>
        )}
        {generateError && <p className="mt-3 text-sm text-red-700">{generateError}</p>}
        <p className="mx-auto mt-4 max-w-md text-xs text-[#5c7a52]">
          Report is a draft pending Sanative health practitioner review.
        </p>
      </div>
    </div>
  );
}

export function HolisticHealthReportView({
  report,
  userId,
  userName,
  dataDate,
  canGenerate,
  waitingForClaude,
  onGenerate,
  dateNav,
  staffPreview = false,
  resultsHref = null,
  healthCheckHref = null,
}: {
  report: HolisticHealthReport;
  userId: string;
  userName: string;
  dataDate?: string | null;
  canGenerate?: boolean;
  waitingForClaude?: boolean;
  onGenerate?: () => void;
  dateNav?: HolisticReportDateNav | null;
  staffPreview?: boolean;
  resultsHref?: string | null;
  healthCheckHref?: string | null;
}) {
  const [section, setSection] = useState<ReportSection>("priorities");
  const actionPlan = useMemo(() => {
    try {
      return buildHolisticActionPlan(report);
    } catch {
      return {
        items: [],
        leftoverRecommendations: (report.recommendations || []).map((rec) => ({
          action: rec.action,
          rationale: rec.rationale,
        })),
        leftoverUrgent: report.urgentActions || [],
      };
    }
  }, [report]);
  const panelLabel = formatReportDate(dataDate) || formatReportDate(report.analysisTimestamp);
  const pendingApproval = !staffPreview && holisticReportShowsPendingOverlay(report);
  const reviewedLabel =
    report.approvalStatus === "approved" && report.reviewedByName
      ? `Reviewed by ${report.reviewedByName}${
          report.reviewedAt ? ` · ${formatReportDate(report.reviewedAt)}` : ""
        }`
      : null;

  return (
    <div className="sage-atmosphere relative overflow-hidden rounded-3xl">
      <div className="sage-atmosphere__bg" aria-hidden />
      <div className="sage-atmosphere__glow" aria-hidden />
      <div className="sage-atmosphere__noise" aria-hidden />

      <div
        className={cn(
          "sage-atmosphere__inner space-y-5 p-4 sm:p-6",
          pendingApproval && "pointer-events-none select-none opacity-40 saturate-50"
        )}
      >
        {dateNav && (
          <div className="hhr-date-nav">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 hhr-ink hover:bg-[rgb(204_234_131_/_0.35)]"
              disabled={!dateNav.canGoOlder}
              onClick={dateNav.onOlder}
              aria-label="Older report"
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0 text-center">
              <p className="truncate text-sm font-medium hhr-ink">{dateNav.label}</p>
              {dateNav.positionLabel && (
                <p className="text-xs hhr-muted">{dateNav.positionLabel}</p>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 hhr-ink hover:bg-[rgb(204_234_131_/_0.35)]"
              disabled={!dateNav.canGoNewer}
              onClick={dateNav.onNewer}
              aria-label="Newer report"
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
          </div>
        )}

        {/* Summary hero */}
        <SoftPanel variant="hero">
          <div className="hhr-soft-panel__glow" aria-hidden />
          {canGenerate && onGenerate && (
            <div className="absolute right-3 top-3 z-10">
              <Button
                variant="outline"
                size="sm"
                onClick={onGenerate}
                disabled={waitingForClaude}
                className="rounded-full border-[rgb(58_76_44_/_0.25)] bg-white/70 hhr-ink hover:bg-[rgb(204_234_131_/_0.4)]"
              >
                {waitingForClaude ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : report.aiProvider === "claude" ? (
                  "Refresh"
                ) : (
                  "Generate full Claude report"
                )}
              </Button>
            </div>
          )}
          <div className="relative mx-auto max-w-3xl text-center">
            <div className="mb-2 flex flex-wrap items-center justify-center gap-2">
              <h3 className="font-serif text-xl hhr-ink">{report.reportTitle}</h3>
              <Badge className={riskBadgeClass(report.overallRisk)}>
                {report.overallRisk} risk
              </Badge>
            </div>
            <p className="text-sm leading-relaxed hhr-body">{report.executiveSummary}</p>
            <p className="mt-2 text-xs hhr-muted">
              For {userName}
              {panelLabel ? ` · Panel ${panelLabel}` : ""}
            </p>
            {resultsHref || healthCheckHref ? (
              <p className="mt-2 text-xs hhr-muted">
                {resultsHref ? (
                  <a href={resultsHref} className="font-medium underline underline-offset-2">
                    View results from this test
                  </a>
                ) : null}
                {resultsHref && healthCheckHref ? " · " : null}
                {healthCheckHref ? (
                  <a href={healthCheckHref} className="font-medium underline underline-offset-2">
                    Health Check record
                  </a>
                ) : null}
              </p>
            ) : null}
            {reviewedLabel && (
              <p className="mt-1 text-xs font-medium hhr-ink">{reviewedLabel}</p>
            )}
          </div>
        </SoftPanel>

        {/* Section shortcuts — organ-tile style, graded greens */}
        <div className="grid grid-cols-5 gap-2">
          {SECTION_CARDS.map((card) => {
            const Icon = card.icon;
            const active = section === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setSection(card.id)}
                className={cn("hhr-section-btn", active && "hhr-section-btn--active")}
                style={
                  active
                    ? {
                        backgroundColor: card.tone,
                        boxShadow: `0 8px 20px ${card.tone}33, 0 0 0 1px rgba(204,234,131,0.2)`,
                      }
                    : undefined
                }
              >
                <div
                  className="hhr-section-btn__icon"
                  style={{ backgroundColor: active ? card.iconBg : "rgba(188, 211, 189, 0.45)" }}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span className="hhr-section-btn__label">{card.label}</span>
              </button>
            );
          })}
        </div>

        {/* Section body */}
        <SoftPanel variant={section === "ask" ? "ask" : "default"} className="min-h-[220px]">
          {section === "priorities" && (
            <div className="space-y-6">
              <div>
                <h4 className="mb-2 flex items-center gap-2 text-sm font-medium hhr-ink">
                  <AlertTriangle className="h-4 w-4 text-red-600" /> Immediate attention
                </h4>
                <MarkerList items={report.priorityBands.immediate} band="immediate" />
              </div>
              {report.priorityBands.needsAttention.length > 0 && (
                <div>
                  <h4 className="mb-2 flex items-center gap-2 text-sm font-medium hhr-ink">
                    <Eye className="h-4 w-4 text-orange-600" /> Needs attention
                  </h4>
                  <MarkerList items={report.priorityBands.needsAttention} band="needs_attention" />
                </div>
              )}
              <div>
                <h4 className="mb-2 flex items-center gap-2 text-sm font-medium hhr-ink">
                  <Activity className="h-4 w-4 text-amber-600" /> Look out for
                </h4>
                <MarkerList items={report.priorityBands.lookOut} band="look_out" />
              </div>
              <div>
                <h4 className="mb-2 flex items-center gap-2 text-sm font-medium hhr-ink">
                  <CheckCircle2 className="h-4 w-4 text-[#3a4c2c]" /> Looking good
                </h4>
                <MarkerList items={report.priorityBands.good} band="good" />
              </div>
              <GpConsultNote />
            </div>
          )}

          {section === "organs" && (
            <div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {report.organSystems.map((organ) => {
                const visual = organVisual(organ.id);
                return (
                  <div key={organ.id} className="hhr-organ-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className="flex h-9 w-9 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: `${visual.color}18`,
                            color: visual.color,
                          }}
                        >
                          {visual.icon}
                        </div>
                        <div>
                          <p className="text-sm font-medium hhr-ink">{organ.label}</p>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className="border-[rgb(188_211_189)] bg-white/70 text-[10px] text-[#3a4c2c]"
                            >
                              {organ.status.replace("_", " ")}
                            </Badge>
                            <TrendCaption trend={organ.trend} status={organ.status} />
                          </div>
                        </div>
                      </div>
                      <span className="font-serif text-xl text-[#3a4c2c]">{organ.score}</span>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed hhr-body">{organ.summary}</p>
                    {organ.riskFactor ? (
                      <p className="mt-2 text-[11px] leading-relaxed hhr-ink">
                        <span className="font-medium">Risk factor: </span>
                        {organ.riskFactor}
                      </p>
                    ) : null}
                    {(() => {
                      const { uniqueGaps, uniqueHighlights } = uniqueOrganNotes(organ);
                      return (
                        <>
                          {uniqueGaps.length > 0 ? (
                            <ul className="mt-2 space-y-1 text-[11px] hhr-muted">
                              {uniqueGaps.slice(0, 3).map((gap) => (
                                <li key={gap} className="flex gap-1.5">
                                  <span className="text-[#9fc48f]">•</span>
                                  <span>
                                    <span className="font-medium hhr-ink">Gap: </span>
                                    {gap}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {uniqueHighlights.length > 0 && (
                            <ul className="mt-2 space-y-1 border-t border-[rgb(188_211_189_/_0.4)] pt-2 text-[11px] hhr-muted">
                              {uniqueHighlights.slice(0, 3).map((line) => (
                                <li key={line} className="flex gap-1.5">
                                  <span className="text-[#9fc48f]">•</span>
                                  <span>{line}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
            <GpConsultNote />
            </div>
          )}

          {section === "patterns" &&
            (report.crossSystemPatterns.length === 0 ? (
              <p className="py-8 text-center text-sm hhr-muted">
                No strong cross-system patterns flagged from this panel.
              </p>
            ) : (
              <div>
                <div className="grid gap-3 sm:grid-cols-2">
                {report.crossSystemPatterns.map((pattern) => {
                  const advice = cardCopy(pattern.monitoringAdvice);
                  return (
                  <div key={pattern.title} className="hhr-pattern-card">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium hhr-ink">{pattern.title}</p>
                      <Badge
                        variant="outline"
                        className="border-[rgb(188_211_189)] text-[10px] text-[#3a4c2c]"
                      >
                        {pattern.severity}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed hhr-body">
                      {cardCopy(pattern.explanation)}
                    </p>
                    <p className="mt-2 text-[11px] hhr-muted">
                      Systems: {pattern.involvedSystems.join(", ")}
                    </p>
                    {advice ? <p className="mt-1 text-xs hhr-ink">{advice}</p> : null}
                  </div>
                  );
                })}
                </div>
                <GpConsultNote />
              </div>
            ))}

          {section === "actions" && (
            <div className="space-y-4">
              {actionPlan.leftoverUrgent.length > 0 && (
                <div className="hhr-urgent-box">
                  <p className="text-sm font-medium text-red-700">Urgent educational actions</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-red-900/80">
                    {actionPlan.leftoverUrgent.map((action) => (
                      <li key={action}>{action}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                {actionPlan.items.map((item) => {
                  const visual = organVisual(item.organId);
                  return (
                    <div key={item.organId} className="hhr-rec-card">
                      <div className="mb-2 flex items-center gap-2">
                        <span style={{ color: visual.color }}>{visual.icon}</span>
                        <p className="text-sm font-medium hhr-ink">{item.label}</p>
                        <Badge
                          variant="outline"
                          className="border-[rgb(188_211_189)] text-[10px] text-[#3a4c2c]"
                        >
                          {item.status === "needs_attention"
                            ? "Needs attention"
                            : item.status === "watch"
                              ? "Watch"
                              : "On track"}
                        </Badge>
                      </div>
                      <p className="text-sm font-medium leading-relaxed hhr-ink">
                        {item.outcome}
                      </p>
                      {item.why ? (
                        <p className="mt-1.5 text-xs leading-relaxed hhr-body">{item.why}</p>
                      ) : null}
                      {item.focusMarkers.length > 0 ? (
                        <p className="mt-1.5 text-[11px] hhr-muted">
                          Focus:{" "}
                          {item.focusMarkers
                            .map((marker) => `${marker.name} ${marker.value} ${marker.unit}`)
                            .join(" · ")}
                        </p>
                      ) : null}
                      {item.steps.length > 0 ? (
                        <div className="mt-3">
                          <p className="flex items-center gap-1.5 text-xs font-medium hhr-ink">
                            <Target className="h-3.5 w-3.5 text-[#5c7a52]" />
                            How to get there
                          </p>
                          <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed hhr-body">
                            {item.steps.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ol>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {actionPlan.leftoverRecommendations.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {actionPlan.leftoverRecommendations.map((rec) => (
                    <div key={rec.action} className="hhr-rec-card">
                      <p className="text-sm font-medium hhr-ink">{rec.action}</p>
                      {rec.rationale ? (
                        <p className="mt-1 text-xs leading-relaxed hhr-body">{rec.rationale}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
              <GpConsultNote />

              {report.retestingGuidance ? (
                <div className="hhr-care-team-box">
                  <p className="text-xs hhr-ink">
                    <span className="font-medium">Retesting: </span>
                    {report.retestingGuidance}
                  </p>
                </div>
              ) : null}
            </div>
          )}

          {section === "ask" && (
            <ReportAskPanel
              key={report.analysisTimestamp}
              report={report}
              userId={userId}
            />
          )}
        </SoftPanel>

        {!pendingApproval && (
          <p className="px-1 pb-1 text-[11px] leading-relaxed hhr-muted">
            {reviewedLabel || "This report was reviewed and released by a Sanative doctor."}
          </p>
        )}
      </div>
      {pendingApproval && <DraftPendingWatermark />}
    </div>
  );
}
