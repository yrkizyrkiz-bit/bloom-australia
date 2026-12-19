"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  ClipboardList, AlertTriangle, CheckCircle2, Clock, User, Scale,
  Heart, FileText, Send, Loader2, Search, ChevronRight, Phone, Mail,
  Calendar, Activity, Pill, UserCheck, AlertCircle, ArrowRight,
  Stethoscope, Users, TriangleAlert, CreditCard, XCircle, TestTube,
  RefreshCcw, DollarSign, PhoneCall, MailWarning, FlaskConical
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { formatBmi } from "@/lib/bmi";
import {
  enrolledProgramBadgeClass,
  enrolledProgramLabel,
  type EnrolledProgram,
} from "@/lib/triage/enrolled-programs";
import { useAuth } from "@/contexts/AuthContext";
import { HolisticReportReviewDialog } from "@/components/admin/HolisticReportReviewDialog";
import { WholeHealthReviewQueue } from "@/components/admin/WholeHealthReviewQueue";
import { NewBookingDialog } from "@/components/admin/NewBookingDialog";

interface MedicalCondition {
  id: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdAt: string;
  isSevere: boolean;
}

interface ClinicalRisk {
  level: "HIGH" | "MODERATE" | "LOW";
  reasons: string[];
}

interface Patient {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  dateOfBirth: string | null;
  gender: string;
  age: number | null;
  triageScore: number | null;
  journeyStatus: string;
  approvalStatus: string;
  assignedCarePartnerId: string | null;
  createdAt: string;
  updatedAt: string;
  bmi: number | null;
  currentWeight: number | null;
  healthProfile: {
    systolicBP: number | null;
    diastolicBP: number | null;
    onBPMedication: boolean;
    smokingStatus: string;
    familyHistoryCVD: boolean;
  } | null;
  medicalConditions: MedicalCondition[];
  clinicalRisk: ClinicalRisk;
  hasContraindications: boolean;
  consultationDate: string | null;
  consultationStatus: string | null;
  consultationDoctorName?: string | null;
  consultationAppointmentType?: string | null;
  assignedDoctorId: string | null;
  weightGoals: Array<{ startWeight: number; targetWeight: number }>;
  assessment?: {
    weightLossGoal: string;
    currentWeight: string;
    targetWeight: string;
    height: string;
    metabolicConditions: string[];
    digestiveConditions: string[];
    cardiovascularConditions: string[];
    mentalHealthConditions: string[];
    seriousConditions: string[];
    currentMedications: string[];
    motivations: string[];
    otherGoals: string[];
  } | null;
  enrolledPrograms?: EnrolledProgram[];
  intakePayment?: {
    status: string;
    amountAud: number | null;
    paidAt: string | null;
    selectedPlan: string;
  } | null;
}

