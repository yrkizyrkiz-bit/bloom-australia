"use client";

import { useState, useEffect, useMemo, type ComponentType } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Calendar,
  Clock,
  User,
  Video,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Plus,
  Filter,
  Search,
  Loader2,
  CheckCircle,
  XCircle,
  AlertCircle,
  MoreHorizontal,
  RefreshCw,
  Stethoscope,
  CalendarDays,
  List,
  CalendarClock,
} from "lucide-react";
import { RescheduleBookingDialog } from "@/components/admin/RescheduleBookingDialog";
import { rescheduleDialogKind } from "@/lib/admin/reschedule-dialog-kind";
import { CancelBookingDialog } from "@/components/admin/CancelBookingDialog";
import { NewBookingDialog } from "@/components/admin/NewBookingDialog";
import { BookingChangeHistory } from "@/components/admin/BookingChangeHistory";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  addSydneyDays,
  formatSydneyDate,
  formatSydneyTime,
  getSydneyDateKey,
  getSydneyDayOfWeek,
  getSydneyWeekEnd,
  getSydneyWeekStart,
  getSydneyYmd,
  isSameSydneyDay,
  sydneyLocalToUtc,
} from "@/lib/sydney-time";

const APPOINTMENT_STATUS_VALUES = new Set([
  "SCHEDULED",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
]);

interface Booking {
  id: string;
  userId: string;
  patientName: string;
  patientEmail: string;
  type: string;
  typeLabel?: string;
  title: string;
  scheduledAt: string;
  duration: number;
  location: string;
  online?: boolean;
  status: "SCHEDULED" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW" | "BOOKING_CONFIRMED" | "SLOT_HELD" | "BOOKING_CANCELLED" | "BOOKING_COMPLETED" | "BOOKING_NO_SHOW" | "BOOKING_RESCHEDULED";
  notes?: string;
  doctorName?: string;
  doctorId?: string | null;
  assignedName?: string | null;
  bookedBy?: string | null;
  bookedAt?: string | null;
  program?: string;
  source?: "consultation" | "appointment";
  incomplete?: boolean;
}

interface DoctorOption {
  id: string;
  firstName: string;
  lastName: string;
}

const CANCELLED_STATUSES = new Set(["CANCELLED", "BOOKING_CANCELLED"]);
const COMPLETED_STATUSES = new Set(["COMPLETED", "BOOKING_COMPLETED"]);

function canManageBooking(booking: Booking): boolean {
  return !CANCELLED_STATUSES.has(booking.status) && !COMPLETED_STATUSES.has(booking.status);
}

function bookingTone(booking: Booking): { bg: string; text: string } {
  if (booking.incomplete) return { bg: "bg-red-100", text: "text-red-700" };
  const style = STATUS_STYLES[booking.status];
  return { bg: style?.bg || "bg-gray-100", text: style?.text || "text-gray-700" };
}

interface DayBookings {
  date: string;
  dayName: string;
  dayNumber: number;
  isToday: boolean;
  isWeekend: boolean;
  bookings: Booking[];
}

const CONFIRMED_STATUSES = new Set(["CONFIRMED", "BOOKING_CONFIRMED"]);
const PENDING_STATUSES = new Set(["SCHEDULED", "SLOT_HELD", "BOOKING_RESCHEDULED"]);

const BOOKING_STATUS_OPTIONS = [
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "BOOKING_CONFIRMED", label: "Booking Confirmed" },
  { value: "SLOT_HELD", label: "Slot Held" },
  { value: "BOOKING_RESCHEDULED", label: "Rescheduled" },
  { value: "COMPLETED", label: "Completed" },
  { value: "BOOKING_COMPLETED", label: "Booking Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "BOOKING_CANCELLED", label: "Booking Cancelled" },
  { value: "NO_SHOW", label: "No Show" },
  { value: "BOOKING_NO_SHOW", label: "Booking No Show" },
] as const;

