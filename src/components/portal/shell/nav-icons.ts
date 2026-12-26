import {
  Activity,
  Bell,
  CalendarClock,
  CreditCard,
  FileText,
  Gift,
  Home,
  LayoutGrid,
  LifeBuoy,
  MessageSquare,
  Settings,
  Target,
  Watch,
  type LucideIcon,
} from "lucide-react";
import type { ProfileItem, SectionId } from "@/lib/portal/navigation";

/** One line-icon per destination, the same on every surface that lists it. */
export const SECTION_ICON: Record<Exclude<SectionId, "profile">, LucideIcon> = {
  overview: Home,
  health: Activity,
  reports: FileText,
  timeline: CalendarClock,
  plans: Target,
  services: LayoutGrid,
  "care-team": LifeBuoy,
  wearables: Watch,
  reminders: Bell,
  refer: Gift,
};

export const PROFILE_ICON: Record<ProfileItem["id"], LucideIcon> = {
  settings: Settings,
  billing: CreditCard,
  messages: MessageSquare,
};