interface CarePartner {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

interface Doctor {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

interface Stats {
  pendingTriage: number;
  awaitingApproval: number;
  highRisk: number;
  withContraindications: number;
  pendingTests: number;
  declined: number;
}

// Patient Brief Template
const BRIEF_TEMPLATE = `## Patient Overview
- **Name:** [PATIENT_NAME]
- **Age/Gender:** [AGE] years, [GENDER]
- **Programs:** [PROGRAMS]
- **BMI:** [BMI]
- **Current Weight:** [WEIGHT] kg
- **Target Weight:** [TARGET_WEIGHT] kg

## Relevant Medical History
[MEDICAL_CONDITIONS]

## Vital Signs
- Blood Pressure: [BP]
- On BP Medication: [BP_MEDS]

## Risk Factors
- Smoking Status: [SMOKING]
- Family History CVD: [FAMILY_CVD]

## Triage Assessment
- **Triage Score:** [TRIAGE_SCORE]/100
- **Risk Level:** [RISK_LEVEL]
- **Risk reasons:** [RISK_REASONS]

## Care Partner Notes
[NOTES]

## Recommendation
[RECOMMENDATION]
`;

function EnrolledProgramBadges({
  programs,
  empty = "None recorded",
}: {
  programs?: EnrolledProgram[];
  empty?: string;
}) {
  if (!programs?.length) {
    if (!empty) return null;
    return <span className="text-muted-foreground text-sm">{empty}</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {programs.map((program) => (
        <Badge
          key={program.key}
          variant="outline"
          className={`text-xs font-medium ${enrolledProgramBadgeClass(program.key)}`}
        >
          {program.label}
        </Badge>
      ))}
    </div>
  );
}

function clinicalRiskColor(level?: ClinicalRisk["level"]) {
  if (level === "HIGH") return "bg-red-100 text-red-700";
  if (level === "MODERATE") return "bg-amber-100 text-amber-700";
  return "bg-green-100 text-green-700";
}

function clinicalRiskLabel(level?: ClinicalRisk["level"]) {
  if (level === "HIGH") return "High risk";
  if (level === "MODERATE") return "Needs review";
  return "Routine";
}

export default function TriageQueuePage() {
  const { user } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [carePartners, setCarePartners] = useState<CarePartner[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [stats, setStats] = useState<Stats>({
    pendingTriage: 0,
    awaitingApproval: 0,
    highRisk: 0,
    withContraindications: 0,
    pendingTests: 0,
    declined: 0,
  });

  // Declined patient dialog states
  const [showDeclinedActionDialog, setShowDeclinedActionDialog] = useState(false);
  const [declinedAction, setDeclinedAction] = useState<"email" | "call" | "refund" | "review" | null>(null);
  const [declineEmailContent, setDeclineEmailContent] = useState("");
  const [callNotes, setCallNotes] = useState("");
  const [reviewDate, setReviewDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("pending");
  const [memberProgramItems, setMemberProgramItems] = useState<
    Array<{
      taskId: string;
      dueDate: string;
      createdAt: string;
      appointmentConfirmed?: boolean;
      patient: { id: string; firstName: string; lastName: string; email: string } | null;
      booking: {
        id: string;
        scheduledAt: string;
        status: string;
        doctorId?: string | null;
        doctorName?: string | null;
        appointmentType?: string | null;
      } | null;
      upcomingAppointments?: Array<{
        id: string;
        scheduledAt: string;
        status: string;
        doctorId?: string | null;
        doctorName?: string | null;
        appointmentType?: string | null;
      }>;
      purchase: {
        label?: string;
        source?: string;
        priceLabel?: string;
        programKey?: string;
        programSlug?: string;
        programLabel?: string;
        panelTier?: string;
        memberAddedProgram?: boolean;
      };
    }>
  >([]);
  const [linkingAppointmentId, setLinkingAppointmentId] = useState<string | null>(null);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [preTriageBookingItem, setPreTriageBookingItem] = useState<{
    taskId: string;
    patient: { id: string; firstName: string; lastName: string; email: string };
  } | null>(null);
  const [preTriageAssignItem, setPreTriageAssignItem] = useState<{
    taskId: string;
    bookingId: string;
    patientName: string;
  } | null>(null);
  const [preTriageAssignDoctorId, setPreTriageAssignDoctorId] = useState("");
  const [preTriageAssigning, setPreTriageAssigning] = useState(false);
  const [pendingReports, setPendingReports] = useState<
    Array<{
      userId: string;
      memberName: string;
      email: string;
      panelDate: string | null;
      generatedAt: string;
      lastEditedByName: string | null;
      assignedDoctorId: string | null;
      assignedDoctorName: string | null;
      approvalStatus: string;
      overallHealthScore: number;
    }>
  >([]);
  const [reportDoctors, setReportDoctors] = useState<Doctor[]>([]);
  const [wholeHealthCount, setWholeHealthCount] = useState(0);
  const [reportDialog, setReportDialog] = useState<{
    userId: string;
    mode: "view" | "edit" | "assign";
  } | null>(null);

  // Dialog states
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [showTriageDialog, setShowTriageDialog] = useState(false);
  const [showEscalationDialog, setShowEscalationDialog] = useState(false);
  const [processing, setProcessing] = useState(false);

  // Form states
  const [patientBrief, setPatientBrief] = useState("");
  const [triageScore, setTriageScore] = useState(50);
  const [selectedDoctor, setSelectedDoctor] = useState("");
  const [selectedCarePartner, setSelectedCarePartner] = useState("");
  const [carePartnerNotes, setCarePartnerNotes] = useState("");
  const [recommendation, setRecommendation] = useState("approve");
  const [escalationReason, setEscalationReason] = useState("");

  const fetchTriageQueue = useCallback(async () => {
    if (activeTab === "member_programs") {
      setLoading(true);
      try {
        const res = await fetch("/api/admin/triage/member-programs");
        if (res.ok) {
          const data = await res.json();
          setMemberProgramItems(data.items ?? []);
          if (Array.isArray(data.doctors)) {
            setDoctors(data.doctors);
          }
        }
      } catch (error) {
        console.error("Error fetching member program queue:", error);
        toast.error("Failed to load member added programs");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (activeTab === "reports_pending") {
      setLoading(true);
      try {
        const res = await fetch("/api/admin/holistic-reports");
        if (res.ok) {
          const data = await res.json();
          setPendingReports(data.items ?? []);
          setReportDoctors(data.doctors ?? []);
        }
      } catch (error) {
        console.error("Error fetching pending reports:", error);
        toast.error("Failed to load pending reports");
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      // GAP-007: Using valid JourneyStatus values
      const status = activeTab === "pending" ? "PRE_TRIAGE_PENDING" :
                     activeTab === "awaiting" ? "AWAITING_DOCTOR_DECISION" :
                     activeTab === "new" ? "CONSULTATION_PAID" :
                     activeTab === "pre_payment" ? "pre_payment" :
                     activeTab === "pending_tests" ? "APPROVED_PENDING_TESTS" :
                     activeTab === "declined" ? "DECLINED" : "all";

      const res = await fetch(`/api/admin/triage?status=${status}`);
      if (res.ok) {
        const data = await res.json();
        setPatients(data.patients);
        setCarePartners(data.carePartners);
        setDoctors(data.doctors);
        setStats(data.stats);
      }
    } catch (error) {
      console.error("Error fetching triage queue:", error);
      toast.error("Failed to load triage queue");
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchTriageQueue();
  }, [fetchTriageQueue]);

  useEffect(() => {
    fetch("/api/admin/holistic-reports")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.items) {
          setPendingReports(data.items);
          if (data.doctors) setReportDoctors(data.doctors);
        }
      })
      .catch(() => {});
    // The Whole health queue loads itself when its tab opens; this is only for the tab's count.
    fetch("/api/admin/whole-health-reports")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (typeof data?.count === "number") setWholeHealthCount(data.count);
      })
      .catch(() => {});
  }, []);

  const filteredPatients = patients.filter((p) =>
    `${p.firstName} ${p.lastName}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const openTriageDialog = (patient: Patient) => {
    setSelectedPatient(patient);
    setTriageScore(patient.triageScore || calculateTriageScore(patient));
    setSelectedDoctor(patient.assignedDoctorId || "");
    setCarePartnerNotes("");
    setRecommendation("approve");

    // Generate patient brief from template
    const brief = generatePatientBrief(patient);
    setPatientBrief(brief);
    setShowTriageDialog(true);
  };

  const calculateTriageScore = (patient: Patient): number => {
    let score = 30; // Base score

    // BMI factors
    if (patient.bmi) {
      if (patient.bmi >= 40) score += 25;
      else if (patient.bmi >= 35) score += 15;
      else if (patient.bmi >= 30) score += 10;
    }

    // Age factors
    if (patient.age) {
      if (patient.age >= 65) score += 15;
      else if (patient.age >= 50) score += 10;
    }

    // Medical conditions
    score += patient.medicalConditions.length * 5;

    // Contraindications
    if (patient.hasContraindications) score += 20;

    // Blood pressure
    if (patient.healthProfile?.systolicBP) {
      if (patient.healthProfile.systolicBP >= 140) score += 10;
    }

    // Family history
    if (patient.healthProfile?.familyHistoryCVD) score += 5;

    // Smoking
    if (patient.healthProfile?.smokingStatus === "CURRENT") score += 10;

    return Math.min(score, 100);
  };

  const generatePatientBrief = (patient: Patient): string => {
    const medicalConditionsText = patient.medicalConditions.length > 0
      ? patient.medicalConditions.map((c) => `- ${c.title}: ${c.content}`).join("\n")
      : "- No significant medical conditions flagged";

    const weightGoal = patient.weightGoals[0];
    const targetWeight = weightGoal?.targetWeight || "Not set";

    const riskLevel = patient.clinicalRisk?.level || "LOW";
    const riskReasons =
      patient.clinicalRisk?.reasons?.length
        ? patient.clinicalRisk.reasons.map((reason) => `- ${reason}`).join("\n")
        : "- No high-risk flags on this intake";

    const bmiText = formatBmi(patient.bmi);

    return BRIEF_TEMPLATE
      .replace("[PATIENT_NAME]", `${patient.firstName} ${patient.lastName}`)
      .replace("[AGE]", patient.age?.toString() || "Unknown")
      .replace("[GENDER]", patient.gender || "Not specified")
      .replace(
        "[PROGRAMS]",
        patient.enrolledPrograms?.length
          ? patient.enrolledPrograms.map((program) => program.label).join(", ")
          : "Not recorded"
      )
      .replace("[BMI]", bmiText === "N/A" ? "Not calculated" : bmiText)
      .replace("[WEIGHT]", patient.currentWeight?.toString() || "Not recorded")
      .replace("[TARGET_WEIGHT]", targetWeight.toString())
      .replace("[MEDICAL_CONDITIONS]", medicalConditionsText)
      .replace("[BP]", patient.healthProfile?.systolicBP
        ? `${patient.healthProfile.systolicBP}/${patient.healthProfile.diastolicBP}`
        : "Not recorded")
      .replace("[BP_MEDS]", patient.healthProfile?.onBPMedication ? "Yes" : "No")
      .replace("[SMOKING]", patient.healthProfile?.smokingStatus || "Unknown")
      .replace("[FAMILY_CVD]", patient.healthProfile?.familyHistoryCVD ? "Yes" : "No")
      .replace("[TRIAGE_SCORE]", (patient.triageScore || calculateTriageScore(patient)).toString())
      .replace("[RISK_LEVEL]", riskLevel)
      .replace("[RISK_REASONS]", riskReasons)
      .replace("[NOTES]", "")
      .replace("[RECOMMENDATION]", "");
  };

  const handleAssignCarePartner = async (patientId: string, carePartnerId: string) => {
    try {
      const res = await fetch("/api/admin/triage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: patientId,
          action: "ASSIGN_CARE_PARTNER",
          assignedCarePartnerId: carePartnerId,
        }),
      });

      if (res.ok) {
        toast.success("Care partner assigned");
        fetchTriageQueue();
      } else {
        const error = await res.json();
        toast.error(error.error || "Failed to assign care partner");
      }
    } catch (error) {
      console.error("Error assigning care partner:", error);
      toast.error("Failed to assign care partner");
    }
  };

  const handleStartTriage = async (patientId: string) => {
    try {
      const res = await fetch("/api/admin/triage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: patientId,
          action: "START_TRIAGE",
        }),
      });

      if (res.ok) {
        toast.success("Triage started");
        fetchTriageQueue();
      } else {
        const error = await res.json();
        toast.error(error.error || "Failed to start triage");
      }
    } catch (error) {
      console.error("Error starting triage:", error);
      toast.error("Failed to start triage");
    }
  };

  const linkPreTriageBooking = async (
    taskId: string,
    bookingId: string,
    appendBookingNote?: string
  ) => {
    const res = await fetch("/api/admin/pre-triage", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId,
        bookingId,
        appointmentConfirmed: true,
        ...(appendBookingNote ? { appendBookingNote } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Failed to link booking to pre-triage task");
    }
    return data as {
      completed?: boolean;
      autoCompleted?: boolean;
      completedTaskIds?: string[];
    };
  };

  const handleUseExistingAppointment = async (
    taskId: string,
    bookingId: string,
    programLabel?: string
  ) => {
    setLinkingAppointmentId(bookingId);
    try {
      const result = await linkPreTriageBooking(
        taskId,
        bookingId,
        programLabel
          ? `Also review portal program: ${programLabel}`
          : "Also review linked portal program purchase"
      );
      if (result.autoCompleted || result.completed) {
        const n = result.completedTaskIds?.length ?? 1;
        toast.success(
          n > 1
            ? `Linked ${n} items — moved to Awaiting Doctor`
            : "Linked and moved to Awaiting Doctor"
        );
        setActiveTab("awaiting");
        return;
      }
      toast.success("Consultation linked to existing appointment");
      fetchTriageQueue();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to link appointment");
    } finally {
      setLinkingAppointmentId(null);
    }
  };

  const handleMarkPreTriageComplete = async (taskId: string, bookingId: string | null, hasDoctor: boolean) => {
    if (!bookingId) {
      toast.error("Link or book an appointment before marking complete");
      return;
    }
    if (!hasDoctor) {
      const proceed = window.confirm(
        "This appointment has no doctor assigned yet. Mark Pre-Triage complete anyway?"
      );
      if (!proceed) return;
    }
    setCompletingTaskId(taskId);
    try {
      const res = await fetch("/api/admin/pre-triage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId,
          bookingId,
          appointmentConfirmed: true,
          complete: true,
          status: "COMPLETED",
          readyForDoctor: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to mark Pre-Triage complete");
      const n = Array.isArray(data.completedTaskIds) ? data.completedTaskIds.length : 1;
      toast.success(
        n > 1
          ? `Moved ${n} items to Awaiting Doctor`
          : "Moved to Awaiting Doctor"
      );
      setActiveTab("awaiting");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to mark complete");
    } finally {
      setCompletingTaskId(null);
    }
  };

  const handlePreTriageAssignDoctor = async () => {
    if (!preTriageAssignItem || !preTriageAssignDoctorId) {
      toast.error("Please select a doctor");
      return;
    }
    setPreTriageAssigning(true);
    try {
      // Membership Pre-Triage rows often have an unlinked booked consult; link first
      // so the queue stays tied to the appointment care is assigning.
      await linkPreTriageBooking(preTriageAssignItem.taskId, preTriageAssignItem.bookingId);

      const res = await fetch(`/api/admin/bookings/${preTriageAssignItem.bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_doctor",
          doctorId: preTriageAssignDoctorId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to assign doctor");

      // Same as In Triage complete: hand off to Awaiting Doctor once a doctor owns the consult.
      const completeRes = await fetch("/api/admin/pre-triage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: preTriageAssignItem.taskId,
          bookingId: preTriageAssignItem.bookingId,
          appointmentConfirmed: true,
          readyForDoctor: true,
          status: "COMPLETED",
        }),
      });
      if (!completeRes.ok) {
        const completeData = await completeRes.json().catch(() => ({}));
        throw new Error(
          completeData.error || "Doctor assigned but failed to move to Awaiting Doctor"
        );
      }

      toast.success("Doctor assigned — moved to Awaiting Doctor");
      setPreTriageAssignItem(null);
      setPreTriageAssignDoctorId("");
      setActiveTab("awaiting");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to assign doctor");
    } finally {
      setPreTriageAssigning(false);
    }
  };

