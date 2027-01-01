"use client";

import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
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
  Phone,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  AlertTriangle,
  Calendar,
  Scale,
  User,
  Stethoscope,
  ClipboardList,
  FlaskConical,
  Heart,
  Activity,
  ChevronRight,
  RefreshCw,
  Users,
  MessageSquare,
  FileText,
  TrendingUp,
  Sparkles,
  AlertCircle,
  Download,
  Mail,
  Flower2,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { PathologyReferralDialog } from "@/components/admin/PathologyReferralDialog";
import { PathologyReferralFormFields } from "@/components/admin/pathology/PathologyReferralFormFields";
import {
  usePathologyReferralForm,
  type PathologyReferralPatientInput,
} from "@/components/admin/pathology/usePathologyReferralForm";
import { format, isToday, isTomorrow, isPast, formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { MemberWeightPlanPanel } from "@/components/admin/MemberWeightPlanPanel";
import { HolisticReportReviewDialog } from "@/components/admin/HolisticReportReviewDialog";
import { WholeHealthReviewQueue } from "@/components/admin/WholeHealthReviewQueue";
import { EnrolledProgramBadges } from "@/components/admin/EnrolledProgramBadges";
import { MemberHairLossQuestionnaire } from "@/components/admin/quiz-assessment/MemberHairLossQuestionnaire";
import { MemberMensSexualQuestionnaire } from "@/components/admin/quiz-assessment/MemberMensSexualQuestionnaire";
import { MemberWomensWellnessQuestionnaire } from "@/components/admin/quiz-assessment/MemberWomensWellnessQuestionnaire";
import {
  HAIR_LOSS_MEDICATION_SUGGESTIONS,
  MENS_ED_MEDICATION_SUGGESTIONS,
  WOMENS_WELLNESS_MEDICATION_SUGGESTIONS,
  defaultDoctorProgramTab,
  hasDoctorProgram,
  hasMembershipEnrollment,
  prescriptionCategoryFromProgramTab,
  type DoctorProgramTab,
} from "@/lib/admin/doctor-consult-programs";
import type { EnrolledProgram } from "@/lib/triage/enrolled-programs";
import { useAuth } from "@/contexts/AuthContext";

// Types
interface Consultation {
  id: string;
  scheduledAt: string;
  duration: number;
  status: string;
  completedAt: string | null;
  appointmentType: string;
  doctorId: string | null;
  doctorName: string | null;
  patientPhone: string | null;
  patientBmi: number | null;
  riskFlags: string[];
  selectedPlan: string | null;
  patient: {
    id: string;
    firstName: string;
    lastName: string;
    fullName: string;
    email: string;
    phone: string | null;
    dateOfBirth: string | null;
    gender: string;
    journeyStatus: string;
    approvalStatus: string;
    triageScore: number | null;
    currentWeight: number | null;
    healthProfile: {
      systolicBP: number | null;
      diastolicBP: number | null;
      onBPMedication: boolean;
    } | null;
    medicalNotes: Array<{
      id: string;
      title: string;
      content: string;
      createdAt: string;
      isPinned: boolean;
    }>;
  };
  notes: string | null;
  isCallCompleted: boolean;
  isAwaitingDecision: boolean;
  isPast: boolean;
  enrolledPrograms?: EnrolledProgram[];
}

interface PatientBrief {
  patient: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    age: number | null;
    gender: string;
    address: string;
    dateOfBirth: string | null;
  };
  status: {
    journeyStatus: string;
    approvalStatus: string;
    triageScore: number | null;
    selectedPlan: string | null;
  };
  metrics: {
    currentWeight: number | null;
    startWeight: number | null;
    targetWeight: number | null;
    height: number | null;
    bmi: number | null;
    bmiCategory: string | null;
  };
  healthProfile: {
    bloodPressure: {
      systolic: number | null;
      diastolic: number | null;
      onMedication: boolean;
    } | null;
    smokingStatus: string;
    familyHistoryCVD: boolean;
  };
  medicalHistory: {
    conditions: {
      metabolic: string[];
      digestive: string[];
      cardiovascular: string[];
      mentalHealth: string[];
      serious: string[];
    };
    currentMedications: string[];
    hasContraindications: boolean;
  };
  riskAssessment: {
    riskFlags: string[];
    riskLevel: string;
    triageScore: number | null;
    recommendation: string;
  };
  patientGoals: {
    weightLossGoal: string;
    motivations: string[];
    previousAttempts: string[];
    previousTreatment?: string;
    exerciseFrequency?: string;
    waistMeasurement?: string;
    startTiming?: string;
    otherGoals?: string[];
  };
  clinicalNotes: Array<{
    id: string;
    title: string;
    content: string;
    category: string;
    isPinned: boolean;
    createdAt: string;
    author: string | null;
  }>;
  activeConsultation: {
    id: string;
    scheduledAt: string;
    status: string;
    doctorName: string | null;
    selectedPlan: string | null;
    patientBmi: number | null;
    riskFlags: string[];
    scheduleHistory: Array<{
      action: string;
      summary: string;
      reason: string | null;
      changedBy: string;
      changedAt: string;
    }>;
  } | null;
  onboardingTask: {
    id: string;
    status: string;
    dueDate: string | null;
    completedAt: string | null;
  } | null;
  urls: {
    memberProfile: string;
    doctorBrief: string;
  };
  enrolledPrograms?: EnrolledProgram[];
  hairBrief?: {
    enrolled: boolean;
    submittedAt: string | null;
    surveyData: Record<string, unknown>;
  };
  sexualBrief?: {
    enrolled: boolean;
    submittedAt: string | null;
    surveyData: Record<string, unknown>;
  };
  womensBrief?: {
    enrolled: boolean;
    submittedAt: string | null;
    surveyData: Record<string, unknown>;
  };
}

// Update DecisionOptions interface to remove medications and add medicationForms
interface DecisionOptions {
  medicationForms: string[];
  declineReasons: Array<{ id: string; text: string }>;
  bloodTests: Array<{
    id: string;
    name: string;
    description: string;
    reason: string;
  }>;
  followUpOptions: Array<{ id: string; label: string }>;
  repeatsOptions: Array<{ value: number; label: string }>;
  frequencyOptions: Array<{ id: string; label: string }>;
  quantityUnits: string[];
}

// Patient type for My Patients tab
interface DoctorPatient {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string | null;
  age: number | null;
  gender: string;
  journeyStatus: string;
  approvalStatus: string;
  subscriptionStatus: string;
  subscriptionTier: string | null;
  triageScore: number | null;
  currentWeight: number | null;
  targetWeight: number | null;
  bmi: number | null;
  createdAt: string;
  consultation: {
    id: string;
    scheduledAt: string;
    status: string;
    completedAt: string | null;
    selectedPlan: string | null;
  } | null;
  prescription: {
    id: string;
    medicationName: string;
    status: string;
    scriptStatus: string;
  } | null;
}

// Care Communication type
interface CareCommunication {
  id: string;
  userId: string;
  patientName: string;
  type: string;
  priority: string | null;
  subject: string | null;
  notes: string | null;
  status: string;
  dueDate: string | null;
  createdAt: string;
}

