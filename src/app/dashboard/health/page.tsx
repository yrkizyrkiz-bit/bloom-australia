import { redirect } from "next/navigation";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";

/** Health opens on its first tab. */
export default function HealthIndexPage() {
  redirect(MEMBER_ROUTES.biomarkers);
}