  const handleCompleteTriage = async () => {
    if (!selectedPatient || !selectedDoctor) {
      toast.error("Please select a doctor for review");
      return;
    }

    setProcessing(true);
    try {
      // Save patient brief first
      await fetch("/api/admin/triage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedPatient.id,
          action: "SAVE_PATIENT_BRIEF",
          patientBrief: patientBrief + `\n\n**Care Partner Notes:**\n${carePartnerNotes}\n\n**Recommendation:** ${recommendation}`,
          triageScore,
        }),
      });

      // Complete triage
      const res = await fetch("/api/admin/triage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedPatient.id,
          action: "COMPLETE_TRIAGE",
          assignedDoctorId: selectedDoctor,
          triageScore,
          notes: carePartnerNotes,
        }),
      });

      if (res.ok) {
        toast.success("Triage completed - patient sent to doctor for approval");
        setShowTriageDialog(false);
        setSelectedPatient(null);
        fetchTriageQueue();
      } else {
        const error = await res.json();
        toast.error(error.error || "Failed to complete triage");
      }
    } catch (error) {
      console.error("Error completing triage:", error);
      toast.error("Failed to complete triage");
    } finally {
      setProcessing(false);
    }
  };

  const handleEscalate = async () => {
    if (!selectedPatient || !escalationReason) {
      toast.error("Please provide escalation reason");
      return;
    }

    setProcessing(true);
    try {
      const res = await fetch("/api/admin/triage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedPatient.id,
          action: "ESCALATE",
          escalationReason,
          triageScore: 95, // High score for escalations
          notes: carePartnerNotes,
        }),
      });

      if (res.ok) {
        toast.success("Patient escalated - doctors notified immediately");
        setShowEscalationDialog(false);
        setShowTriageDialog(false);
        setSelectedPatient(null);
        fetchTriageQueue();
      } else {
        const error = await res.json();
        toast.error(error.error || "Failed to escalate");
      }
    } catch (error) {
      console.error("Error escalating:", error);
      toast.error("Failed to escalate");
    } finally {
      setProcessing(false);
    }
  };

  const getClinicalRiskColor = clinicalRiskColor;
  const getClinicalRiskLabel = clinicalRiskLabel;

  const getTriageScoreColor = (score: number | null) => {
    if (!score) return "bg-gray-100 text-gray-600";
    return "bg-slate-100 text-slate-700";
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "LEAD":
        return <Badge variant="outline" className="bg-gray-50 text-gray-600 border-gray-200">Lead</Badge>;
      case "SURVEY_COMPLETED":
        return <Badge variant="outline" className="bg-cyan-50 text-cyan-700 border-cyan-200">Survey Done</Badge>;
      case "CONSULTATION_BOOKED":
        return <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200">Booked</Badge>;
      case "CONSULTATION_PAID":
        return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">Paid</Badge>;
      case "PRE_TRIAGE_PENDING":
        return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">In Triage</Badge>;
      case "PRE_TRIAGE_COMPLETE":
        return <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Triage Done</Badge>;
      case "AWAITING_DOCTOR_DECISION":
        return <Badge variant="outline" className="bg-violet-50 text-violet-700 border-violet-200">Awaiting Doctor</Badge>;
      case "APPROVED_PENDING_TESTS":
        return <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200">Pending Tests</Badge>;
      case "DECLINED":
        return <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">Declined</Badge>;
      case "ACTIVE":
        return <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Active</Badge>;
      default:
        return <Badge variant="outline">{status.replace(/_/g, ' ')}</Badge>;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ClipboardList className="w-6 h-6" />
            Triage Queue
          </h1>
          <p className="text-muted-foreground">Review patient intake data and prepare briefs for doctor approval</p>
        </div>
        <Link href="/admin/weight-management/approvals">
          <Button variant="outline">
            <Stethoscope className="w-4 h-4 mr-2" />
            Doctor Approvals
          </Button>
        </Link>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className={stats.pendingTriage > 0 ? "border-amber-300" : ""}>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Pending Triage</p>
              <p className="text-2xl font-bold">{stats.pendingTriage}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-violet-100 rounded-lg flex items-center justify-center">
              <UserCheck className="w-5 h-5 text-violet-600" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Awaiting Doctor</p>
              <p className="text-2xl font-bold">{stats.awaitingApproval}</p>
            </div>
          </CardContent>
        </Card>

        <Card className={stats.highRisk > 0 ? "border-red-300" : ""}>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-red-100 rounded-lg flex items-center justify-center">
              <Activity className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">High Risk</p>
              <p className="text-2xl font-bold">{stats.highRisk}</p>
            </div>
          </CardContent>
        </Card>

        <Card className={stats.withContraindications > 0 ? "border-red-300" : ""}>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-red-100 rounded-lg flex items-center justify-center">
              <TriangleAlert className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Contraindications</p>
              <p className="text-2xl font-bold">{stats.withContraindications}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="pre_payment" className="flex items-center gap-1">
              <CreditCard className="w-4 h-4" />
              Pre-Payment
            </TabsTrigger>
            <TabsTrigger value="new" className="flex items-center gap-1">
              <Users className="w-4 h-4" />
              Paid - New
            </TabsTrigger>
            <TabsTrigger value="pending" className="flex items-center gap-1">
              <Clock className="w-4 h-4" />
              In Triage
            </TabsTrigger>
            <TabsTrigger value="awaiting" className="flex items-center gap-1">
              <UserCheck className="w-4 h-4" />
              Awaiting Doctor
            </TabsTrigger>
            <TabsTrigger value="reports_pending" className="flex items-center gap-1">
              <FileText className="w-4 h-4" />
              Reports pending approval
              {pendingReports.length + wholeHealthCount > 0 && (
                <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">
                  {pendingReports.length + wholeHealthCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="pending_tests" className="flex items-center gap-1">
              <FlaskConical className="w-4 h-4" />
              Pending Tests
              {stats.pendingTests > 0 && (
                <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">{stats.pendingTests}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="member_programs" className="flex items-center gap-1">
              <DollarSign className="w-4 h-4" />
              Pre-Triage Queue
            </TabsTrigger>
            <TabsTrigger value="declined" className="flex items-center gap-1">
              <XCircle className="w-4 h-4" />
              Declined
              {stats.declined > 0 && (
                <Badge variant="destructive" className="ml-1 h-5 px-1.5 text-xs">{stats.declined}</Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search patients..."
              className="pl-10"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <TabsContent value="pre_payment" className="mt-4">
          <PatientList
            patients={filteredPatients}
            carePartners={carePartners}
            getStatusBadge={getStatusBadge}
            getTriageScoreColor={getTriageScoreColor}
            prePayment
          />
        </TabsContent>

        <TabsContent value="new" className="mt-4">
          <PatientList
            patients={filteredPatients}
            carePartners={carePartners}
            onStartTriage={handleStartTriage}
            onAssignCarePartner={handleAssignCarePartner}
            getStatusBadge={getStatusBadge}
            getTriageScoreColor={getTriageScoreColor}
            showAssignment
          />
        </TabsContent>

        <TabsContent value="pending" className="mt-4">
          <PatientList
            patients={filteredPatients}
            carePartners={carePartners}
            onOpenTriage={openTriageDialog}
            getStatusBadge={getStatusBadge}
            getTriageScoreColor={getTriageScoreColor}
          />
        </TabsContent>

        <TabsContent value="awaiting" className="mt-4">
          <PatientList
            patients={filteredPatients}
            carePartners={carePartners}
            getStatusBadge={getStatusBadge}
            getTriageScoreColor={getTriageScoreColor}
            viewOnly
          />
        </TabsContent>

        <TabsContent value="reports_pending" className="mt-4 space-y-8">
          <WholeHealthReviewQueue search={searchTerm} onCount={setWholeHealthCount} />
          <h3 className="text-base font-semibold">George&apos;s health reports</h3>
          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : pendingReports.filter((item) =>
              `${item.memberName} ${item.email}`.toLowerCase().includes(searchTerm.toLowerCase())
            ).length === 0 ? (
            <Card>
              <CardContent className="py-16 text-center text-muted-foreground">
                No holistic reports waiting for doctor approval.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {pendingReports
                .filter((item) =>
                  `${item.memberName} ${item.email}`.toLowerCase().includes(searchTerm.toLowerCase())
                )
                .map((item) => (
                  <Card key={item.userId}>
                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{item.memberName}</p>
                        <p className="text-sm text-muted-foreground">{item.email}</p>
                        <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                          <span>
                            Panel{" "}
                            {item.panelDate
                              ? new Date(item.panelDate).toLocaleDateString("en-AU")
                              : "—"}
                          </span>
                          <span>Score {item.overallHealthScore}</span>
                          <span className="capitalize">{item.approvalStatus.replaceAll("_", " ")}</span>
                          <span>{item.assignedDoctorName || "Unassigned"}</span>
                          {item.lastEditedByName ? <span>Edited by {item.lastEditedByName}</span> : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setReportDialog({ userId: item.userId, mode: "view" })}
                        >
                          View
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setReportDialog({ userId: item.userId, mode: "edit" })}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setReportDialog({ userId: item.userId, mode: "assign" })}
                        >
                          Assign doctor
                        </Button>
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/admin/crm/customers/${item.userId}`}>Member</Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="pending_tests" className="mt-4">
          <PatientList
            patients={filteredPatients}
            carePartners={carePartners}
            getStatusBadge={getStatusBadge}
            getTriageScoreColor={getTriageScoreColor}
            pendingTests
            onDeclinedAction={(patient, action) => {
              setSelectedPatient(patient);
              setDeclinedAction(action);
              setShowDeclinedActionDialog(true);
            }}
          />
        </TabsContent>

        <TabsContent value="member_programs" className="mt-4">
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : memberProgramItems.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                No pre-triage tasks awaiting care partner review.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {memberProgramItems.map((item) => {
                const hasBooking = Boolean(item.booking?.id);
                const hasDoctor = Boolean(item.booking?.doctorId || item.booking?.doctorName);
                const programBadgeKey =
                  item.purchase.programKey ||
                  item.purchase.programSlug ||
                  item.purchase.programLabel ||
                  item.purchase.label ||
                  "";
                const programBadgeLabel = programBadgeKey
                  ? enrolledProgramLabel(programBadgeKey)
                  : null;
                const upcomingAppointments = item.upcomingAppointments ?? [];
                const unlinkedUpcoming = upcomingAppointments.filter(
                  (appt) => appt.id !== item.booking?.id
                );
                const assignableUpcoming = upcomingAppointments.find(
                  (appt) => !appt.doctorId && !appt.doctorName
                );
                const patientLabel = item.patient
                  ? `${item.patient.firstName} ${item.patient.lastName}`
                  : "this member";
                const openAssignDoctor = (bookingId: string) => {
                  if (!item.patient) return;
                  setPreTriageAssignItem({
                    taskId: item.taskId,
                    bookingId,
                    patientName: patientLabel,
                  });
                  setPreTriageAssignDoctorId("");
                };
                return (
                  <Card key={item.taskId}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium">
                              {item.patient
                                ? `${item.patient.firstName} ${item.patient.lastName}`
                                : "Unknown member"}
                            </p>
                            {programBadgeLabel && (
                              <Badge
                                variant="outline"
                                className={`text-xs font-medium ${enrolledProgramBadgeClass(programBadgeKey)}`}
                              >
                                {programBadgeLabel}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {item.purchase.label ?? "Program purchase"}
                            {item.purchase.priceLabel ? ` · ${item.purchase.priceLabel}` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {item.purchase.source === "public_consult_booking"
                              ? "Public assessment + booking"
                              : item.purchase.source === "public_subscription"
                                ? "Public subscription checkout"
                              : item.purchase.source === "portal_biomarkers"
                                ? "Biomarkers panel"
                                : "In-portal program upsell"}
                            {item.purchase.panelTier ? ` · ${item.purchase.panelTier}` : ""}
                            {item.booking?.scheduledAt
                              ? ` · Linked consult ${new Date(item.booking.scheduledAt).toLocaleDateString("en-AU", {
                                  weekday: "short",
                                  day: "numeric",
                                  month: "short",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}`
                              : assignableUpcoming
                                ? ` · Booked consult (not linked) · Doctor unassigned`
                              : " · No linked appointment"}
                            {item.booking?.doctorName
                              ? ` · ${item.booking.doctorName}`
                              : hasBooking
                                ? " · Doctor unassigned"
                                : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {item.patient && !hasBooking && !assignableUpcoming && (
                            <Button
                              size="sm"
                              onClick={() =>
                                setPreTriageBookingItem({
                                  taskId: item.taskId,
                                  patient: item.patient!,
                                })
                              }
                            >
                              <Calendar className="mr-1.5 h-4 w-4" />
                              Book appointment
                            </Button>
                          )}
                          {item.patient && hasBooking && !hasDoctor && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openAssignDoctor(item.booking!.id)}
                            >
                              <Stethoscope className="mr-1.5 h-4 w-4" />
                              Assign doctor
                            </Button>
                          )}
                          {item.patient && !hasBooking && assignableUpcoming && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openAssignDoctor(assignableUpcoming.id)}
                            >
                              <Stethoscope className="mr-1.5 h-4 w-4" />
                              Assign doctor
                            </Button>
                          )}
                          {item.patient && hasBooking && (
                            <Button
                              size="sm"
                              variant={hasDoctor ? "default" : "outline"}
                              disabled={completingTaskId === item.taskId}
                              onClick={() =>
                                handleMarkPreTriageComplete(
                                  item.taskId,
                                  item.booking!.id,
                                  hasDoctor
                                )
                              }
                            >
                              {completingTaskId === item.taskId ? (
                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                              ) : (
                                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                              )}
                              Mark complete
                            </Button>
                          )}
                          {item.patient && (
                            <Button variant="outline" size="sm" asChild>
                              <Link href={`/admin/crm/customers/${item.patient.id}`}>View member</Link>
                            </Button>
                          )}
                        </div>
                      </div>

                      {upcomingAppointments.length > 0 && (
                        <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-sky-800">
                            Upcoming appointments
                          </p>
                          <div className="space-y-2">
                            {upcomingAppointments.map((appt) => {
                              const isLinked = item.booking?.id === appt.id;
                              const apptHasDoctor = Boolean(appt.doctorId || appt.doctorName);
                              const when = new Date(appt.scheduledAt).toLocaleString("en-AU", {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                                hour: "numeric",
                                minute: "2-digit",
                              });
                              return (
                                <div
                                  key={appt.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-100 bg-white/80 px-3 py-2"
                                >
                                  <div className="min-w-0 text-sm">
                                    <p className="font-medium text-sky-950">{when}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {appt.appointmentType === "VIDEO_CONSULT" ? "Video" : "Phone"}
                                      {" · "}
                                      {appt.status.replace(/_/g, " ")}
                                      {appt.doctorName
                                        ? ` · ${appt.doctorName}`
                                        : " · Doctor unassigned"}
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    {isLinked ? (
                                      <Badge
                                        variant="outline"
                                        className="border-green-300 bg-green-50 text-xs text-green-800"
                                      >
                                        Linked to this task
                                      </Badge>
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={linkingAppointmentId === appt.id}
                                        onClick={() =>
                                          handleUseExistingAppointment(
                                            item.taskId,
                                            appt.id,
                                            item.purchase.label || programBadgeLabel || undefined
                                          )
                                        }
                                      >
                                        {linkingAppointmentId === appt.id && (
                                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                        )}
                                        Link to task
                                      </Button>
                                    )}
                                    {item.patient && !apptHasDoctor && (
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => openAssignDoctor(appt.id)}
                                      >
                                        <Stethoscope className="mr-1.5 h-3.5 w-3.5" />
                                        Assign doctor
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {!hasBooking && unlinkedUpcoming.length > 0 && (
                            <p className="mt-2 text-xs text-sky-800/80">
                              Assign a doctor to the booked consult, or link it to this Pre-Triage
                              task so care stays on one appointment.
                            </p>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="declined" className="mt-4">
          <PatientList
            patients={filteredPatients}
            carePartners={carePartners}
            getStatusBadge={getStatusBadge}
            getTriageScoreColor={getTriageScoreColor}
            declined
            onDeclinedAction={(patient, action) => {
              setSelectedPatient(patient);
              setDeclinedAction(action);
              setShowDeclinedActionDialog(true);
            }}
          />
        </TabsContent>
      </Tabs>

      {/* Triage Dialog */}
      <Dialog open={showTriageDialog} onOpenChange={setShowTriageDialog}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 flex-wrap">
              <FileText className="w-5 h-5" />
              Triage: {selectedPatient?.firstName} {selectedPatient?.lastName}
              {selectedPatient?.enrolledPrograms && selectedPatient.enrolledPrograms.length > 0 && (
                <span className="ml-1">
                  <EnrolledProgramBadges programs={selectedPatient.enrolledPrograms} />
                </span>
              )}
            </DialogTitle>
            <DialogDescription>
              Review patient data and prepare brief for doctor approval
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-hidden">
            <ScrollArea className="h-[60vh] pr-4">
              <div className="space-y-6">
                {/* Patient Summary */}
                {selectedPatient && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">Patient Summary</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="mb-4 flex flex-wrap items-center gap-2">
                        <span className="text-sm text-muted-foreground">Programs</span>
                        <EnrolledProgramBadges programs={selectedPatient.enrolledPrograms} />
                      </div>

                      <div
                        className={`mb-4 rounded-lg border p-3 ${
                          selectedPatient.consultationDate
                            ? "border-sky-200 bg-sky-50/80"
                            : "border-amber-200 bg-amber-50/80"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <Calendar
                            className={`mt-0.5 h-5 w-5 shrink-0 ${
                              selectedPatient.consultationDate ? "text-sky-700" : "text-amber-700"
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm font-semibold ${
                                selectedPatient.consultationDate ? "text-sky-900" : "text-amber-900"
                              }`}
                            >
                              {selectedPatient.consultationDate
                                ? "Booked appointment"
                                : "No appointment booked"}
                            </p>
                            {selectedPatient.consultationDate ? (
                              <div className="mt-1 space-y-1 text-sm text-sky-900/90">
                                <p>
                                  {new Date(selectedPatient.consultationDate).toLocaleString(
                                    "en-AU",
                                    {
                                      weekday: "short",
                                      day: "numeric",
                                      month: "short",
                                      year: "numeric",
                                      hour: "numeric",
                                      minute: "2-digit",
                                    }
                                  )}
                                  {selectedPatient.consultationAppointmentType
                                    ? ` · ${
                                        selectedPatient.consultationAppointmentType ===
                                        "VIDEO_CONSULT"
                                          ? "Video"
                                          : "Phone"
                                      }`
                                    : ""}
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  {selectedPatient.consultationStatus && (
                                    <Badge variant="outline" className="bg-white text-xs">
                                      {selectedPatient.consultationStatus.replace(/_/g, " ")}
                                    </Badge>
                                  )}
                                  {selectedPatient.consultationDoctorName ? (
                                    <span className="text-xs font-medium">
                                      {selectedPatient.consultationDoctorName}
                                    </span>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="border-amber-300 bg-amber-50 text-xs text-amber-800"
                                    >
                                      Doctor unassigned
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <p className="mt-1 text-sm text-amber-900/80">
                                Book an appointment from Pre-Triage Queue or Bookings before sending
                                to the doctor.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                        <div>
                          <span className="text-muted-foreground">Age:</span>
                          <span className="ml-2 font-medium">{selectedPatient.age || "N/A"}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Gender:</span>
                          <span className="ml-2 font-medium">{selectedPatient.gender}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">BMI:</span>
                          <span className="ml-2 font-medium">{formatBmi(selectedPatient.bmi)}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Weight:</span>
                          <span className="ml-2 font-medium">{selectedPatient.currentWeight || "N/A"} kg</span>
                        </div>
                      </div>

                      {/* Clinical risk */}
                      {selectedPatient.clinicalRisk?.reasons?.length > 0 ? (
                        <div className={`mt-4 p-3 rounded-lg border ${
                          selectedPatient.clinicalRisk.level === "HIGH"
                            ? "bg-red-50 border-red-200"
                            : "bg-amber-50 border-amber-200"
                        }`}>
                          <div className={`flex items-center gap-2 ${
                            selectedPatient.clinicalRisk.level === "HIGH" ? "text-red-700" : "text-amber-800"
                          }`}>
                            <AlertTriangle className="w-5 h-5" />
                            <span className="font-semibold">
                              {getClinicalRiskLabel(selectedPatient.clinicalRisk.level)}
                            </span>
                          </div>
                          <ul className="text-sm mt-2 space-y-1 list-disc pl-5">
                            {selectedPatient.clinicalRisk.reasons.map((reason) => (
                              <li key={reason}>{reason}</li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800">
                          Routine intake — no high-risk flags on the quiz.
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Quiz Assessment Summary */}
                {selectedPatient?.assessment && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <ClipboardList className="w-4 h-4" />
                        Health Assessment (Quiz)
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div>
                          <span className="text-muted-foreground">Height:</span>
                          <span className="ml-1 font-medium">{selectedPatient.assessment.height || "—"} cm</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Goal:</span>
                          <span className="ml-1 font-medium">{selectedPatient.assessment.weightLossGoal || "—"}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Target:</span>
                          <span className="ml-1 font-medium">{selectedPatient.assessment.targetWeight || "—"} kg</span>
                        </div>
                        {selectedPatient.intakePayment && (
                          <div>
                            <span className="text-muted-foreground">First month:</span>
                            <span className="ml-1 font-medium">
                              {selectedPatient.intakePayment.status === "PAID"
                                ? `Paid${selectedPatient.intakePayment.amountAud ? ` $${selectedPatient.intakePayment.amountAud}` : ""}`
                                : selectedPatient.intakePayment.status}
                            </span>
                          </div>
                        )}
                      </div>
                      {selectedPatient.assessment.motivations.length > 0 && (
                        <div>
                          <span className="text-muted-foreground">Motivations:</span>
                          <p className="mt-1">{selectedPatient.assessment.motivations.join(", ")}</p>
                        </div>
                      )}
                      {selectedPatient.assessment.currentMedications.filter(m => m && !m.toLowerCase().includes("none")).length > 0 && (
                        <div>
                          <span className="text-muted-foreground">Medications:</span>
                          <p className="mt-1">{selectedPatient.assessment.currentMedications.join(", ")}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Medical Conditions */}
                {selectedPatient && selectedPatient.medicalConditions.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Pill className="w-4 h-4" />
                        Medical Conditions
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2">
                        {selectedPatient.medicalConditions.map((condition) => (
                          <div
                            key={condition.id}
                            className={`p-3 rounded-lg border ${condition.isSevere ? "bg-red-50 border-red-200" : "bg-gray-50"}`}
                          >
                            <div className="flex items-start justify-between">
                              <div>
                                <span className={`font-medium ${condition.isSevere ? "text-red-700" : ""}`}>
                                  {condition.isSevere && <AlertCircle className="w-4 h-4 inline mr-1" />}
                                  {condition.title}
                                </span>
                                <p className="text-sm text-muted-foreground mt-1">{condition.content}</p>
                              </div>
                              {condition.isSevere && (
                                <Badge variant="destructive" className="text-xs">Severe</Badge>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Triage Score */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Triage Assessment</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label>Triage Score (0-100)</Label>
                      <div className="flex items-center gap-4 mt-2">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={triageScore}
                          onChange={(e) => setTriageScore(Number(e.target.value))}
                          className="w-24"
                        />
                        <div className={`px-3 py-1 rounded-full text-sm font-medium ${getClinicalRiskColor(selectedPatient?.clinicalRisk?.level)}`}>
                          {getClinicalRiskLabel(selectedPatient?.clinicalRisk?.level)}
                        </div>
                      </div>
                    </div>

                    <div>
                      <Label>Assign to Doctor for Review</Label>
                      <Select value={selectedDoctor} onValueChange={setSelectedDoctor}>
                        <SelectTrigger className="mt-2">
                          <SelectValue placeholder="Select doctor..." />
                        </SelectTrigger>
                        <SelectContent>
                          {doctors.map((doc) => (
                            <SelectItem key={doc.id} value={doc.id}>
                              Dr. {doc.firstName} {doc.lastName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label>Recommendation</Label>
                      <Select value={recommendation} onValueChange={setRecommendation}>
                        <SelectTrigger className="mt-2">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="approve">Recommend Approval</SelectItem>
                          <SelectItem value="review">Needs Careful Review</SelectItem>
                          <SelectItem value="decline">Recommend Decline</SelectItem>
                          <SelectItem value="defer">Recommend Deferral</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </CardContent>
                </Card>

                {/* Patient Brief */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Patient Brief for Doctor</CardTitle>
                    <CardDescription>Edit the brief that will be sent to the reviewing doctor</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Textarea
                      value={patientBrief}
                      onChange={(e) => setPatientBrief(e.target.value)}
                      className="min-h-[200px] font-mono text-sm"
                    />

                    <div>
                      <Label>Additional Care Partner Notes</Label>
                      <Textarea
                        value={carePartnerNotes}
                        onChange={(e) => setCarePartnerNotes(e.target.value)}
                        placeholder="Add any observations or concerns not covered in the brief..."
                        className="mt-2"
                        rows={3}
                      />
                    </div>
                  </CardContent>
                </Card>
              </div>
            </ScrollArea>
          </div>

          <Separator className="my-4" />

          <DialogFooter className="flex-shrink-0">
            <div className="flex items-center justify-between w-full">
              <Button
                variant="destructive"
                onClick={() => {
                  setShowEscalationDialog(true);
                }}
              >
                <AlertTriangle className="w-4 h-4 mr-2" />
                Escalate
              </Button>

              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setShowTriageDialog(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={handleCompleteTriage}
                  disabled={processing || !selectedDoctor}
                  className="bg-emerald-600 hover:bg-emerald-700"
                >
                  {processing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  <Send className="w-4 h-4 mr-2" />
                  Complete & Send to Doctor
                </Button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Escalation Dialog */}
      <Dialog open={showEscalationDialog} onOpenChange={setShowEscalationDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" />
              Escalate Patient
            </DialogTitle>
            <DialogDescription>
              This will immediately notify all doctors and flag the patient for urgent review
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div>
              <Label>Escalation Reason</Label>
              <Select value={escalationReason} onValueChange={setEscalationReason}>
                <SelectTrigger className="mt-2">
                  <SelectValue placeholder="Select reason..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="eating_disorder">History of Eating Disorder</SelectItem>
                  <SelectItem value="pregnancy">Pregnancy or Planning Pregnancy</SelectItem>
                  <SelectItem value="pancreatitis">History of Pancreatitis</SelectItem>
                  <SelectItem value="thyroid_cancer">Personal/Family History Thyroid Cancer</SelectItem>
                  <SelectItem value="severe_kidney">Severe Kidney Disease</SelectItem>
                  <SelectItem value="severe_liver">Severe Liver Disease</SelectItem>
                  <SelectItem value="type1_diabetes">Type 1 Diabetes</SelectItem>
                  <SelectItem value="multiple_conditions">Multiple High-Risk Conditions</SelectItem>
                  <SelectItem value="other">Other (specify in notes)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Additional Details</Label>
              <Textarea
                value={carePartnerNotes}
                onChange={(e) => setCarePartnerNotes(e.target.value)}
                placeholder="Provide additional context for the escalation..."
                className="mt-2"
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEscalationDialog(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleEscalate}
              disabled={processing || !escalationReason}
            >
              {processing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Confirm Escalation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Declined Patient Action Dialog */}
      <Dialog open={showDeclinedActionDialog} onOpenChange={setShowDeclinedActionDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {declinedAction === "email" && <><MailWarning className="w-5 h-5 text-red-500" /> Send Decline Email</>}
              {declinedAction === "call" && <><PhoneCall className="w-5 h-5 text-blue-500" /> Schedule Patient Call</>}
              {declinedAction === "refund" && <><DollarSign className="w-5 h-5 text-green-500" /> Initiate Refund</>}
              {declinedAction === "review" && <><RefreshCcw className="w-5 h-5 text-amber-500" /> Schedule Re-review</>}
            </DialogTitle>
            <DialogDescription>
              {selectedPatient && `Patient: ${selectedPatient.firstName} ${selectedPatient.lastName}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {declinedAction === "email" && (
              <>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
                  <strong>Note:</strong> This will send a compassionate decline email to the patient explaining their options.
                </div>
                <div>
                  <Label>Email Message (optional customization)</Label>
                  <Textarea
                    value={declineEmailContent}
                    onChange={(e) => setDeclineEmailContent(e.target.value)}
                    placeholder="Add any personalized message to include in the decline email..."
                    className="mt-2"
                    rows={4}
                  />
                </div>
              </>
            )}

            {declinedAction === "call" && (
              <>
                <div>
                  <Label>Call Purpose</Label>
                  <Select defaultValue="decline_discussion">
                    <SelectTrigger className="mt-2">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="decline_discussion">Discuss Decline Decision</SelectItem>
                      <SelectItem value="alternative_options">Discuss Alternative Options</SelectItem>
                      <SelectItem value="gp_referral">Arrange GP Referral</SelectItem>
                      <SelectItem value="reapplication">Discuss Reapplication Process</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Call Notes / Talking Points</Label>
                  <Textarea
                    value={callNotes}
                    onChange={(e) => setCallNotes(e.target.value)}
                    placeholder="Notes for the call..."
                    className="mt-2"
                    rows={3}
                  />
                </div>
              </>
            )}

            {declinedAction === "refund" && (
              <>
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                  <strong>Warning:</strong> This will initiate a full refund of the consultation fee to the patient&apos;s original payment method.
                </div>
                <div className="text-sm text-muted-foreground">
                  <p>Refund will be processed within 5-10 business days.</p>
                  <p className="mt-2">Patient will receive an email confirmation of the refund.</p>
                </div>
              </>
            )}

            {declinedAction === "review" && (
              <>
                <div>
                  <Label>Re-review Date</Label>
                  <Input
                    type="date"
                    value={reviewDate}
                    onChange={(e) => setReviewDate(e.target.value)}
                    className="mt-2"
                    min={new Date().toISOString().split("T")[0]}
                  />
                </div>
                <div>
                  <Label>Reason for Re-review</Label>
                  <Select defaultValue="health_change">
                    <SelectTrigger className="mt-2">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="health_change">Health Circumstances Changed</SelectItem>
                      <SelectItem value="test_results">New Test Results Available</SelectItem>
                      <SelectItem value="medication_change">Medication Changes</SelectItem>
                      <SelectItem value="patient_request">Patient Request</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Notes</Label>
                  <Textarea
                    value={callNotes}
                    onChange={(e) => setCallNotes(e.target.value)}
                    placeholder="Additional notes for the re-review..."
                    className="mt-2"
                    rows={2}
                  />
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowDeclinedActionDialog(false);
              setDeclinedAction(null);
              setDeclineEmailContent("");
              setCallNotes("");
              setReviewDate("");
            }}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (!selectedPatient) return;
                setProcessing(true);
                try {
                  const res = await fetch("/api/admin/declined-actions", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      userId: selectedPatient.id,
                      action: declinedAction,
                      emailContent: declineEmailContent,
                      callNotes,
                      reviewDate,
                    }),
                  });
                  if (res.ok) {
                    toast.success(
                      declinedAction === "email" ? "Decline email sent" :
                      declinedAction === "call" ? "Call scheduled" :
                      declinedAction === "refund" ? "Refund initiated" :
                      "Re-review scheduled"
                    );
                    setShowDeclinedActionDialog(false);
                    setDeclinedAction(null);
                    fetchTriageQueue();
                  } else {
                    const error = await res.json();
                    toast.error(error.error || "Action failed");
                  }
                } catch (error) {
                  console.error("Error:", error);
                  toast.error("Action failed");
                } finally {
                  setProcessing(false);
                }
              }}
              disabled={processing || (declinedAction === "review" && !reviewDate)}
              className={declinedAction === "refund" ? "bg-red-600 hover:bg-red-700" : ""}
            >
              {processing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {declinedAction === "email" && "Send Email"}
              {declinedAction === "call" && "Schedule Call"}
              {declinedAction === "refund" && "Confirm Refund"}
              {declinedAction === "review" && "Schedule Re-review"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <HolisticReportReviewDialog
        open={Boolean(reportDialog)}
        onOpenChange={(open) => {
          if (!open) setReportDialog(null);
        }}
        userId={reportDialog?.userId || null}
        mode={reportDialog?.mode || "view"}
        role={user?.role || "ADMIN"}
        doctors={reportDoctors}
        onChanged={fetchTriageQueue}
      />

      <NewBookingDialog
        open={Boolean(preTriageBookingItem)}
        onOpenChange={(open) => {
          if (!open) setPreTriageBookingItem(null);
        }}
        doctors={doctors}
        preselectedMember={
          preTriageBookingItem
            ? {
                id: preTriageBookingItem.patient.id,
                firstName: preTriageBookingItem.patient.firstName,
                lastName: preTriageBookingItem.patient.lastName,
                email: preTriageBookingItem.patient.email,
              }
            : null
        }
        onSuccess={async (booking) => {
          const taskId = preTriageBookingItem?.taskId;
          if (!taskId || !booking?.id) {
            setPreTriageBookingItem(null);
            fetchTriageQueue();
            return;
          }
          let handedOff = false;
          try {
            const result = await linkPreTriageBooking(taskId, booking.id);
            if (result.autoCompleted || result.completed) {
              const n = result.completedTaskIds?.length ?? 1;
              toast.success(
                n > 1
                  ? `Appointment booked — moved ${n} items to Awaiting Doctor`
                  : "Appointment booked — moved to Awaiting Doctor"
              );
              handedOff = true;
              setActiveTab("awaiting");
              return;
            }
            toast.success("Appointment linked to pre-triage task");
          } catch (error) {
            toast.error(
              error instanceof Error
                ? error.message
                : "Booking created but could not link to pre-triage task"
            );
          } finally {
            setPreTriageBookingItem(null);
            if (!handedOff) fetchTriageQueue();
          }
        }}
      />

      <Dialog
        open={Boolean(preTriageAssignItem)}
        onOpenChange={(open) => {
          if (!open) {
            setPreTriageAssignItem(null);
            setPreTriageAssignDoctorId("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign doctor</DialogTitle>
            <DialogDescription>
              Assign a doctor to {preTriageAssignItem?.patientName || "this member"}&apos;s
              consultation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label>Doctor</Label>
            <Select value={preTriageAssignDoctorId} onValueChange={setPreTriageAssignDoctorId}>
              <SelectTrigger>
                <SelectValue placeholder="Select doctor" />
              </SelectTrigger>
              <SelectContent>
                {doctors.map((doc) => (
                  <SelectItem key={doc.id} value={doc.id}>
                    Dr. {doc.firstName} {doc.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setPreTriageAssignItem(null);
                setPreTriageAssignDoctorId("");
              }}
              disabled={preTriageAssigning}
            >
              Cancel
            </Button>
            <Button
              onClick={handlePreTriageAssignDoctor}
              disabled={preTriageAssigning || !preTriageAssignDoctorId}
            >
              {preTriageAssigning && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Assign doctor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Patient List Component
interface PatientListProps {
  patients: Patient[];
  carePartners: CarePartner[];
  onStartTriage?: (patientId: string) => void;
  onOpenTriage?: (patient: Patient) => void;
  onAssignCarePartner?: (patientId: string, carePartnerId: string) => void;
  onDeclinedAction?: (patient: Patient, action: "email" | "call" | "refund" | "review") => void;
  getStatusBadge: (status: string) => React.ReactNode;
  getTriageScoreColor: (score: number | null) => string;
  showAssignment?: boolean;
  viewOnly?: boolean;
  prePayment?: boolean;
  declined?: boolean;
  pendingTests?: boolean;
}

function PatientList({
  patients,
  carePartners,
  onStartTriage,
  onOpenTriage,
  onAssignCarePartner,
  onDeclinedAction,
  getStatusBadge,
  getTriageScoreColor: _getTriageScoreColor,
  showAssignment,
  viewOnly,
  prePayment,
  declined,
  pendingTests,
}: PatientListProps) {
  if (patients.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto mb-4" />
          <p className="text-lg font-medium">No patients in this queue</p>
          <p className="text-muted-foreground">Check other tabs or refresh</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {patients.map((patient) => (
        <Card
          key={patient.id}
          className={`hover:shadow-md transition-shadow ${patient.hasContraindications ? "border-red-300" : ""}`}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <Avatar className="w-12 h-12">
                  <AvatarFallback className={`text-lg ${patient.hasContraindications ? "bg-red-100 text-red-700" : "bg-primary/10 text-primary"}`}>
                    {patient.firstName[0]}{patient.lastName[0]}
                  </AvatarFallback>
                </Avatar>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{patient.firstName} {patient.lastName}</span>
                    {getStatusBadge(patient.journeyStatus)}
                    <EnrolledProgramBadges programs={patient.enrolledPrograms} empty="" />
                    {patient.hasContraindications && (
                      <Badge variant="destructive" className="text-xs">
                        <AlertTriangle className="w-3 h-3 mr-1" />
                        Alert
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
                    <span className="flex items-center gap-1">
                      <Mail className="w-3 h-3" />
                      {patient.email}
                    </span>
                    {patient.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        {patient.phone}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4">
                {/* Metrics */}
                <div className="text-right text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">BMI:</span>
                    <span className="font-medium">{formatBmi(patient.bmi)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Age:</span>
                    <span className="font-medium">{patient.age || "N/A"}</span>
                  </div>
                </div>

                {/* Clinical risk */}
                <div className={`px-3 py-2 rounded-lg text-center min-w-[7.5rem] ${clinicalRiskColor(patient.clinicalRisk?.level)}`}>
                  <div className="text-xs font-medium">{clinicalRiskLabel(patient.clinicalRisk?.level)}</div>
                  {patient.clinicalRisk?.reasons?.[0] ? (
                    <div className="text-[10px] leading-tight mt-1 max-w-[9rem] line-clamp-2">
                      {patient.clinicalRisk.reasons[0]}
                      {patient.clinicalRisk.reasons.length > 1
                        ? ` +${patient.clinicalRisk.reasons.length - 1}`
                        : ""}
                    </div>
                  ) : (
                    <div className="text-[10px] mt-0.5 opacity-80">No flags</div>
                  )}
                </div>

                {/* Medical conditions count */}
                {patient.medicalConditions.length > 0 && (
                  <Badge variant="outline" className="flex items-center gap-1">
                    <Pill className="w-3 h-3" />
                    {patient.medicalConditions.length}
                  </Badge>
                )}

                {/* Actions */}
                {prePayment && (
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-amber-600 border-amber-300">
                      Awaiting Payment
                    </Badge>
                    <Link href={`/admin/crm/customers/${patient.id}`}>
                      <Button variant="outline" size="sm">
                        View Profile
                        <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </Link>
                  </div>
                )}

                {showAssignment && (
                  <div className="flex items-center gap-2">
                    <Select
                      value={patient.assignedCarePartnerId || ""}
                      onValueChange={(value) => onAssignCarePartner?.(patient.id, value)}
                    >
                      <SelectTrigger className="w-40">
                        <SelectValue placeholder="Assign CP..." />
                      </SelectTrigger>
                      <SelectContent>
                        {carePartners.map((cp) => (
                          <SelectItem key={cp.id} value={cp.id}>
                            {cp.firstName} {cp.lastName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button onClick={() => onStartTriage?.(patient.id)}>
                      Start Triage
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                  </div>
                )}

                {!showAssignment && !viewOnly && !prePayment && (
                  <div className="flex items-center gap-2">
                    <Link href={`/admin/crm/customers/${patient.id}`}>
                      <Button variant="outline" size="sm">
                        <User className="w-4 h-4 mr-1" />
                        Full Profile
                      </Button>
                    </Link>
                    <Button onClick={() => onOpenTriage?.(patient)}>
                      <FileText className="w-4 h-4 mr-2" />
                      Review & Brief
                    </Button>
                  </div>
                )}

                {viewOnly && (
                  <Link href={`/admin/crm/customers/${patient.id}`}>
                    <Button variant="outline">
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </Link>
                )}

                {/* Declined Patient Actions */}
                {declined && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onDeclinedAction?.(patient, "email")}
                    >
                      <MailWarning className="w-4 h-4 mr-1" />
                      Send Decline Email
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onDeclinedAction?.(patient, "call")}
                    >
                      <PhoneCall className="w-4 h-4 mr-1" />
                      Schedule Call
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onDeclinedAction?.(patient, "review")}
                    >
                      <RefreshCcw className="w-4 h-4 mr-1" />
                      Schedule Re-review
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onDeclinedAction?.(patient, "refund")}
                      className="text-red-600 hover:text-red-700"
                    >
                      <DollarSign className="w-4 h-4 mr-1" />
                      Initiate Refund
                    </Button>
                    <Link href={`/admin/crm/customers/${patient.id}`}>
                      <Button variant="outline" size="sm">
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </Link>
                  </div>
                )}

                {/* Pending Tests Actions */}
                {pendingTests && (
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200">
                      <TestTube className="w-3 h-3 mr-1" />
                      Awaiting Blood Tests
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onDeclinedAction?.(patient, "call")}
                    >
                      <PhoneCall className="w-4 h-4 mr-1" />
                      Follow Up
                    </Button>
                    <Link href={`/admin/crm/customers/${patient.id}`}>
                      <Button variant="default" size="sm">
                        <FlaskConical className="w-4 h-4 mr-1" />
                        Upload Results
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
