"use client";

import { useParams } from "next/navigation";
import { RecordDetail } from "@/components/portal/records/RecordDetail";

/** One record. Its address is the day the sample was taken. */
export default function HealthRecordPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  return <RecordDetail recordId={id} />;
}