export default function DoctorDashboardPage() {
  const { user } = useAuth();
  // Main view state
  const [mainView, setMainView] = useState<"consultations" | "patients" | "care-comms" | "reports">("consultations");
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedConsultation, setSelectedConsultation] = useState<Consultation | null>(null);
  const [patientBrief, setPatientBrief] = useState<PatientBrief | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [decisionOptions, setDecisionOptions] = useState<DecisionOptions | null>(null);
  const [showDecisionDialog, setShowDecisionDialog] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState("all");
  const [programConsultTab, setProgramConsultTab] = useState<DoctorProgramTab>("MEMBERSHIP");
  const [counts, setCounts] = useState({
    total: 0,
    pending: 0,
    awaitingDecision: 0,
    completed: 0,
    todayCount: 0,
  });

  // My Patients state
  const [patients, setPatients] = useState<DoctorPatient[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(false);
  const [patientStats, setPatientStats] = useState({
    totalPatients: 0,
    activePatients: 0,
    pendingApproval: 0,
    approved: 0,
    declined: 0,
    pendingCareComms: 0,
    highPriorityCareComms: 0,
  });

  // Care Communications state
  const [careCommunications, setCareCommunications] = useState<CareCommunication[]>([]);
  const [loadingCareComs, setLoadingCareComs] = useState(false);
  const [pendingReports, setPendingReports] = useState<
    Array<{
      userId: string;
      memberName: string;
      email: string;
      panelDate: string | null;
      generatedAt: string;
      assignedDoctorName: string | null;
      approvalStatus: string;
      overallHealthScore: number;
    }>
  >([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [reportDialogUserId, setReportDialogUserId] = useState<string | null>(null);

  // Decision form state
  const [decisionType, setDecisionType] = useState<"APPROVED" | "DECLINED" | "APPROVED_PENDING_TESTS" | "APPROVED_NO_TREATMENT" | null>(null);
  const [consultationCompleted, setConsultationCompleted] = useState(false);
  const [clinicalNotes, setClinicalNotes] = useState("");
  // Manual medication entry fields
  const [medicationName, setMedicationName] = useState("");
  const [medicationGenericName, setMedicationGenericName] = useState("");
  const [medicationStrength, setMedicationStrength] = useState("");
  const [medicationForm, setMedicationForm] = useState("");
  const [medicationDosage, setMedicationDosage] = useState("");
  const [medicationFrequency, setMedicationFrequency] = useState("");
  const [medicationQuantity, setMedicationQuantity] = useState("");
  const [medicationQuantityUnit, setMedicationQuantityUnit] = useState("");
  const [repeats, setRepeats] = useState(2);
  const [contraindicationsReviewed, setContraindicationsReviewed] = useState(false);
  const [patientCounsellingDocumented, setPatientCounsellingDocumented] = useState(false);
  const [followUpTiming, setFollowUpTiming] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const [declineReasonOther, setDeclineReasonOther] = useState("");
  const [safeNextStepGuidance, setSafeNextStepGuidance] = useState("");
  const [carePartnerFollowUpRequired, setCarePartnerFollowUpRequired] = useState(true);
  const [gpReferralSuggested, setGpReferralSuggested] = useState(false);
  const [treatmentMustWaitForResults, setTreatmentMustWaitForResults] = useState(true);
  const [testFollowUpTimeframe, setTestFollowUpTimeframe] = useState("2 weeks");

  // Care-partner onboarding completion (welcome call / program walkthrough)
  const [onboardingNotes, setOnboardingNotes] = useState("");
  const [activateProgramOnComplete, setActivateProgramOnComplete] = useState(true);
  const [processingOnboarding, setProcessingOnboarding] = useState(false);
  const [showPathologyReferral, setShowPathologyReferral] = useState(false);

  const pendingTestsPatient = useMemo<PathologyReferralPatientInput>(
    () => ({
      id: selectedConsultation?.patient.id ?? "",
      fullName: selectedConsultation?.patient.fullName ?? "",
      email: selectedConsultation?.patient.email ?? "",
      dateOfBirth: selectedConsultation?.patient.dateOfBirth ?? patientBrief?.patient.dateOfBirth ?? null,
      address: patientBrief?.patient.address ?? "",
      phone: selectedConsultation?.patient.phone ?? patientBrief?.patient.phone ?? null,
      gender: selectedConsultation?.patient.gender ?? patientBrief?.patient.gender ?? null,
      subscriptionTier:
        selectedConsultation?.selectedPlan ?? patientBrief?.status.selectedPlan ?? null,
    }),
    [selectedConsultation, patientBrief]
  );

  const pendingTestsReferralForm = usePathologyReferralForm({
    patient: pendingTestsPatient,
    consultationId: selectedConsultation?.id,
    active:
      showDecisionDialog &&
      decisionType === "APPROVED_PENDING_TESTS" &&
      Boolean(selectedConsultation?.patient.id),
  });

  useEffect(() => {
    fetchConsultations();
    fetchDecisionOptions();
    fetchPendingReports();
  }, []);

  useEffect(() => {
    if (mainView === "patients" || mainView === "care-comms") {
      fetchPatientsAndCareComs();
    }
    if (mainView === "reports") {
      fetchPendingReports();
    }
  }, [mainView]);

  const fetchPendingReports = async () => {
    try {
      setLoadingReports(true);
      const res = await fetch("/api/admin/holistic-reports");
      if (res.ok) {
        const data = await res.json();
        setPendingReports(data.items ?? []);
      }
    } catch (error) {
      console.error("Error fetching pending reports:", error);
      toast.error("Failed to load pending reports");
    } finally {
      setLoadingReports(false);
    }
  };

  const fetchPatientsAndCareComs = async () => {
    try {
      setLoadingPatients(true);
      setLoadingCareComs(true);
      const res = await fetch("/api/admin/doctor/my-patients?includeCareComs=true");
      if (res.ok) {
        const data = await res.json();
        setPatients(data.patients);
        setCareCommunications(data.careCommunications);
        setPatientStats(data.stats);
      }
    } catch (error) {
      console.error("Error fetching patients:", error);
      toast.error("Failed to load patients");
    } finally {
      setLoadingPatients(false);
      setLoadingCareComs(false);
    }
  };

  const fetchConsultations = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/doctor/consultations");
      if (res.ok) {
        const data = await res.json();
        setConsultations(data.consultations);
        setCounts(data.counts);
      }
    } catch (error) {
      console.error("Error fetching consultations:", error);
      toast.error("Failed to load consultations");
    } finally {
      setLoading(false);
    }
  };

  const fetchDecisionOptions = async () => {
    try {
      const res = await fetch("/api/admin/doctor/decision");
      if (res.ok) {
        const data = await res.json();
        setDecisionOptions(data);
      }
    } catch (error) {
      console.error("Error fetching decision options:", error);
    }
  };

  const fetchPatientBrief = async (patientId: string, bookingId?: string) => {
    try {
      setLoadingBrief(true);
      const query = bookingId ? `?bookingId=${bookingId}` : "";
      const res = await fetch(`/api/admin/doctor/patient-brief/${patientId}${query}`);
      if (res.ok) {
        const data = await res.json();
        setPatientBrief(data);
        setProgramConsultTab(
          defaultDoctorProgramTab(
            data.enrolledPrograms,
            Boolean(data.hairBrief?.enrolled),
            Boolean(data.sexualBrief?.enrolled),
            Boolean(data.womensBrief?.enrolled)
          )
        );
      }
    } catch (error) {
      console.error("Error fetching patient brief:", error);
      toast.error("Failed to load patient brief");
    } finally {
      setLoadingBrief(false);
    }
  };

  const openPatientBrief = (consultation: Consultation) => {
    setSelectedConsultation(consultation);
    fetchPatientBrief(consultation.patient.id, consultation.id);
  };

  const [recordWithConsent, setRecordWithConsent] = useState(false);

  const startConsultation = async (consultationId: string) => {
    try {
      const res = await fetch(`/api/admin/doctor/consultations/${consultationId}/meet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ record: recordWithConsent }),
      });
      const data = await res.json();
      if (!res.ok || !data.meetUrl) {
        toast.error(data.error || "The video consultation could not be started");
        return;
      }
      if (typeof data.displayName === "string" && data.displayName) {
        await navigator.clipboard.writeText(data.displayName).catch(() => undefined);
      }
      window.open(data.meetUrl, "_blank", "noopener,noreferrer");
      const name = typeof data.displayName === "string" && data.displayName ? data.displayName : "your name";
      if (data.opened === false) {
        toast.error(data.notice || "Google has not opened this link yet. You may still be asked to sign in.");
        return;
      }
      toast.success(
        recordWithConsent
          ? `Consultation started. Paste ${name} when Meet asks. Recording starts once the clinic Google account joins.`
          : `Consultation started. Paste ${name} when Meet asks. The member can join from their account.`
      );
    } catch {
      toast.error("The video consultation could not be started");
    }
  };

  const markCallCompleted = async (consultationId: string) => {
    try {
      const res = await fetch("/api/admin/doctor/consultations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consultationId, callCompleted: true }),
      });
      if (res.ok) {
        toast.success("Call marked as completed");
        fetchConsultations();
        if (selectedConsultation?.id === consultationId) {
          setSelectedConsultation({ ...selectedConsultation, isCallCompleted: true, isAwaitingDecision: true });
        }
      }
    } catch (error) {
      console.error("Error:", error);
      toast.error("Failed to update");
    }
  };

  const completeOnboarding = async () => {
    if (!patientBrief?.onboardingTask) return;
    if (patientBrief.onboardingTask.status === "COMPLETED") return;

    try {
      setProcessingOnboarding(true);
      const payload: Record<string, unknown> = {
        action: "completeOnboarding",
        memberId: patientBrief.patient.id,
      };
      if (onboardingNotes && onboardingNotes.trim().length > 0) {
        payload.notes = onboardingNotes.trim();
      }
      payload.activateProgram = activateProgramOnComplete;

      const res = await fetch("/api/care-comms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to complete onboarding");
      }

      toast.success(
        activateProgramOnComplete
          ? "Welcome call complete, program activated (first dose week 2)"
          : "Welcome call onboarding completed"
      );
      setOnboardingNotes("");
      fetchPatientBrief(
        patientBrief.patient.id,
        selectedConsultation?.id || patientBrief.activeConsultation?.id
      );
    } catch (error) {
      console.error("Onboarding completion error:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to complete onboarding"
      );
    } finally {
      setProcessingOnboarding(false);
    }
  };

  const activateProgram = async () => {
    if (!patientBrief?.patient.id) return;

    try {
      setProcessingOnboarding(true);
      const res = await fetch("/api/care-comms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "activateProgram",
          memberId: patientBrief.patient.id,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to activate program");
      }

      toast.success("Program activated, first dose scheduled for week 2");
      fetchPatientBrief(
        patientBrief.patient.id,
        selectedConsultation?.id || patientBrief.activeConsultation?.id
      );
    } catch (error) {
      console.error("Program activation error:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to activate program"
      );
    } finally {
      setProcessingOnboarding(false);
    }
  };

  const openDecisionDialog = (type: "APPROVED" | "DECLINED" | "APPROVED_PENDING_TESTS" | "APPROVED_NO_TREATMENT") => {
    setDecisionType(type);
    setConsultationCompleted(false);
    setClinicalNotes("");
    setMedicationName("");
    setMedicationGenericName("");
    setMedicationStrength("");
    setMedicationForm("");
    setMedicationDosage("");
    setMedicationFrequency("");
    setMedicationQuantity("");
    setMedicationQuantityUnit("");
    setRepeats(2);
    setContraindicationsReviewed(false);
    setPatientCounsellingDocumented(false);
    setFollowUpTiming("");
    setDeclineReason("");
    setDeclineReasonOther("");
    setSafeNextStepGuidance("");
    setCarePartnerFollowUpRequired(true);
    setGpReferralSuggested(false);
    setTreatmentMustWaitForResults(true);
    setTestFollowUpTimeframe("2 weeks");
    setShowDecisionDialog(true);
  };

  const handleGeneratePendingTestsReferral = async () => {
    await pendingTestsReferralForm.generateReferral();
  };

  const submitDecision = async () => {
    if (!selectedConsultation || !decisionType) return;

    if (decisionType === "APPROVED_PENDING_TESTS") {
      if (!pendingTestsReferralForm.hasTestsSelected) {
        toast.error("Select at least one program panel or additional test");
        return;
      }
      const reasonForTests = pendingTestsReferralForm.getResolvedIndication();
      if (!reasonForTests) {
        toast.error("Clinical indication / reason for tests is required");
        return;
      }
    }

    setProcessing(true);
    try {
      const payload: Record<string, unknown> = {
        userId: selectedConsultation.patient.id,
        consultationId: selectedConsultation.id,
        decision: decisionType,
        consultationCompleted,
        clinicalNotes,
        programTab: programConsultTab,
      };
      if (decisionType === "APPROVED") {
        // Send prescribeTreatment flag and individual medication fields (backend expects this format)
        payload.prescribeTreatment = true;
        payload.medicationName = medicationName;
        payload.genericName = medicationGenericName;
        payload.strength = medicationStrength;
        payload.form = medicationForm;
        payload.dosage = medicationDosage;
        payload.frequency = medicationFrequency;
        payload.quantity = parseInt(medicationQuantity) || 1;
        payload.quantityUnit = medicationQuantityUnit;
        payload.repeats = repeats;
        payload.contraindicationsReviewed = contraindicationsReviewed;
        payload.patientCounsellingDocumented = patientCounsellingDocumented;
        payload.followUpTiming = followUpTiming;
        const category = prescriptionCategoryFromProgramTab(programConsultTab);
        if (category) payload.prescriptionCategory = category;
      } else if (decisionType === "APPROVED_NO_TREATMENT") {
        payload.noTreatment = true;
        payload.contraindicationsReviewed = contraindicationsReviewed;
        payload.patientCounsellingDocumented = patientCounsellingDocumented;
        payload.followUpTiming = followUpTiming;
        const category = prescriptionCategoryFromProgramTab(programConsultTab);
        if (category) payload.prescriptionCategory = category;
      } else if (decisionType === "DECLINED") {
        payload.declineReason = declineReason;
        payload.declineReasonOther = declineReasonOther;
        payload.safeNextStepGuidance = safeNextStepGuidance;
        payload.carePartnerFollowUpRequired = carePartnerFollowUpRequired;
        payload.gpReferralSuggested = gpReferralSuggested;
      } else if (decisionType === "APPROVED_PENDING_TESTS") {
        payload.testsRequired = pendingTestsReferralForm.getTestsRequiredIds();
        payload.reasonForTests = pendingTestsReferralForm.getResolvedIndication();
        payload.treatmentMustWaitForResults = treatmentMustWaitForResults;
        payload.testFollowUpTimeframe = testFollowUpTimeframe;
        const category = prescriptionCategoryFromProgramTab(programConsultTab);
        if (category) payload.prescriptionCategory = category;
      }
      const res = await fetch("/api/admin/doctor/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const result = await res.json();
        toast.success(result.message || "Decision submitted");
        setShowDecisionDialog(false);
        setSelectedConsultation(null);
        setPatientBrief(null);
        fetchConsultations();
      } else {
        const error = await res.json();
        toast.error(error.error || "Failed");
      }
    } catch (error) {
      console.error("Error:", error);
      toast.error("Failed");
    } finally {
      setProcessing(false);
    }
  };

  const getStatusBadge = (c: Consultation) => {
    if (c.status === "BOOKING_COMPLETED") return <Badge className="bg-green-100 text-green-700">Completed</Badge>;
    if (c.isAwaitingDecision) return <Badge className="bg-amber-100 text-amber-700">Awaiting Decision</Badge>;
    if (c.isCallCompleted) return <Badge className="bg-blue-100 text-blue-700">Call Done</Badge>;
    if (isPast(new Date(c.scheduledAt))) return <Badge className="bg-red-100 text-red-700">Overdue</Badge>;
    return <Badge className="bg-slate-100 text-slate-700">Scheduled</Badge>;
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    if (isToday(date)) return `Today at ${format(date, "h:mm a")}`;
    if (isTomorrow(date)) return `Tomorrow at ${format(date, "h:mm a")}`;
    return format(date, "EEE, d MMM 'at' h:mm a");
  };

  const getRiskBadge = (level: string) => {
    if (level === "HIGH") return <Badge className="bg-red-100 text-red-700">High Risk</Badge>;
    if (level === "MODERATE") return <Badge className="bg-amber-100 text-amber-700">Moderate</Badge>;
    return <Badge className="bg-green-100 text-green-700">Low Risk</Badge>;
  };

  const getApprovalBadge = (status: string) => {
    if (status === "APPROVED") return <Badge className="bg-green-100 text-green-700">Approved</Badge>;
    if (status === "DECLINED") return <Badge className="bg-red-100 text-red-700">Declined</Badge>;
    if (status === "APPROVED_WITH_TESTS") return <Badge className="bg-blue-100 text-blue-700">Tests Pending</Badge>;
    return <Badge className="bg-amber-100 text-amber-700">Pending</Badge>;
  };

  const getPriorityBadge = (priority: string | null) => {
    if (priority === "HIGH") return <Badge className="bg-red-100 text-red-700">High</Badge>;
    if (priority === "URGENT") return <Badge className="bg-red-500 text-white">Urgent</Badge>;
    return <Badge variant="outline">Normal</Badge>;
  };

  const filtered = consultations.filter((c) => {
    if (activeTab === "all") return true;
    if (activeTab === "today") return isToday(new Date(c.scheduledAt));
    if (activeTab === "pending") return c.status === "BOOKING_CONFIRMED" && !c.isCallCompleted;
    if (activeTab === "awaiting") return c.isAwaitingDecision;
    return true;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-3 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Doctor Dashboard</h1>
            <p className="text-slate-500">Manage consultations, patients, and care communications</p>
          </div>
          <Button onClick={() => { fetchConsultations(); fetchPatientsAndCareComs(); }} variant="outline" size="sm" className="w-full sm:w-auto">
            <RefreshCw className="w-4 h-4 mr-2" />Refresh
          </Button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-blue-100 rounded-lg"><Calendar className="w-5 h-5 text-blue-600" /></div><div><p className="text-2xl font-bold">{counts.todayCount}</p><p className="text-sm text-slate-500">Today</p></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-amber-100 rounded-lg"><Clock className="w-5 h-5 text-amber-600" /></div><div><p className="text-2xl font-bold">{counts.pending}</p><p className="text-sm text-slate-500">Pending</p></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-purple-100 rounded-lg"><ClipboardList className="w-5 h-5 text-purple-600" /></div><div><p className="text-2xl font-bold">{counts.awaitingDecision}</p><p className="text-sm text-slate-500">Decisions</p></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-green-100 rounded-lg"><CheckCircle2 className="w-5 h-5 text-green-600" /></div><div><p className="text-2xl font-bold">{counts.completed}</p><p className="text-sm text-slate-500">Completed</p></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-slate-100 rounded-lg"><Users className="w-5 h-5 text-slate-600" /></div><div><p className="text-2xl font-bold">{patientStats.totalPatients}</p><p className="text-sm text-slate-500">My Patients</p></div></div></CardContent></Card>
        </div>

        {/* Main navigation tabs */}
        <Tabs value={mainView} onValueChange={(v) => setMainView(v as typeof mainView)}>
          <TabsList className="grid h-auto w-full grid-cols-2 lg:w-auto lg:inline-grid lg:grid-cols-4">
            <TabsTrigger value="consultations" className="flex items-center gap-2">
              <Stethoscope className="w-4 h-4" /><span className="hidden sm:inline">Consultations</span><span className="sm:hidden">Consults</span>
              {counts.pending > 0 && <Badge className="ml-1 bg-amber-500 text-white text-xs">{counts.pending}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="reports" className="flex items-center gap-2">
              <FileText className="w-4 h-4" /><span className="hidden sm:inline">Reports pending approval</span><span className="sm:hidden">Reports</span>
              {pendingReports.length > 0 && <Badge className="ml-1 bg-emerald-600 text-white text-xs">{pendingReports.length}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="patients" className="flex items-center gap-2">
              <Users className="w-4 h-4" /><span className="hidden sm:inline">My Patients</span><span className="sm:hidden">Patients</span>
            </TabsTrigger>
            <TabsTrigger value="care-comms" className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4" /><span className="hidden sm:inline">Care Comms</span><span className="sm:hidden">Comms</span>
              {patientStats.highPriorityCareComms > 0 && <Badge className="ml-1 bg-red-500 text-white text-xs">{patientStats.highPriorityCareComms}</Badge>}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="consultations" className="mt-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1">
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-lg">Consultations</CardTitle></CardHeader>
              <CardContent className="p-0">
                <Tabs value={activeTab} onValueChange={setActiveTab}>
                  <TabsList className="grid h-auto w-full grid-cols-4 rounded-none border-b">
                    <TabsTrigger value="all" className="flex-1">All</TabsTrigger>
                    <TabsTrigger value="today" className="flex-1">Today</TabsTrigger>
                    <TabsTrigger value="pending" className="flex-1">Pending</TabsTrigger>
                    <TabsTrigger value="awaiting" className="flex-1">Decisions</TabsTrigger>
                  </TabsList>
                  <ScrollArea className="h-[520px] sm:h-[600px]">
                    <div className="p-3 space-y-2">
                      {filtered.length === 0 ? (
                        <div className="text-center py-8 text-slate-500">
                          <Stethoscope className="w-12 h-12 mx-auto mb-3 opacity-50" />
                          <p>No consultations</p>
                        </div>
                      ) : filtered.map((c) => (
                        <button key={c.id} onClick={() => openPatientBrief(c)} className={`w-full text-left p-3 rounded-lg border transition-all ${selectedConsultation?.id === c.id ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:border-slate-300"}`}>
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <Avatar className="h-8 w-8"><AvatarFallback className="bg-slate-200 text-slate-700 text-xs">{c.patient.firstName[0]}{c.patient.lastName[0]}</AvatarFallback></Avatar>
                              <div><p className="font-medium text-sm">{c.patient.fullName}</p><p className="text-xs text-slate-500">{formatTime(c.scheduledAt)}</p></div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {getStatusBadge(c)}
                            <EnrolledProgramBadges programs={c.enrolledPrograms} />
                            {c.riskFlags.length > 0 && <Badge className="bg-red-50 text-red-600 text-xs">{c.riskFlags.length} flags</Badge>}
                            {c.patientBmi && <Badge variant="outline" className="text-xs">BMI {c.patientBmi.toFixed(1)}</Badge>}
                          </div>
                        </button>
                      ))}
                    </div>
                  </ScrollArea>
                </Tabs>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-2">
            {!selectedConsultation ? (
              <Card className="h-full flex items-center justify-center"><CardContent className="text-center py-16"><User className="w-16 h-16 mx-auto mb-4 text-slate-300" /><h3 className="text-lg font-medium text-slate-700">Select a Patient</h3></CardContent></Card>
            ) : loadingBrief ? (
              <Card className="h-full flex items-center justify-center"><CardContent className="text-center py-16"><Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin" /></CardContent></Card>
            ) : patientBrief ? (
              <div className="space-y-4">
                <Card>
                  <CardContent className="p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex items-center gap-4">
                        <Avatar className="h-14 w-14"><AvatarFallback className="bg-blue-100 text-blue-700 text-lg">{patientBrief.patient.fullName.split(" ").map((n) => n[0]).join("")}</AvatarFallback></Avatar>
                        <div>
                          <h2 className="text-xl font-bold">{patientBrief.patient.fullName}</h2>
                          <div className="flex items-center gap-3 text-sm text-slate-500">
                            <span>{patientBrief.patient.age} years</span><span>•</span><span>{patientBrief.patient.gender}</span><span>•</span><span>{patientBrief.status.selectedPlan || "No plan"}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-2 flex-wrap">
                            {getRiskBadge(patientBrief.riskAssessment.riskLevel)}
                            <EnrolledProgramBadges programs={patientBrief.enrolledPrograms} />
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center sm:flex-wrap">
                        <Button variant="outline" size="sm" asChild>
                          <Link href={patientBrief.urls.memberProfile}>
                            <User className="w-4 h-4 mr-2" />
                            Member Profile
                          </Link>
                        </Button>
                        <Button variant="outline" size="sm" asChild>
                          <Link href={patientBrief.urls.doctorBrief} target="_blank">
                            <FileText className="w-4 h-4 mr-2" />
                            Full Brief
                          </Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setShowPathologyReferral(true)}
                        >
                          <FlaskConical className="w-4 h-4 mr-2" />
                          Pathology Referral
                        </Button>
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/doctor/present/${selectedConsultation.patient.id}?consult=${selectedConsultation.id}`} target="_blank">
                            <FileText className="w-4 h-4 mr-2" />
                            Present results
                          </Link>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => void startConsultation(selectedConsultation.id)}
                        >
                          <Video className="w-4 h-4 mr-2" />
                          Start consultation
                        </Button>
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          <Checkbox
                            checked={recordWithConsent}
                            onCheckedChange={(checked) => setRecordWithConsent(checked === true)}
                          />
                          Record after the member agrees
                        </label>
                        {selectedConsultation.patientPhone && (
                          <Button variant="outline" size="sm" asChild>
                            <a href={`tel:${selectedConsultation.patientPhone}`}>
                              <Phone className="w-4 h-4 mr-2" />
                              Call
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {patientBrief.activeConsultation && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <Calendar className="w-4 h-4" />
                        Appointment &amp; Schedule
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 pt-0 space-y-3">
                      <div>
                        <p className="text-sm font-semibold">
                          {format(new Date(patientBrief.activeConsultation.scheduledAt), "EEEE, d MMMM yyyy 'at' h:mm a")}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          Doctor: {patientBrief.activeConsultation.doctorName || "To be assigned"}
                          {" · "}
                          Status: {patientBrief.activeConsultation.status.replace("BOOKING_", "")}
                        </p>
                      </div>
                      {patientBrief.activeConsultation.scheduleHistory.length > 0 ? (
                        <div>
                          <p className="text-xs font-semibold text-slate-600 mb-2">Schedule changes</p>
                          <div className="space-y-2">
                            {patientBrief.activeConsultation.scheduleHistory.map((entry, i) => (
                              <div key={i} className="p-2 bg-amber-50 border border-amber-100 rounded text-xs">
                                <p className="font-medium text-amber-900">{entry.summary}</p>
                                {entry.reason && <p className="text-amber-700 mt-0.5">{entry.reason}</p>}
                                <p className="text-amber-600 mt-1">
                                  {entry.changedBy} · {format(new Date(entry.changedAt), "d MMM yyyy, h:mm a")}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">No schedule changes recorded.</p>
                      )}
                    </CardContent>
                  </Card>
                )}

                {patientBrief.onboardingTask && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <Sparkles className="w-4 h-4" />
                        Welcome Call &amp; Program Onboarding
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 pt-0 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold">Status</p>
                          <p className="text-xs text-slate-500 mt-1">
                            {patientBrief.onboardingTask.status === "COMPLETED"
                              ? "Completed"
                              : "Pending care partner completion"}
                          </p>
                          {patientBrief.onboardingTask.dueDate && (
                            <p className="text-xs text-slate-500 mt-1">
                              Due:{" "}
                              {format(
                                new Date(patientBrief.onboardingTask.dueDate),
                                "d MMM yyyy"
                              )}
                            </p>
                          )}
                        </div>
                        <Badge
                          variant={
                            patientBrief.onboardingTask.status === "COMPLETED"
                              ? "default"
                              : "outline"
                          }
                          className={
                            patientBrief.onboardingTask.status === "COMPLETED"
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "text-amber-700 border-amber-200 bg-amber-50"
                          }
                        >
                          {patientBrief.onboardingTask.status}
                        </Badge>
                      </div>

                      {patientBrief.onboardingTask.status !== "COMPLETED" ? (
                        <div className="space-y-2">
                          <Label htmlFor="onboardingNotes" className="text-sm">
                            Welcome call notes (optional)
                          </Label>
                          <Textarea
                            id="onboardingNotes"
                            value={onboardingNotes}
                            onChange={(e) => setOnboardingNotes(e.target.value)}
                            placeholder="What did you cover? Any follow-ups or billing preferences discussed?"
                            rows={4}
                          />
                          <div className="flex items-start gap-3 rounded-lg border bg-white p-3">
                            <Checkbox
                              id="activateProgramOnComplete"
                              checked={activateProgramOnComplete}
                              onCheckedChange={(checked) =>
                                setActivateProgramOnComplete(checked === true)
                              }
                            />
                            <div className="space-y-1">
                              <Label
                                htmlFor="activateProgramOnComplete"
                                className="text-sm font-medium cursor-pointer"
                              >
                                Activate program now
                              </Label>
                              <p className="text-xs text-slate-500">
                                Approve already activates the program. Use this only if they are still waiting. First dose stays week 2.
                              </p>
                            </div>
                          </div>
                          <Button
                            onClick={completeOnboarding}
                            disabled={processingOnboarding}
                            className="w-full"
                          >
                            <CheckCircle2 className="w-4 h-4 mr-2" />
                            {processingOnboarding
                              ? "Completing..."
                              : activateProgramOnComplete
                                ? "Complete welcome call & activate program"
                                : "Mark Welcome Call Completed"}
                          </Button>
                        </div>
                      ) : (
                        <div className="text-sm text-slate-600 space-y-3">
                          <p>
                            Completed{" "}
                            {patientBrief.onboardingTask.completedAt
                              ? `on ${format(
                                  new Date(
                                    patientBrief.onboardingTask.completedAt
                                  ),
                                  "d MMM yyyy"
                                )}`
                              : ""}
                          </p>
                          {patientBrief.status.journeyStatus !== "ACTIVE" && (
                            <Button
                              onClick={activateProgram}
                              disabled={processingOnboarding}
                              className="w-full"
                            >
                              <Sparkles className="w-4 h-4 mr-2" />
                              {processingOnboarding
                                ? "Activating..."
                                : "Activate program"}
                            </Button>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                <Tabs
                  value={programConsultTab}
                  onValueChange={(value) => setProgramConsultTab(value as DoctorProgramTab)}
                >
                  <TabsList className="h-auto flex flex-wrap justify-start gap-1">
                    {hasDoctorProgram(patientBrief.enrolledPrograms, "WEIGHT_MANAGEMENT") && (
                      <TabsTrigger value="WEIGHT_MANAGEMENT">Weight Management</TabsTrigger>
                    )}
                    {(patientBrief.hairBrief?.enrolled ||
                      hasDoctorProgram(patientBrief.enrolledPrograms, "HAIR_LOSS")) && (
                      <TabsTrigger value="HAIR_LOSS">Hair</TabsTrigger>
                    )}
                    {(patientBrief.sexualBrief?.enrolled ||
                      hasDoctorProgram(patientBrief.enrolledPrograms, "MENS_HEALTH_SEXUAL")) && (
                      <TabsTrigger value="MENS_HEALTH_SEXUAL">Men&apos;s ED</TabsTrigger>
                    )}
                    {(patientBrief.womensBrief?.enrolled ||
                      hasDoctorProgram(patientBrief.enrolledPrograms, "WOMENS_HEALTH_SEXUAL")) && (
                      <TabsTrigger value="WOMENS_HEALTH_SEXUAL">Women&apos;s Wellness</TabsTrigger>
                    )}
                    {(hasMembershipEnrollment(patientBrief.enrolledPrograms) ||
                      programConsultTab === "MEMBERSHIP") &&
                      !hasDoctorProgram(patientBrief.enrolledPrograms, "WEIGHT_MANAGEMENT") &&
                      !hasDoctorProgram(patientBrief.enrolledPrograms, "HAIR_LOSS") &&
                      !hasDoctorProgram(patientBrief.enrolledPrograms, "MENS_HEALTH_SEXUAL") &&
                      !hasDoctorProgram(patientBrief.enrolledPrograms, "WOMENS_HEALTH_SEXUAL") &&
                      !patientBrief.hairBrief?.enrolled &&
                      !patientBrief.sexualBrief?.enrolled &&
                      !patientBrief.womensBrief?.enrolled && (
                        <TabsTrigger value="MEMBERSHIP">Membership</TabsTrigger>
                      )}
                  </TabsList>
                  <TabsContent value="WEIGHT_MANAGEMENT" className="mt-4 space-y-4">
                {patientBrief.riskAssessment.riskFlags.length > 0 && (
                  <Card className="bg-red-50 border-red-200">
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
                        <div>
                          <h3 className="font-semibold text-red-800">Risk Flags</h3>
                          <ul className="mt-1 space-y-1">{patientBrief.riskAssessment.riskFlags.map((f, i) => <li key={i} className="text-sm text-red-700">• {f}</li>)}</ul>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Card><CardContent className="p-3 text-center"><Scale className="w-5 h-5 mx-auto mb-1 text-slate-400" /><p className="text-xl font-bold">{patientBrief.metrics.currentWeight || "—"} kg</p><p className="text-xs text-slate-500">Weight</p></CardContent></Card>
                  <Card><CardContent className="p-3 text-center"><Activity className="w-5 h-5 mx-auto mb-1 text-slate-400" /><p className="text-xl font-bold">{patientBrief.metrics.bmi?.toFixed(1) || "—"}</p><p className="text-xs text-slate-500">BMI</p></CardContent></Card>
                  <Card><CardContent className="p-3 text-center"><Heart className="w-5 h-5 mx-auto mb-1 text-slate-400" /><p className="text-xl font-bold">{patientBrief.healthProfile.bloodPressure?.systolic || "—"}/{patientBrief.healthProfile.bloodPressure?.diastolic || "—"}</p><p className="text-xs text-slate-500">BP</p></CardContent></Card>
                  <Card><CardContent className="p-3 text-center"><Stethoscope className="w-5 h-5 mx-auto mb-1 text-slate-400" /><p className="text-xl font-bold">{patientBrief.metrics.targetWeight || "—"} kg</p><p className="text-xs text-slate-500">Target</p></CardContent></Card>
                </div>

                <MemberWeightPlanPanel
                  compact
                  userId={patientBrief.patient.id}
                  prefill={{
                    age: patientBrief.patient.age,
                    gender: patientBrief.patient.gender,
                    heightCm: patientBrief.metrics.height,
                    weightKg: patientBrief.metrics.currentWeight,
                    waistCm: patientBrief.patientGoals.waistMeasurement
                      ? parseFloat(String(patientBrief.patientGoals.waistMeasurement))
                      : null,
                    targetWeight: patientBrief.metrics.targetWeight,
                    weightLossGoal: patientBrief.patientGoals.weightLossGoal,
                  }}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Medical Conditions</CardTitle></CardHeader>
                    <CardContent className="p-4 pt-0">
                      <ScrollArea className="h-[180px]">
                        <div className="space-y-3">
                          {patientBrief.medicalHistory.conditions.serious.length > 0 && <div><p className="text-xs font-semibold text-red-600 mb-1">Serious</p><div className="flex flex-wrap gap-1">{patientBrief.medicalHistory.conditions.serious.map((c, i) => <Badge key={i} className="bg-red-50 text-red-700 text-xs">{c}</Badge>)}</div></div>}
                          {patientBrief.medicalHistory.conditions.metabolic.filter(c => c !== "None of these apply").length > 0 && <div><p className="text-xs font-semibold text-slate-600 mb-1">Metabolic</p><div className="flex flex-wrap gap-1">{patientBrief.medicalHistory.conditions.metabolic.filter(c => c !== "None of these apply").map((c, i) => <Badge key={i} variant="outline" className="text-xs">{c}</Badge>)}</div></div>}
                          {patientBrief.medicalHistory.currentMedications.length > 0 && <div><p className="text-xs font-semibold text-slate-600 mb-1">Medications</p><div className="flex flex-wrap gap-1">{patientBrief.medicalHistory.currentMedications.map((m, i) => <Badge key={i} className="bg-purple-50 text-purple-700 text-xs">{m}</Badge>)}</div></div>}
                        </div>
                      </ScrollArea>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Patient Goals</CardTitle></CardHeader>
                    <CardContent className="p-4 pt-0">
                      <ScrollArea className="h-[180px]">
                        <div className="space-y-3">
                          <div><p className="text-xs font-semibold text-slate-600 mb-1">Weight Loss Goal</p><p className="text-sm">{patientBrief.patientGoals.weightLossGoal || "Not specified"}</p></div>
                          {patientBrief.patientGoals.motivations.length > 0 && <div><p className="text-xs font-semibold text-slate-600 mb-1">Motivations</p><div className="flex flex-wrap gap-1">{patientBrief.patientGoals.motivations.map((m, i) => <Badge key={i} className="bg-green-50 text-green-700 text-xs">{m}</Badge>)}</div></div>}
                          {patientBrief.patientGoals.previousAttempts.length > 0 && <div><p className="text-xs font-semibold text-slate-600 mb-1">Previous attempts</p><div className="flex flex-wrap gap-1">{patientBrief.patientGoals.previousAttempts.map((m, i) => <Badge key={i} variant="outline" className="text-xs">{m}</Badge>)}</div></div>}
                          {patientBrief.patientGoals.previousTreatment && <div><p className="text-xs font-semibold text-slate-600 mb-1">Previous treatment</p><p className="text-sm">{patientBrief.patientGoals.previousTreatment}</p></div>}
                          {patientBrief.patientGoals.exerciseFrequency && <div><p className="text-xs font-semibold text-slate-600 mb-1">Exercise</p><p className="text-sm">{patientBrief.patientGoals.exerciseFrequency}</p></div>}
                          {patientBrief.patientGoals.waistMeasurement && <div><p className="text-xs font-semibold text-slate-600 mb-1">Waist</p><p className="text-sm">{patientBrief.patientGoals.waistMeasurement}</p></div>}
                          {patientBrief.patientGoals.startTiming && <div><p className="text-xs font-semibold text-slate-600 mb-1">Preferred start</p><p className="text-sm">{patientBrief.patientGoals.startTiming}</p></div>}
                        </div>
                      </ScrollArea>
                    </CardContent>
                  </Card>
                </div>
                  </TabsContent>
                  <TabsContent value="HAIR_LOSS" className="mt-4 space-y-4">
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-amber-600" />
                          Hair health brief
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-4 pt-0 text-sm text-slate-600">
                        Review the hair assessment, then approve to prescribe hair-loss medication.
                        Weight-management dosing and billing are not used on this tab.
                      </CardContent>
                    </Card>
                    {patientBrief.hairBrief && Object.keys(patientBrief.hairBrief.surveyData).length > 0 ? (
                      <MemberHairLossQuestionnaire
                        rawSurveyData={patientBrief.hairBrief.surveyData}
                        submittedAt={patientBrief.hairBrief.submittedAt}
                      />
                    ) : (
                      <Card>
                        <CardContent className="p-4 text-sm text-slate-500">
                          No hair assessment answers are recorded yet.
                        </CardContent>
                      </Card>
                    )}
                  </TabsContent>
                  <TabsContent value="MENS_HEALTH_SEXUAL" className="mt-4 space-y-4">
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                          <Heart className="w-4 h-4 text-teal-600" />
                          Men&apos;s ED brief
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-4 pt-0 text-sm text-slate-600">
                        Review the sexual health assessment, then approve to prescribe ED medication
                        (e.g. Sildenafil or Tadalafil). Weight-management dosing and billing are not
                        used on this tab.
                      </CardContent>
                    </Card>
                    {patientBrief.sexualBrief &&
                    Object.keys(patientBrief.sexualBrief.surveyData).length > 0 ? (
                      <MemberMensSexualQuestionnaire
                        rawSurveyData={patientBrief.sexualBrief.surveyData}
                        submittedAt={patientBrief.sexualBrief.submittedAt}
                      />
                    ) : (
                      <Card>
                        <CardContent className="p-4 text-sm text-slate-500">
                          No Sexual Health assessment answers are recorded yet.
                        </CardContent>
                      </Card>
                    )}
                  </TabsContent>
                  <TabsContent value="WOMENS_HEALTH_SEXUAL" className="mt-4 space-y-4">
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                          <Flower2 className="w-4 h-4 text-rose-600" />
                          Women&apos;s Wellness brief
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-4 pt-0 text-sm text-slate-600">
                        Review the women&apos;s wellness assessment, then approve to prescribe
                        treatment (e.g. HRT). Weight-management dosing and billing are not used on
                        this tab.
                      </CardContent>
                    </Card>
                    {patientBrief.womensBrief &&
                    Object.keys(patientBrief.womensBrief.surveyData).length > 0 ? (
                      <MemberWomensWellnessQuestionnaire
                        rawSurveyData={patientBrief.womensBrief.surveyData}
                        submittedAt={patientBrief.womensBrief.submittedAt}
                      />
                    ) : (
                      <Card>
                        <CardContent className="p-4 text-sm text-slate-500">
                          No Women&apos;s Wellness assessment answers are recorded yet.
                        </CardContent>
                      </Card>
                    )}
                  </TabsContent>
                  <TabsContent value="MEMBERSHIP" className="mt-4 space-y-4">
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                          <Users className="w-4 h-4 text-teal-600" />
                          Membership consult
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-4 pt-0 text-sm text-slate-600">
                        This member has Sanative Membership without a clinical treatment program
                        enrollment. Use this consult for general review, pathology, and care
                        decisions — Weight Management prescribing tools are not shown.
                      </CardContent>
                    </Card>
                    {patientBrief.riskAssessment.riskFlags.length > 0 && (
                      <Card className="bg-red-50 border-red-200">
                        <CardContent className="p-4">
                          <div className="flex items-start gap-3">
                            <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
                            <div>
                              <h3 className="font-semibold text-red-800">Risk Flags</h3>
                              <ul className="mt-1 space-y-1">
                                {patientBrief.riskAssessment.riskFlags.map((f, i) => (
                                  <li key={i} className="text-sm text-red-700">
                                    • {f}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </TabsContent>
                </Tabs>

                {patientBrief.clinicalNotes.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Clinical Notes</CardTitle></CardHeader>
                    <CardContent className="p-4 pt-0">
                      <ScrollArea className="h-[200px]">
                        <div className="space-y-2">
                          {patientBrief.clinicalNotes.slice(0, 5).map((n) => (
                            <div
                              key={n.id}
                              className={`p-2 rounded ${n.title === "Consultation Schedule" ? "bg-blue-50 border border-blue-100" : "bg-slate-50"}`}
                            >
                              <p className="text-xs font-semibold">{n.title}</p>
                              <p className={`text-xs text-slate-600 ${n.title === "Consultation Schedule" ? "whitespace-pre-wrap" : "line-clamp-3"}`}>
                                {n.content}
                              </p>
                            </div>
                          ))}
                        </div>
                      </ScrollArea>
                    </CardContent>
                  </Card>
                )}

                <Card className="border-2 border-dashed border-slate-300">
                  <CardContent className="p-4">
                    <h3 className="font-semibold mb-4">Doctor Decision</h3>
                    {!selectedConsultation.isCallCompleted ? (
                      <div className="space-y-4">
                        <div className="p-4 bg-amber-50 rounded-lg">
                          <div className="flex items-center gap-2 text-amber-700"><Phone className="w-5 h-5" /><span className="font-medium">Call patient to complete consultation</span></div>
                          <p className="text-sm text-amber-600 mt-1">Phone: {selectedConsultation.patientPhone || patientBrief.patient.phone || "Not available"}</p>
                        </div>
                        <Button onClick={() => markCallCompleted(selectedConsultation.id)} className="w-full"><CheckCircle2 className="w-4 h-4 mr-2" />Mark Call Completed</Button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-sm text-slate-500 mb-4">Select decision:</p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <Button
                            onClick={() =>
                              openDecisionDialog(
                                programConsultTab === "MEMBERSHIP"
                                  ? "APPROVED_NO_TREATMENT"
                                  : "APPROVED"
                              )
                            }
                            className="bg-green-600 hover:bg-green-700 h-auto py-4 flex-col"
                          >
                            <CheckCircle2 className="w-6 h-6 mb-1" />
                            <span className="font-semibold">Approve</span>
                            <span className="text-xs opacity-80">
                              {programConsultTab === "HAIR_LOSS"
                                ? "Hair script"
                                : programConsultTab === "MENS_HEALTH_SEXUAL"
                                  ? "ED script"
                                  : programConsultTab === "WOMENS_HEALTH_SEXUAL"
                                    ? "Wellness script"
                                    : programConsultTab === "MEMBERSHIP"
                                      ? "Membership"
                                      : "Prescribe"}
                            </span>
                          </Button>
                          <Button onClick={() => openDecisionDialog("APPROVED_NO_TREATMENT")} className="bg-blue-600 hover:bg-blue-700 h-auto py-4 flex-col"><CheckCircle2 className="w-6 h-6 mb-1" /><span className="font-semibold">Approve</span><span className="text-xs opacity-80">No Treatment</span></Button>
                          <Button onClick={() => openDecisionDialog("DECLINED")} variant="destructive" className="h-auto py-4 flex-col"><XCircle className="w-6 h-6 mb-1" /><span className="font-semibold">Decline</span><span className="text-xs opacity-80">Program only</span></Button>
                          <Button onClick={() => openDecisionDialog("APPROVED_PENDING_TESTS")} className="bg-amber-600 hover:bg-amber-700 h-auto py-4 flex-col"><FlaskConical className="w-6 h-6 mb-1" /><span className="font-semibold">Tests</span><span className="text-xs opacity-80">Blood work</span></Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            ) : null}
          </div>
        </div>
          </TabsContent>

          {/* My Patients Tab */}
          <TabsContent value="patients" className="mt-6">
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-blue-100 rounded-lg"><Users className="w-5 h-5 text-blue-600" /></div><div><p className="text-2xl font-bold">{patientStats.totalPatients}</p><p className="text-sm text-slate-500">Total Patients</p></div></div></CardContent></Card>
                <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-green-100 rounded-lg"><CheckCircle2 className="w-5 h-5 text-green-600" /></div><div><p className="text-2xl font-bold">{patientStats.approved}</p><p className="text-sm text-slate-500">Approved</p></div></div></CardContent></Card>
                <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-amber-100 rounded-lg"><Clock className="w-5 h-5 text-amber-600" /></div><div><p className="text-2xl font-bold">{patientStats.pendingApproval}</p><p className="text-sm text-slate-500">Pending</p></div></div></CardContent></Card>
                <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-purple-100 rounded-lg"><TrendingUp className="w-5 h-5 text-purple-600" /></div><div><p className="text-2xl font-bold">{patientStats.activePatients}</p><p className="text-sm text-slate-500">Active</p></div></div></CardContent></Card>
              </div>

              <Card>
                <CardHeader><CardTitle>My Patients</CardTitle></CardHeader>
                <CardContent>
                  {loadingPatients ? (
                    <div className="flex items-center justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-slate-400" /></div>
                  ) : patients.length === 0 ? (
                    <div className="text-center py-12 text-slate-500">
                      <Users className="w-16 h-16 mx-auto mb-4 opacity-30" />
                      <p className="font-medium">No patients assigned yet</p>
                      <p className="text-sm mt-1">Patients will appear here after consultations are assigned to you</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {patients.map((patient) => (
                        <div key={patient.id} className="p-4 border rounded-lg hover:bg-slate-50 transition-colors">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex items-center gap-3">
                              <Avatar className="h-10 w-10"><AvatarFallback className="bg-blue-100 text-blue-700">{patient.firstName[0]}{patient.lastName[0]}</AvatarFallback></Avatar>
                              <div>
                                <p className="font-medium">{patient.fullName}</p>
                                <div className="flex items-center gap-2 text-sm text-slate-500">
                                  {patient.age && <span>{patient.age}y</span>}
                                  <span>•</span>
                                  <span>{patient.gender}</span>
                                  {patient.subscriptionTier && <><span>•</span><span className="capitalize">{patient.subscriptionTier.replace(/_/g, ' ')}</span></>}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {getApprovalBadge(patient.approvalStatus)}
                              <Button variant="outline" size="sm" asChild><Link href={`/admin/crm/customers/${patient.id}`}><FileText className="w-4 h-4 mr-1" />View</Link></Button>
                            </div>
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 sm:gap-4">
                            <div><p className="text-slate-500">Weight</p><p className="font-medium">{patient.currentWeight ? `${patient.currentWeight} kg` : "—"}</p></div>
                            <div><p className="text-slate-500">BMI</p><p className="font-medium">{patient.bmi?.toFixed(1) || "—"}</p></div>
                            <div><p className="text-slate-500">Last Consultation</p><p className="font-medium">{patient.consultation?.scheduledAt ? format(new Date(patient.consultation.scheduledAt), "d MMM") : "—"}</p></div>
                            <div><p className="text-slate-500">Prescription</p><p className="font-medium">{patient.prescription?.medicationName || "None"}</p></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="reports" className="mt-6 space-y-6">
            <Card>
              <CardContent className="p-6">
                <WholeHealthReviewQueue />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Reports pending approval</CardTitle>
              </CardHeader>
              <CardContent>
                {loadingReports ? (
                  <div className="flex justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
                  </div>
                ) : pendingReports.length === 0 ? (
                  <p className="py-12 text-center text-slate-500">
                    No holistic reports assigned to you yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {pendingReports.map((item) => (
                      <div key={item.userId} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium">{item.memberName}</p>
                          <p className="text-sm text-slate-500">{item.email}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            Panel {item.panelDate ? new Date(item.panelDate).toLocaleDateString("en-AU") : "—"}
                            {" · "}Score {item.overallHealthScore}
                            {" · "}
                            <span className="capitalize">{item.approvalStatus.replaceAll("_", " ")}</span>
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/admin/crm/customers/${item.userId}`}>Member</Link>
                          </Button>
                          <Button size="sm" onClick={() => setReportDialogUserId(item.userId)}>
                            Review / release
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Care Communications Tab */}
          <TabsContent value="care-comms" className="mt-6">
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
                <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-amber-100 rounded-lg"><MessageSquare className="w-5 h-5 text-amber-600" /></div><div><p className="text-2xl font-bold">{patientStats.pendingCareComms}</p><p className="text-sm text-slate-500">Pending Tasks</p></div></div></CardContent></Card>
                <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-red-100 rounded-lg"><AlertCircle className="w-5 h-5 text-red-600" /></div><div><p className="text-2xl font-bold">{patientStats.highPriorityCareComms}</p><p className="text-sm text-slate-500">High Priority</p></div></div></CardContent></Card>
                <Card><CardContent className="p-4"><div className="flex items-center gap-3"><div className="p-2 bg-green-100 rounded-lg"><CheckCircle2 className="w-5 h-5 text-green-600" /></div><div><p className="text-2xl font-bold">{careCommunications.filter(c => c.status === "COMPLETED").length}</p><p className="text-sm text-slate-500">Completed</p></div></div></CardContent></Card>
              </div>

              <Card>
                <CardHeader><CardTitle>Care Communications</CardTitle></CardHeader>
                <CardContent>
                  {loadingCareComs ? (
                    <div className="flex items-center justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-slate-400" /></div>
                  ) : careCommunications.length === 0 ? (
                    <div className="text-center py-12 text-slate-500">
                      <MessageSquare className="w-16 h-16 mx-auto mb-4 opacity-30" />
                      <p className="font-medium">No care communications</p>
                      <p className="text-sm mt-1">Tasks related to your patients will appear here</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {careCommunications.map((cc) => (
                        <div key={cc.id} className="p-4 border rounded-lg hover:bg-slate-50 transition-colors">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                {getPriorityBadge(cc.priority)}
                                <Badge variant="outline" className="capitalize">{cc.type.replace(/_/g, ' ')}</Badge>
                              </div>
                              <p className="font-medium">{cc.subject || "Care Task"}</p>
                              <p className="text-sm text-slate-500 mt-1">Patient: <Link href={`/admin/crm/customers/${cc.userId}`} className="text-blue-600 hover:underline">{cc.patientName}</Link></p>
                              {cc.notes && <p className="text-sm text-slate-600 mt-2 line-clamp-2">{cc.notes}</p>}
                            </div>
                            <div className="text-right text-sm text-slate-500">
                              {cc.dueDate && <p className="font-medium text-amber-600">Due: {format(new Date(cc.dueDate), "d MMM")}</p>}
                              <p className="mt-1">Created {formatDistanceToNow(new Date(cc.createdAt), { addSuffix: true })}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={showDecisionDialog} onOpenChange={setShowDecisionDialog}>
        <DialogContent
          className={
            decisionType === "APPROVED_PENDING_TESTS"
              ? "max-w-2xl max-h-[92vh] flex flex-col gap-0 p-0 overflow-hidden sm:max-w-2xl"
              : "max-w-2xl max-h-[90vh] overflow-y-auto"
          }
        >
          <DialogHeader
            className={
              decisionType === "APPROVED_PENDING_TESTS"
                ? "px-6 pt-6 pb-3 shrink-0 border-b"
                : undefined
            }
          >
            <DialogTitle>
              {decisionType === "APPROVED" &&
                (programConsultTab === "HAIR_LOSS"
                  ? "Approve Patient — Hair"
                  : programConsultTab === "MENS_HEALTH_SEXUAL"
                    ? "Approve Patient — Men's ED"
                    : programConsultTab === "WOMENS_HEALTH_SEXUAL"
                      ? "Approve Patient — Women's Wellness"
                      : "Approve Patient")}
              {decisionType === "APPROVED_NO_TREATMENT" &&
                (programConsultTab === "MEMBERSHIP"
                  ? "Approve Patient — Membership"
                  : "Approve Patient (No Treatment)")}
              {decisionType === "DECLINED" && "Decline program"}
              {decisionType === "APPROVED_PENDING_TESTS" && (
                <span className="flex items-center gap-2">
                  <FlaskConical className="w-5 h-5 text-amber-600" />
                  Approve Pending Tests
                </span>
              )}
            </DialogTitle>
            <DialogDescription>
              {decisionType === "APPROVED_PENDING_TESTS"
                ? `Generate the pathology referral PDF (and email if needed) before submitting the approval for ${selectedConsultation?.patient.fullName ?? "this patient"}.`
                : "Complete the required fields below."}
            </DialogDescription>
          </DialogHeader>
          <div
            className={
              decisionType === "APPROVED_PENDING_TESTS"
                ? "flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-6"
                : "space-y-6 py-4"
            }
          >
            <div className="space-y-4">
              <div className="flex items-center space-x-2">
                <Checkbox id="consultationCompleted" checked={consultationCompleted} onCheckedChange={(c) => setConsultationCompleted(c === true)} />
                <Label htmlFor="consultationCompleted" className="font-semibold">Consultation completed *</Label>
              </div>
              <div className="space-y-2">
                <Label htmlFor="clinicalNotes">Clinical Notes *</Label>
                <Textarea id="clinicalNotes" value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} placeholder="Document findings..." rows={4} />
              </div>
            </div>
            <Separator />

            {decisionType === "APPROVED" && decisionOptions && (
              <div className="space-y-4">
                {programConsultTab === "HAIR_LOSS" && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600">Hair-loss medication</p>
                    <div className="flex flex-wrap gap-2">
                      {HAIR_LOSS_MEDICATION_SUGGESTIONS.map((suggestion) => (
                        <Button
                          key={suggestion.name}
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-auto py-1.5"
                          onClick={() => {
                            setMedicationName(suggestion.name);
                            setMedicationGenericName(suggestion.generic);
                            setMedicationStrength(suggestion.strength);
                            setMedicationForm(suggestion.form);
                            setMedicationDosage(suggestion.dosage);
                            setMedicationFrequency(suggestion.frequency);
                          }}
                        >
                          {suggestion.name}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                {programConsultTab === "MENS_HEALTH_SEXUAL" && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600">ED medication</p>
                    <div className="flex flex-wrap gap-2">
                      {MENS_ED_MEDICATION_SUGGESTIONS.map((suggestion) => (
                        <Button
                          key={`${suggestion.name}-${suggestion.strength}`}
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-auto py-1.5"
                          onClick={() => {
                            setMedicationName(suggestion.name);
                            setMedicationGenericName(suggestion.generic);
                            setMedicationStrength(suggestion.strength);
                            setMedicationForm(suggestion.form);
                            setMedicationDosage(suggestion.dosage);
                            setMedicationFrequency(suggestion.frequency);
                          }}
                        >
                          {suggestion.name} {suggestion.strength}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                {programConsultTab === "WOMENS_HEALTH_SEXUAL" && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600">Women&apos;s Wellness medication</p>
                    <div className="flex flex-wrap gap-2">
                      {WOMENS_WELLNESS_MEDICATION_SUGGESTIONS.map((suggestion) => (
                        <Button
                          key={`${suggestion.name}-${suggestion.strength}`}
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-auto py-1.5"
                          onClick={() => {
                            setMedicationName(suggestion.name);
                            setMedicationGenericName(suggestion.generic);
                            setMedicationStrength(suggestion.strength);
                            setMedicationForm(suggestion.form);
                            setMedicationDosage(suggestion.dosage);
                            setMedicationFrequency(suggestion.frequency);
                          }}
                        >
                          {suggestion.name} {suggestion.strength}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Medication Name *</Label>
                    <Input
                      value={medicationName}
                      onChange={(e) => setMedicationName(e.target.value)}
                      placeholder={
                        programConsultTab === "HAIR_LOSS"
                          ? "e.g. Finasteride"
                          : programConsultTab === "MENS_HEALTH_SEXUAL"
                            ? "e.g. Sildenafil"
                            : programConsultTab === "WOMENS_HEALTH_SEXUAL"
                              ? "e.g. Estradiol"
                              : "e.g. Ozempic"
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Generic Name *</Label>
                    <Input
                      value={medicationGenericName}
                      onChange={(e) => setMedicationGenericName(e.target.value)}
                      placeholder={
                        programConsultTab === "HAIR_LOSS"
                          ? "e.g. Minoxidil"
                          : programConsultTab === "MENS_HEALTH_SEXUAL"
                            ? "e.g. Tadalafil"
                            : programConsultTab === "WOMENS_HEALTH_SEXUAL"
                              ? "e.g. Progesterone"
                              : "e.g. Semaglutide"
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Strength *</Label>
                    <Input value={medicationStrength} onChange={(e) => setMedicationStrength(e.target.value)} placeholder="e.g. 0.25mg" />
                  </div>
                  <div className="space-y-2">
                    <Label>Form *</Label>
                    <Select value={medicationForm} onValueChange={setMedicationForm}>
                      <SelectTrigger><SelectValue placeholder="Select form" /></SelectTrigger>
                      <SelectContent>
                        {decisionOptions.medicationForms.map((form) => (
                          <SelectItem key={form} value={form}>{form}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Dosage *</Label>
                    <Input value={medicationDosage} onChange={(e) => setMedicationDosage(e.target.value)} placeholder="e.g. 0.25mg weekly" />
                  </div>
                  <div className="space-y-2">
                    <Label>Frequency *</Label>
                    <Select value={medicationFrequency} onValueChange={setMedicationFrequency}>
                      <SelectTrigger><SelectValue placeholder="Select frequency" /></SelectTrigger>
                      <SelectContent>
                        {decisionOptions.frequencyOptions.map((f) => (
                          <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Quantity *</Label>
                    <Input value={medicationQuantity} onChange={(e) => setMedicationQuantity(e.target.value)} placeholder="e.g. 4" />
                  </div>
                  <div className="space-y-2">
                    <Label>Quantity Unit *</Label>
                    <Select value={medicationQuantityUnit} onValueChange={setMedicationQuantityUnit}>
                      <SelectTrigger><SelectValue placeholder="Select unit" /></SelectTrigger>
                      <SelectContent>
                        {decisionOptions.quantityUnits.map((unit) => (
                          <SelectItem key={unit} value={unit}>{unit}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Repeats</Label>
                    <Select value={repeats.toString()} onValueChange={(v) => setRepeats(Number(v))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{decisionOptions.repeatsOptions.map((o) => <SelectItem key={o.value} value={o.value.toString()}>{o.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Follow-up</Label>
                    <Select value={followUpTiming} onValueChange={setFollowUpTiming}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>{decisionOptions.followUpOptions.map((o) => <SelectItem key={o.id} value={o.label}>{o.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-3 pt-4 border-t">
                  <div className="flex items-center space-x-2"><Checkbox id="contra" checked={contraindicationsReviewed} onCheckedChange={(c) => setContraindicationsReviewed(c === true)} /><Label htmlFor="contra">Contraindications reviewed *</Label></div>
                  <div className="flex items-center space-x-2"><Checkbox id="counsel" checked={patientCounsellingDocumented} onCheckedChange={(c) => setPatientCounsellingDocumented(c === true)} /><Label htmlFor="counsel">Patient counselling documented *</Label></div>
                </div>
              </div>
            )}

            {decisionType === "APPROVED_NO_TREATMENT" && decisionOptions && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Follow-up</Label>
                    <Select value={followUpTiming} onValueChange={setFollowUpTiming}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>{decisionOptions.followUpOptions.map((o) => <SelectItem key={o.id} value={o.label}>{o.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-3 pt-4 border-t">
                  <div className="flex items-center space-x-2"><Checkbox id="contra" checked={contraindicationsReviewed} onCheckedChange={(c) => setContraindicationsReviewed(c === true)} /><Label htmlFor="contra">Contraindications reviewed *</Label></div>
                  <div className="flex items-center space-x-2"><Checkbox id="counsel" checked={patientCounsellingDocumented} onCheckedChange={(c) => setPatientCounsellingDocumented(c === true)} /><Label htmlFor="counsel">Patient counselling documented *</Label></div>
                </div>
              </div>
            )}

            {decisionType === "DECLINED" && decisionOptions && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Decline Reason *</Label>
                  <Select value={declineReason} onValueChange={setDeclineReason}>
                    <SelectTrigger><SelectValue placeholder="Select reason" /></SelectTrigger>
                    <SelectContent>{decisionOptions.declineReasons.map((r) => <SelectItem key={r.id} value={r.id}>{r.text}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                {declineReason === "other_medical" && <div className="space-y-2"><Label>Specify</Label><Input value={declineReasonOther} onChange={(e) => setDeclineReasonOther(e.target.value)} /></div>}
                <div className="space-y-2">
                  <Label>Safe Next-Step Guidance *</Label>
                  <Textarea value={safeNextStepGuidance} onChange={(e) => setSafeNextStepGuidance(e.target.value)} placeholder="Guidance for patient..." rows={3} />
                </div>
                <div className="space-y-3 pt-4 border-t">
                  <div className="flex items-center space-x-2"><Checkbox id="cpFollow" checked={carePartnerFollowUpRequired} onCheckedChange={(c) => setCarePartnerFollowUpRequired(c === true)} /><Label htmlFor="cpFollow">Care partner follow-up required</Label></div>
                  <div className="flex items-center space-x-2"><Checkbox id="gpRef" checked={gpReferralSuggested} onCheckedChange={(c) => setGpReferralSuggested(c === true)} /><Label htmlFor="gpRef">GP referral suggested</Label></div>
                </div>
              </div>
            )}

            {decisionType === "APPROVED_PENDING_TESTS" && (
              <>
                <PathologyReferralFormFields
                  form={pendingTestsReferralForm}
                  idPrefix="pending-tests-"
                />
                <section className="rounded-lg border p-4 space-y-4">
                  <h3 className="text-sm font-semibold">4. Approval workflow</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Follow-up timeframe</Label>
                      <Select value={testFollowUpTimeframe} onValueChange={setTestFollowUpTimeframe}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1 week">1 week</SelectItem>
                          <SelectItem value="2 weeks">2 weeks</SelectItem>
                          <SelectItem value="3 weeks">3 weeks</SelectItem>
                          <SelectItem value="4 weeks">4 weeks</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-end">
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="waitResults"
                          checked={treatmentMustWaitForResults}
                          onCheckedChange={(c) => setTreatmentMustWaitForResults(c === true)}
                        />
                        <Label htmlFor="waitResults" className="text-sm">
                          Must wait for results before treatment
                        </Label>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Use &quot;Generate PDF &amp; email&quot; below to preview and send the referral
                    before final approval. Submit only when you are ready to complete the decision.
                  </p>
                </section>
              </>
            )}
          </div>
          <DialogFooter
            className={
              decisionType === "APPROVED_PENDING_TESTS"
                ? "gap-2 flex-col sm:flex-row px-6 py-4 border-t bg-white shrink-0"
                : undefined
            }
          >
            <Button variant="outline" onClick={() => setShowDecisionDialog(false)}>
              Cancel
            </Button>
            {decisionType === "APPROVED_PENDING_TESTS" && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleGeneratePendingTestsReferral}
                disabled={pendingTestsReferralForm.submitting || processing}
              >
                {pendingTestsReferralForm.submitting ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : pendingTestsReferralForm.emailToPatient ? (
                  <Mail className="w-4 h-4 mr-2" />
                ) : (
                  <Download className="w-4 h-4 mr-2" />
                )}
                {pendingTestsReferralForm.emailToPatient
                  ? "Generate PDF & email patient"
                  : "Generate & download PDF"}
              </Button>
            )}
            <Button
              onClick={submitDecision}
              disabled={
                processing ||
                !consultationCompleted ||
                !clinicalNotes ||
                (decisionType === "APPROVED_PENDING_TESTS" &&
                  !pendingTestsReferralForm.hasTestsSelected)
              }
              className={
              decisionType === "APPROVED" ? "bg-green-600 hover:bg-green-700" :
              decisionType === "APPROVED_NO_TREATMENT" ? "bg-blue-600 hover:bg-blue-700" :
              decisionType === "DECLINED" ? "bg-red-600 hover:bg-red-700" :
              "bg-amber-600 hover:bg-amber-700"
            }>
              {processing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {decisionType === "APPROVED" && "Approve & Prescribe"}
              {decisionType === "APPROVED_NO_TREATMENT" && "Approve (No Treatment)"}
              {decisionType === "DECLINED" && "Decline program"}
              {decisionType === "APPROVED_PENDING_TESTS" && "Submit & Order Tests"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {patientBrief && selectedConsultation && (
        <PathologyReferralDialog
          open={showPathologyReferral}
          onOpenChange={setShowPathologyReferral}
          patient={{
            id: patientBrief.patient.id,
            fullName: patientBrief.patient.fullName,
            email: patientBrief.patient.email,
            dateOfBirth: patientBrief.patient.dateOfBirth,
            address: patientBrief.patient.address,
            phone: patientBrief.patient.phone,
            gender: patientBrief.patient.gender,
            subscriptionTier: patientBrief.status.selectedPlan,
          }}
          consultationId={selectedConsultation.id}
        />
      )}

      <HolisticReportReviewDialog
        open={Boolean(reportDialogUserId)}
        onOpenChange={(open) => {
          if (!open) setReportDialogUserId(null);
        }}
        userId={reportDialogUserId}
        mode="doctor"
        role={user?.role || "DOCTOR"}
        doctors={[]}
        onChanged={fetchPendingReports}
      />
    </div>
  );
}
