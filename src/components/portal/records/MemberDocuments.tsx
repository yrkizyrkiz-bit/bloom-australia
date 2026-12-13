"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { RECORD_TYPE_LABEL, type RecordType } from "@/lib/records/upload-policy";

interface MemberDocument {
  id: string;
  title: string;
  type: RecordType;
  provider: string | null;
  dateLabel: string | null;
  statusLabel: string;
  downloadable: boolean;
}

/** Documents the member added. Separate from blood tests already on the file. */
export function MemberDocuments() {
  const [documents, setDocuments] = useState<MemberDocument[] | null>(null);

  useEffect(() => {
    fetch("/api/portal/uploads", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        const body = (await response.json()) as { documents?: MemberDocument[] };
        setDocuments(body.documents ?? []);
      })
      .catch(() => setDocuments([]));
  }, []);

  if (!documents || documents.length === 0) return null;

  return (
    <section className="space-y-3" aria-label="Documents you added">
      <h2 className="text-base font-semibold text-foreground">Documents you added</h2>
      <ul className="space-y-2">
        {documents.map((document) => (
          <li
            key={document.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 sm:p-4"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <FileText className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-foreground sm:text-base">{document.title}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">
                {RECORD_TYPE_LABEL[document.type] ?? "Other"}
                {document.dateLabel ? ` · ${document.dateLabel}` : ""}
                {document.provider ? ` · ${document.provider}` : ""}
                {` · ${document.statusLabel}`}
              </span>
            </span>
            {document.downloadable && (
              <Button asChild variant="outline" className="h-11 rounded-full">
                <a href={`/api/portal/uploads/${document.id}/file`}>Download</a>
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        These files are waiting for a person to review them. They do not change your biomarker results.{" "}
        <Link href={MEMBER_ROUTES.upload} className="font-medium text-primary underline-offset-4 hover:underline">
          Add another
        </Link>
      </p>
    </section>
  );
}
