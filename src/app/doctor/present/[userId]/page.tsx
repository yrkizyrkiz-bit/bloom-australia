import { redirect } from "next/navigation";
import { requireDoctorOrAdmin } from "@/lib/auth/require-clinical-staff";
import { assertCanPresentMember, loadConsultResults } from "@/lib/doctor/consult-results-service";
import { ConsultResultsBoard } from "@/components/admin/ConsultResultsBoard";

type PageProps = {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ healthCheck?: string; consult?: string }>;
};

export const dynamic = "force-dynamic";

export default async function PresentResultsPage({ params, searchParams }: PageProps) {
  const auth = await requireDoctorOrAdmin();
  if ("error" in auth) redirect("/login");
  const { userId } = await params;
  const query = await searchParams;
  try {
    await assertCanPresentMember(auth, userId);
    const results = await loadConsultResults(userId, {
      healthCheckId: query.healthCheck ?? null,
      consultId: query.consult ?? null,
    });
    return <ConsultResultsBoard initial={results} />;
  } catch (error) {
    const message = error instanceof Error ? error.message : "The results could not be opened";
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="font-serif text-2xl">Results</h1>
        <p className="mt-3 text-sm text-[#5c6b57]">{message}</p>
      </main>
    );
  }
}
