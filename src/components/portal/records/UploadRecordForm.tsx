"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PortalPageHeader } from "@/components/portal/common/PortalPageHeader";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  MAX_UPLOAD_BYTES,
  RECORD_TYPES,
  RECORD_TYPE_LABEL,
  UPLOAD_CONSENT_TEXT,
  type RecordType,
} from "@/lib/records/upload-policy";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

export function UploadRecordForm() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [recordType, setRecordType] = useState<RecordType>("PATHOLOGY");
  const [provider, setProvider] = useState("");
  const [recordDate, setRecordDate] = useState("");
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/portal/uploads", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        const body = (await response.json()) as { configured?: boolean };
        setConfigured(body.configured === true);
      })
      .catch(() => setConfigured(false));
  }, []);

  const ready = Boolean(file && consent && configured && !saving);

  const submit = async () => {
    if (!file || !consent || !configured || saving) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Files must be 20 MB or smaller");
      return;
    }
    setSaving(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("recordType", recordType);
      body.set("provider", provider.trim());
      body.set("recordDate", recordDate);
      body.set("consent", "true");
      const created = await fetch("/api/portal/uploads", { method: "POST", body });
      const createdBody = (await created.json()) as { document?: { status?: string }; error?: string };
      if (!created.ok || !createdBody.document) {
        toast.error(createdBody.error || "Could not add that file");
        return;
      }
      toast.success("File stored. A person will review it before any results are added.");
      setFile(null);
      setFileKey((key) => key + 1);
      setConsent(false);
      setProvider("");
      setRecordDate("");
    } catch {
      toast.error("Could not add that file");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PortalPageHeader
        title="Add a record"
        description="Upload a PDF, JPEG or PNG up to 20 MB. It is stored for review and is not added to your biomarkers until a person has checked it."
        actions={
          <Button asChild variant="outline" className="h-11 rounded-full">
            <Link href={MEMBER_ROUTES.records}>Back to records</Link>
          </Button>
        }
      />

      {configured === false && (
        <p className="rounded-2xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          Adding a file needs Cloudflare storage, which is not switched on yet. Your existing blood
          tests are unchanged.
        </p>
      )}

      <form
        className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="record-file">File</Label>
          <Input
            id="record-file"
            key={fileKey}
            type="file"
            accept={ACCEPT}
            className="h-11 cursor-pointer"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <p className="text-xs text-muted-foreground">PDF, JPEG or PNG. 20 MB maximum.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="record-type">Kind of record</Label>
            <select
              id="record-type"
              value={recordType}
              onChange={(event) => setRecordType(event.target.value as RecordType)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {RECORD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {RECORD_TYPE_LABEL[type]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="record-date">Document date</Label>
            <Input
              id="record-date"
              type="date"
              value={recordDate}
              onChange={(event) => setRecordDate(event.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="record-provider">Provider</Label>
          <Input
            id="record-provider"
            value={provider}
            placeholder="For example, the laboratory or clinic"
            onChange={(event) => setProvider(event.target.value)}
          />
        </div>

        <label className="flex items-start gap-3 text-sm text-foreground">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span>{UPLOAD_CONSENT_TEXT}</span>
        </label>

        <div className="flex justify-end">
          <Button type="submit" className="h-11 rounded-full px-5" disabled={!ready}>
            {saving ? "Adding…" : "Add record"}
          </Button>
        </div>
      </form>
    </div>
  );
}