function formatStatusLabel(status: string): string {
  return (
    BOOKING_STATUS_OPTIONS.find((option) => option.value === status)?.label ??
    status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

function patientInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

const STATUS_STYLES: Record<string, { bg: string; text: string; icon: ComponentType<{ className?: string }> }> = {
  SCHEDULED: { bg: "bg-blue-100", text: "text-blue-700", icon: Clock },
  CONFIRMED: { bg: "bg-green-100", text: "text-green-700", icon: CheckCircle },
  COMPLETED: { bg: "bg-gray-100", text: "text-gray-700", icon: CheckCircle },
  CANCELLED: { bg: "bg-red-100", text: "text-red-700", icon: XCircle },
  NO_SHOW: { bg: "bg-orange-100", text: "text-orange-700", icon: AlertCircle },
  SLOT_HELD: { bg: "bg-amber-100", text: "text-amber-700", icon: Clock },
  BOOKING_CONFIRMED: { bg: "bg-green-100", text: "text-green-700", icon: CheckCircle },
  BOOKING_CANCELLED: { bg: "bg-red-100", text: "text-red-700", icon: XCircle },
  BOOKING_COMPLETED: { bg: "bg-gray-100", text: "text-gray-700", icon: CheckCircle },
  BOOKING_NO_SHOW: { bg: "bg-orange-100", text: "text-orange-700", icon: AlertCircle },
  BOOKING_RESCHEDULED: { bg: "bg-purple-100", text: "text-purple-700", icon: Calendar },
};

const CONSULTATION_TYPES = [
  { value: "all", label: "All Types" },
  { value: "DOCTOR_CONSULT", label: "Doctor Consult" },
  { value: "DEXA_SCAN", label: "DEXA scan" },
  { value: "BLOOD_DRAW", label: "Blood Draw" },
  { value: "PHYSICAL_TEST", label: "Physical test - care partner" },
];

function bookingTypeLabel(booking: Booking): string {
  return booking.typeLabel || booking.type.replace(/_/g, " ");
}

function isOnlineBooking(booking: Booking): boolean {
  return booking.online === true || booking.location === "Online" || booking.location === "Video";
}

const TIME_SLOTS = Array.from({ length: 11 }, (_, i) => {
  const hour = 9 + i;
  return `${hour.toString().padStart(2, "0")}:00`;
});

export default function BookingsCalendarPage() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"week" | "day" | "list">("week");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<Booking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [assigningDoctor, setAssigningDoctor] = useState(false);
  const isDoctor = user?.role === "DOCTOR";
  const isDexaClinician = user?.role === "DEXA_CLINICIAN";
  const canUpdateStatus = !isDoctor;
  const canManageCalendar = !isDoctor && !isDexaClinician;

  useEffect(() => {
    const day = new URLSearchParams(window.location.search).get("day");
    const match = day ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
    if (!match) return;
    setCurrentDate(
      sydneyLocalToUtc(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0)
    );
  }, []);

  // Fetch bookings
  useEffect(() => {
    fetchBookings();
  }, [currentDate]);

  useEffect(() => {
    if (isDoctor || isDexaClinician) return;

    fetch("/api/admin/staff")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.staff) {
          setDoctors(
            data.staff
              .filter((s: { role: string }) => s.role === "DOCTOR")
              .map((s: { id: string; firstName: string; lastName: string }) => ({
                id: s.id,
                firstName: s.firstName,
                lastName: s.lastName,
              }))
          );
        }
      })
      .catch(() => {});
  }, [isDoctor, isDexaClinician]);

  const fetchBookings = async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const startOfWeek = getSydneyWeekStart(currentDate);
      const endOfWeek = getSydneyWeekEnd(startOfWeek);

      const response = await fetch(
        `/api/admin/bookings?start=${startOfWeek.toISOString()}&end=${endOfWeek.toISOString()}`
      );

      if (response.ok) {
        const data = await response.json();
        setBookings(data.bookings || []);
      } else {
        const body = await response.json().catch(() => null);
        const message = body?.error || `Failed to load bookings (${response.status})`;
        setFetchError(message);
        setBookings([]);
        toast.error(message);
      }
    } catch (error) {
      console.error("Error fetching bookings:", error);
      const message = "Unable to load bookings. Please refresh and try again.";
      setFetchError(message);
      setBookings([]);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  // Filter bookings
  const filteredBookings = useMemo(() => {
    return bookings.filter((booking) => {
      if (filterStatus !== "all" && booking.status !== filterStatus) return false;
      if (filterType !== "all" && booking.type !== filterType) return false;
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        return (
          (booking.patientName || "").toLowerCase().includes(query) ||
          (booking.patientEmail || "").toLowerCase().includes(query) ||
          (booking.title || "").toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [bookings, filterStatus, filterType, searchQuery]);

  // Get week days for calendar
  const weekDays = useMemo((): DayBookings[] => {
    const days: DayBookings[] = [];
    const weekStart = getSydneyWeekStart(currentDate);
    const weekStartYmd = getSydneyYmd(weekStart);

    for (let i = 0; i < 7; i++) {
      const ymd = addSydneyDays(weekStartYmd, i);
      const dayAnchor = sydneyLocalToUtc(ymd.year, ymd.month, ymd.day, 12, 0);
      const dayKey = getSydneyDateKey(dayAnchor);

      const dayBookings = filteredBookings.filter(
        (b) => getSydneyDateKey(b.scheduledAt) === dayKey
      );

      const dow = getSydneyDayOfWeek(dayAnchor);

      days.push({
        date: dayAnchor.toISOString(),
        dayName: formatSydneyDate(dayAnchor, { weekday: "short" }),
        dayNumber: ymd.day,
        isToday: isSameSydneyDay(dayAnchor, new Date()),
        isWeekend: dow === 0 || dow === 6,
        bookings: dayBookings,
      });
    }

    return days;
  }, [currentDate, filteredBookings]);

  // Navigation
  const navigateWeek = (direction: number) => {
    const newDate = new Date(currentDate);
    newDate.setDate(currentDate.getDate() + direction * 7);
    setCurrentDate(newDate);
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  // Stats
  const stats = useMemo(() => {
    const todayBookings = bookings.filter((b) =>
      isSameSydneyDay(b.scheduledAt, new Date())
    );

    return {
      todayCount: todayBookings.length,
      weekCount: bookings.length,
      confirmedCount: bookings.filter((b) => CONFIRMED_STATUSES.has(b.status)).length,
      pendingCount: bookings.filter((b) => PENDING_STATUSES.has(b.status)).length,
    };
  }, [bookings]);

  const getWeekDateRange = () => {
    const startOfWeek = getSydneyWeekStart(currentDate);
    const endYmd = addSydneyDays(getSydneyYmd(startOfWeek), 6);
    const endOfWeek = sydneyLocalToUtc(endYmd.year, endYmd.month, endYmd.day, 12, 0);

    return `${formatSydneyDate(startOfWeek, {
      day: "numeric",
      month: "short",
    })} - ${formatSydneyDate(endOfWeek, {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`;
  };

  const handleAssignDoctor = async (bookingId: string, doctorId: string) => {
    if (!doctorId) return;
    setAssigningDoctor(true);
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "assign_doctor", doctorId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to assign doctor");

      const doctor = doctors.find((d) => d.id === doctorId);
      const doctorName = doctor ? `Dr. ${doctor.firstName} ${doctor.lastName}` : "Assigned";
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId ? { ...b, doctorId, doctorName, assignedName: doctorName } : b
        )
      );
      if (selectedBooking?.id === bookingId) {
        setSelectedBooking({ ...selectedBooking, doctorId, doctorName, assignedName: doctorName });
      }
      toast.success(`Assigned ${doctorName}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to assign doctor");
    } finally {
      setAssigningDoctor(false);
    }
  };

  const handleStatusChange = async (bookingId: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_status", status: newStatus }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status");

      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? { ...b, status: newStatus as Booking["status"] } : b))
      );
      if (selectedBooking?.id === bookingId) {
        setSelectedBooking({ ...selectedBooking, status: newStatus as Booking["status"] });
      }
      toast.success(`Booking status updated to ${formatStatusLabel(newStatus)}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update status");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading bookings...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif text-foreground flex items-center gap-2">
            <Calendar className="w-6 h-6 sm:w-7 sm:h-7 text-primary" />
            {isDoctor || isDexaClinician ? "My Bookings" : "Bookings Calendar"}
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground mt-1">
            {isDoctor
              ? "Your assigned consultations and appointments"
              : isDexaClinician
                ? "Your assigned DEXA bookings. Mark a visit completed from booking details."
                : "Manage all consultations and appointments across patients"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={fetchBookings} className="flex-1 sm:flex-none">
            <RefreshCw className="w-4 h-4 mr-2" />
            Refresh
          </Button>
          {canManageCalendar && (
            <Button onClick={() => setShowNewBooking(true)}>
              <Plus className="w-4 h-4 mr-2" />
              New Booking
            </Button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <CardContent className="p-4 sm:pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Today</p>
                <p className="text-2xl sm:text-3xl font-bold">{stats.todayCount}</p>
              </div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                <CalendarDays className="w-5 h-5 sm:w-6 sm:h-6 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">This Week</p>
                <p className="text-2xl sm:text-3xl font-bold">{stats.weekCount}</p>
              </div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-blue-500/10 flex items-center justify-center">
                <Calendar className="w-5 h-5 sm:w-6 sm:h-6 text-blue-500" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Confirmed</p>
                <p className="text-2xl sm:text-3xl font-bold text-green-600">{stats.confirmedCount}</p>
              </div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-green-500/10 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 sm:w-6 sm:h-6 text-green-500" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Pending</p>
                <p className="text-2xl sm:text-3xl font-bold text-amber-600">{stats.pendingCount}</p>
              </div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-amber-500/10 flex items-center justify-center">
                <Clock className="w-5 h-5 sm:w-6 sm:h-6 text-amber-500" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {fetchError && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-destructive">{fetchError}</p>
            <Button variant="outline" size="sm" onClick={fetchBookings}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Filters and Controls */}
      <Card>
        <CardContent className="p-4 sm:pt-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Week Navigation */}
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:flex sm:gap-3">
              <Button variant="outline" size="icon" onClick={() => navigateWeek(-1)}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <div className="text-center min-w-0 sm:min-w-[200px]">
                <p className="font-semibold text-sm sm:text-base truncate">{getWeekDateRange()}</p>
              </div>
              <Button variant="outline" size="icon" onClick={() => navigateWeek(1)}>
                <ChevronRight className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={goToToday} className="col-span-3 sm:col-span-1">
                Today
              </Button>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
              <div className="relative sm:col-span-2 lg:col-span-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search patients..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 w-full lg:w-[200px]"
                />
              </div>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-full lg:w-[140px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  {BOOKING_STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterType} onValueChange={setFilterType}>
                <SelectTrigger className="w-full lg:w-[240px]">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  {CONSULTATION_TYPES.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* View Mode Toggle */}
              <div className="flex border rounded-lg p-1 sm:col-span-2 lg:col-span-1">
                <Button
                  variant={viewMode === "week" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("week")}
                  className="flex-1 gap-1 lg:flex-none"
                >
                  <CalendarDays className="w-4 h-4" />
                  Week
                </Button>
                <Button
                  variant={viewMode === "list" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("list")}
                  className="flex-1 gap-1 lg:flex-none"
                >
                  <List className="w-4 h-4" />
                  List
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Calendar View */}
      {viewMode === "week" && (
        <Card>
          <CardContent className="p-0">
            <div className="md:hidden divide-y">
              {weekDays.map((day) => (
                <div
                  key={day.date}
                  className={`${day.isToday ? "bg-primary/5" : ""}`}
                >
                  <div className="flex items-center justify-between p-4">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">
                        {day.dayName}
                      </p>
                      <p className={`text-lg font-semibold ${day.isToday ? "text-primary" : ""}`}>
                        {formatSydneyDate(day.date, {
                          day: "numeric",
                          month: "short",
                        })}
                      </p>
                    </div>
                    <Badge variant={day.bookings.length > 0 ? "default" : "secondary"}>
                      {day.bookings.length} {day.bookings.length === 1 ? "booking" : "bookings"}
                    </Badge>
                  </div>

                  <div className="px-4 pb-4 space-y-3">
                    {day.bookings.length === 0 ? (
                      <div className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
                        No bookings
                      </div>
                    ) : (
                      day.bookings.map((booking) => {
                        const StatusIcon = STATUS_STYLES[booking.status]?.icon || Clock;
                        const statusStyle = bookingTone(booking);

                        return (
                          <button
                            key={booking.id}
                            onClick={() => setSelectedBooking(booking)}
                            className={`w-full rounded-xl border p-4 text-left shadow-sm transition-all hover:border-primary/40 hover:shadow-md ${
                              booking.incomplete ? "border-red-300 bg-red-50" : "bg-white"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-semibold truncate">{booking.patientName}</p>
                                <p className="text-sm text-muted-foreground truncate">
                                  {booking.title}
                                </p>
                              </div>
                              <Badge className={`${statusStyle?.bg} ${statusStyle?.text} shrink-0`}>
                                <StatusIcon className="w-3 h-3 mr-1" />
                                {booking.incomplete ? "Incomplete" : formatStatusLabel(booking.status)}
                              </Badge>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2 text-sm text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Clock className="w-4 h-4" />
                                {formatSydneyTime(booking.scheduledAt)}
                              </span>
                              <span className="flex items-center gap-1">
                                {isOnlineBooking(booking) ? (
                                  <Video className="w-4 h-4" />
                                ) : (
                                  <MapPin className="w-4 h-4" />
                                )}
                                {booking.duration} min
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:grid grid-cols-7 border-b">
              {weekDays.map((day) => (
                <div
                  key={day.date}
                  className={`p-3 text-center border-r last:border-r-0 ${
                    day.isToday ? "bg-primary/5" : day.isWeekend ? "bg-muted/30" : ""
                  }`}
                >
                  <p className="text-xs text-muted-foreground uppercase">{day.dayName}</p>
                  <p
                    className={`text-lg font-semibold ${
                      day.isToday ? "text-primary" : day.isWeekend ? "text-muted-foreground" : ""
                    }`}
                  >
                    {day.dayNumber}
                  </p>
                  {day.bookings.length > 0 && (
                    <Badge variant="secondary" className="mt-1">
                      {day.bookings.length}
                    </Badge>
                  )}
                </div>
              ))}
            </div>

            <div className="hidden md:grid grid-cols-7 min-h-[500px]">
              {weekDays.map((day) => (
                <div
                  key={day.date}
                  className={`border-r last:border-r-0 p-2 ${
                    day.isToday ? "bg-primary/5" : day.isWeekend ? "bg-muted/20" : ""
                  }`}
                >
                  <ScrollArea className="h-[480px]">
                    <div className="space-y-2">
                      {day.bookings.map((booking) => {
                        const time = formatSydneyTime(booking.scheduledAt);

                        return (
                          <div
                            key={booking.id}
                            onClick={() => setSelectedBooking(booking)}
                            className={`p-2 rounded-lg cursor-pointer hover:shadow-md transition-all border ${
                              booking.incomplete
                                ? "border-red-400 bg-red-100"
                                : STATUS_STYLES[booking.status]?.bg || "bg-gray-100"
                            }`}
                          >
                            <div className="flex items-center gap-1 mb-1">
                              <Clock className="w-3 h-3" />
                              <span className="text-xs font-medium">{time}</span>
                            </div>
                            <p className={`text-sm font-medium truncate ${booking.incomplete ? "text-red-700" : ""}`}>
                              {booking.patientName}
                            </p>
                            <div className="flex items-center gap-1 mt-1">
                              {isOnlineBooking(booking) ? (
                                <Video className="w-3 h-3 text-muted-foreground" />
                              ) : (
                                <MapPin className="w-3 h-3 text-muted-foreground" />
                              )}
                              <span className="text-xs text-muted-foreground">{booking.duration}min</span>
                            </div>
                          </div>
                        );
                      })}

                      {day.bookings.length === 0 && !day.isWeekend && (
                        <div className="text-center py-8 text-muted-foreground text-xs">
                          No bookings
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* List View */}
      {viewMode === "list" && (
        <Card>
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="text-lg">All Bookings</CardTitle>
            <CardDescription>{filteredBookings.length} bookings found</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-[520px] sm:h-[600px]">
              <div className="divide-y">
                {filteredBookings.map((booking) => {
                  const StatusIcon = STATUS_STYLES[booking.status]?.icon || Clock;
                  const statusStyle = bookingTone(booking);

                  return (
                    <div
                      key={booking.id}
                      className={`p-4 hover:bg-muted/30 transition-colors flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between ${
                        booking.incomplete ? "bg-red-50" : ""
                      }`}
                    >
                      <div className="flex items-start gap-3 sm:items-center sm:gap-4">
                        <Avatar className="h-10 w-10">
                          <AvatarFallback className="bg-primary/10 text-primary">
                            {patientInitials(booking.patientName)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/admin/crm/customers/${booking.userId}`}
                            className="font-medium hover:text-primary transition-colors"
                          >
                            {booking.patientName}
                          </Link>
                          <div className="mt-1 grid gap-1 text-sm text-muted-foreground sm:flex sm:items-center sm:gap-3">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {formatSydneyDate(booking.scheduledAt, {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                              })}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatSydneyTime(booking.scheduledAt)}
                            </span>
                            <span className="flex items-center gap-1">
                              {isOnlineBooking(booking) ? (
                                <Video className="w-3 h-3" />
                              ) : (
                                <MapPin className="w-3 h-3" />
                              )}
                              {booking.location}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">{bookingTypeLabel(booking)}</Badge>
                        <Badge className={`${statusStyle?.bg} ${statusStyle?.text}`}>
                          <StatusIcon className="w-3 h-3 mr-1" />
                          {booking.incomplete ? "Incomplete" : formatStatusLabel(booking.status)}
                        </Badge>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm">
                              <MoreHorizontal className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setSelectedBooking(booking)}>
                              View Details
                            </DropdownMenuItem>
                            {canManageCalendar && canManageBooking(booking) && (
                              <DropdownMenuItem onClick={() => setRescheduleTarget(booking)}>
                                <CalendarClock className="w-4 h-4 mr-2" />
                                Reschedule
                              </DropdownMenuItem>
                            )}
                            {canUpdateStatus && (
                              <DropdownMenuItem
                                onClick={() => handleStatusChange(booking.id, "CONFIRMED")}
                              >
                                Mark Confirmed
                              </DropdownMenuItem>
                            )}
                            {canUpdateStatus && (
                              <DropdownMenuItem
                                onClick={() => handleStatusChange(booking.id, "COMPLETED")}
                              >
                                Mark Completed
                              </DropdownMenuItem>
                            )}
                            {canManageCalendar && canManageBooking(booking) && (
                              <DropdownMenuItem
                                onClick={() => setCancelTarget(booking)}
                                className="text-red-600"
                              >
                                Cancel Booking
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  );
                })}

                {filteredBookings.length === 0 && (
                  <div className="py-12 text-center text-muted-foreground">
                    <Calendar className="w-12 h-12 mx-auto mb-4 opacity-30" />
                    <p>No bookings found</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      )}

      {/* Booking Detail Dialog */}
      <Dialog open={!!selectedBooking} onOpenChange={() => setSelectedBooking(null)}>
        <DialogContent className="max-w-md max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Stethoscope className="w-5 h-5 text-primary" />
              Booking Details
            </DialogTitle>
          </DialogHeader>

          {selectedBooking && (
            <div className="space-y-4">
              {/* Patient Info */}
              <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                <Avatar className="h-12 w-12">
                  <AvatarFallback className="bg-primary/10 text-primary text-lg">
                    {patientInitials(selectedBooking.patientName)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="font-semibold">{selectedBooking.patientName}</p>
                  <p className="text-sm text-muted-foreground break-all">{selectedBooking.patientEmail}</p>
                </div>
              </div>

              {/* Details */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Type</span>
                  <Badge variant="outline">{bookingTypeLabel(selectedBooking)}</Badge>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Date</span>
                  <span className="font-medium text-right">
                    {formatSydneyDate(selectedBooking.scheduledAt, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Time (AEST/AEDT)</span>
                  <span className="font-medium">
                    {formatSydneyTime(selectedBooking.scheduledAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Duration</span>
                  <span className="font-medium">{selectedBooking.duration} minutes</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Location</span>
                  <span className="font-medium flex items-center gap-1 text-right">
                    {isOnlineBooking(selectedBooking) ? (
                      <Video className="w-4 h-4" />
                    ) : (
                      <MapPin className="w-4 h-4" />
                    )}
                    {selectedBooking.location}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Assigned</span>
                  <span className="font-medium text-right">
                    {selectedBooking.assignedName || selectedBooking.doctorName || "Unassigned"}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Booked by</span>
                  <span className="font-medium text-right">
                    {selectedBooking.bookedBy || selectedBooking.patientName}
                  </span>
                </div>
                {selectedBooking.bookedAt && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-sm text-muted-foreground">Booked</span>
                    <span className="font-medium text-right">
                      {formatSydneyDate(selectedBooking.bookedAt, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}{" "}
                      {formatSydneyTime(selectedBooking.bookedAt)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground">Status</span>
                  {!canUpdateStatus ? (
                    <Badge variant="outline">
                      {selectedBooking.incomplete ? "Incomplete" : formatStatusLabel(selectedBooking.status)}
                    </Badge>
                  ) : (
                    <Select
                      value={selectedBooking.status}
                      onValueChange={(value) => {
                        handleStatusChange(selectedBooking.id, value);
                        setSelectedBooking({ ...selectedBooking, status: value as Booking["status"] });
                      }}
                    >
                      <SelectTrigger className="w-[160px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BOOKING_STATUS_OPTIONS.filter((option) =>
                          selectedBooking.source === "appointment"
                            ? APPOINTMENT_STATUS_VALUES.has(option.value)
                            : true
                        ).map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                {selectedBooking.program && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm text-muted-foreground">Program</span>
                    <span className="font-medium text-right">{selectedBooking.program}</span>
                  </div>
                )}
                {canManageCalendar && selectedBooking.source === "consultation" && canManageBooking(selectedBooking) && (
                  <div className="space-y-2 pt-1">
                    <Label className="text-sm text-muted-foreground">Assigned doctor</Label>
                    <div className="flex gap-2">
                      <Select
                        value={selectedBooking.doctorId || ""}
                        onValueChange={(doctorId) =>
                          handleAssignDoctor(selectedBooking.id, doctorId)
                        }
                        disabled={assigningDoctor}
                      >
                        <SelectTrigger className="flex-1">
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
                    {selectedBooking.doctorName && (
                      <p className="text-xs text-muted-foreground">
                        Current: {selectedBooking.doctorName}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {canManageCalendar && selectedBooking.source === "consultation" && (
                <BookingChangeHistory bookingId={selectedBooking.id} />
              )}

              {/* Actions */}
              <div className="flex flex-col gap-2 pt-4 border-t">
                {canManageCalendar && canManageBooking(selectedBooking) && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={() => setRescheduleTarget(selectedBooking)}
                    >
                      <CalendarClock className="w-4 h-4 mr-2" />
                      Reschedule
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1 text-red-600 hover:text-red-700"
                      onClick={() => setCancelTarget(selectedBooking)}
                    >
                      <XCircle className="w-4 h-4 mr-2" />
                      Cancel
                    </Button>
                  </div>
                )}
                <div className="grid gap-2 sm:flex">
                  <Link href={`/admin/crm/customers/${selectedBooking.userId}`} className="flex-1">
                    <Button variant="outline" className="w-full">
                      <User className="w-4 h-4 mr-2" />
                      View Patient
                    </Button>
                  </Link>
                  <Button className="flex-1">
                    {isOnlineBooking(selectedBooking) ? (
                      <>
                        <Video className="w-4 h-4 mr-2" />
                        Start Call
                      </>
                    ) : (
                      <>
                        <MapPin className="w-4 h-4 mr-2" />
                        Clinic visit
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {canManageCalendar && (
        <NewBookingDialog
          open={showNewBooking}
          onOpenChange={setShowNewBooking}
          doctors={doctors}
          onSuccess={() => {
            setShowNewBooking(false);
            fetchBookings();
          }}
        />
      )}

      {rescheduleTarget && (
        <RescheduleBookingDialog
          open={!!rescheduleTarget}
          onOpenChange={(open) => !open && setRescheduleTarget(null)}
          bookingId={rescheduleTarget.id}
          patientName={rescheduleTarget.patientName}
          currentScheduledAt={rescheduleTarget.scheduledAt}
          bookingKind={rescheduleDialogKind({
            source: rescheduleTarget.source,
            type: rescheduleTarget.type,
          })}
          location={rescheduleTarget.location}
          onSuccess={() => {
            setRescheduleTarget(null);
            setSelectedBooking(null);
            fetchBookings();
          }}
        />
      )}

      {cancelTarget && (
        <CancelBookingDialog
          open={!!cancelTarget}
          onOpenChange={(open) => !open && setCancelTarget(null)}
          bookingId={cancelTarget.id}
          patientName={cancelTarget.patientName}
          scheduledAt={cancelTarget.scheduledAt}
          onSuccess={() => {
            setCancelTarget(null);
            setSelectedBooking(null);
            fetchBookings();
          }}
        />
      )}
    </div>
  );
}
