import { redirect } from "next/navigation";

/** Old attendance list now lives on the bookings calendar status field. */
export default async function DexaAttendanceRedirect({
  searchParams,
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const { day } = await searchParams;
  const suffix = day?.trim() ? `?day=${encodeURIComponent(day.trim())}` : "";
  redirect(`/admin/bookings${suffix}`);
}
