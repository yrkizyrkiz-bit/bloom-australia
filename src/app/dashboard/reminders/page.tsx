"use client";

import { useAuth } from "@/contexts/AuthContext";
import { RemindersCard } from "@/components/dashboard/RemindersCard";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";

const DESCRIPTION = "Upcoming tests, appointments and daily reminders.";

/** Reminders. */
export default function RemindersPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-6">
      <PortalPageHeader title="Reminders" description={DESCRIPTION} />
      <RemindersCard userId={user?.id || ""} />
    </div>
  );
}
