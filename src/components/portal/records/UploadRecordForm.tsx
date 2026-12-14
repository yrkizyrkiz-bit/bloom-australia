"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, FileText, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { MAX_UPLOAD_BYTES } from "@/lib/records/upload-policy";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

type QueuedFile = {
  id: string;
  file: File;
  status: "ready" | "uploading" | "failed" | "done";
  error?: string;
};

export function UploadRecordForm() {
  const router = useRouter();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [rejectReason, setRejectReason] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  useEffect(() => {
    fetch("/api/portal/uploads", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        const body = (await response.json()) as { configured?: boolean };
        setConfigured(body.configured === true);
      })
      .catch(() => setConfigured(false));
  }, []);

  const pending = files.some((item) => item.status === "ready" || item.status === "failed");
  const canSubmit = pending && configured === true && !saving;

  const close = () => {
    if (saving) return;
    if (pending && !confirmClose) {
      setConfirmClose(true);
      return;
    }
    router.push(MEMBER_ROUTES.records);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || saving) return;
      if (pending && !confirmClose) {
        setConfirmClose(true);
        return;
      }
      router.push(MEMBER_ROUTES.records);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, pending, confirmClose, router]);

  const addFiles = async (list: FileList | File[]) => {
    const incoming = Array.from(list);
    const accepted: QueuedFile[] = [];
    let rejected: string | null = null;
    for (const file of incoming) {
      const type = declaredType(file);
      if (!type) {
        rejected = "Use a PDF, JPEG or PNG.";
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        rejected = "Each file must be 20 MB or smaller.";
        continue;
      }
      if (!(await magicMatches(file, type))) {
        rejected = "That file did not match its type. Use a PDF, JPEG or PNG.";
        continue;
      }
      accepted.push({ id: crypto.randomUUID(), file, status: "ready" });
    }
    setRejectReason(rejected);
    if (accepted.length > 0) {
      setFiles((current) => [...current, ...accepted]);
      setConfirmClose(false);
    }
  };

  const uploadOne = async (item: QueuedFile): Promise<boolean> => {
    const body = new FormData();
    body.set("file", item.file);
    body.set("recordType", "PATHOLOGY");
    body.set("consent", "true");
    const created = await fetch("/api/portal/uploads", { method: "POST", body });
    const createdBody = (await created.json().catch(() => ({}))) as { document?: unknown; error?: string };
    if (!created.ok || !createdBody.document) {
      const message = createdBody.error || "Could not add that file";
      setFiles((current) =>
        current.map((row) => (row.id === item.id ? { ...row, status: "failed", error: message } : row))
      );
      return false;
    }
    setFiles((current) => current.map((row) => (row.id === item.id ? { ...row, status: "done", error: undefined } : row)));
    return true;
  };

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setConfirmClose(false);
    const queue = files.filter((item) => item.status === "ready" || item.status === "failed");
    let failed = 0;
    try {
      for (const item of queue) {
        setFiles((current) =>
          current.map((row) => (row.id === item.id ? { ...row, status: "uploading", error: undefined } : row))
        );
        const ok = await uploadOne(item);
        if (!ok) failed += 1;
      }
    } catch {
      toast.error("Could not add that file");
      setSaving(false);
      return;
    }
    setSaving(false);
    if (failed === 0) {
      toast.success("Records uploaded. We'll add them to your results once they've been checked.");
      router.push(MEMBER_ROUTES.records);
      return;
    }
    toast.error(failed === 1 ? "One file could not be added. You can retry it." : "Some files could not be added. You can retry them.");
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/40" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-full flex-col bg-white text-black"
      >
        <header className="flex h-20 shrink-0 items-center justify-between px-6">
          <h1 id={titleId} className="text-lg font-semibold">
            Upload your records
          </h1>
          <button
            type="button"
            onClick={close}
            disabled={saving}
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/5 outline-none focus-visible:ring-2 focus-visible:ring-black disabled:opacity-40"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-start gap-10 py-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-x-16 lg:py-8">
            <section className="order-2 min-w-0 lg:order-1">
              <h2 className="text-[28px] font-semibold leading-8">
                <span className="text-black/60">Get health insights.</span>
                <br />
                Upload your past medical records
              </h2>
              <img
                src="/images/membership/mens-marquee/in-app-white.webp"
                alt=""
                className="mt-6 block h-auto w-48 max-w-full object-contain"
              />
              <p className="mt-8 text-base leading-5 text-black/60">
                Sanative keeps a past test with the rest of your record. A blood test is read
                automatically, then a person checks it before anything is added to your biomarkers.
              </p>
              <h3 className="mt-6 text-base font-semibold">How it works</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-base leading-5 text-black/80">
                <li>Upload a past test or report from your GP or another provider.</li>
                <li>We read a blood test and hold what we find for review.</li>
                <li>After that check, the results can sit with the rest of your record.</li>
              </ul>
              <h3 className="mt-6 text-base font-semibold">FAQs</h3>
              <div className="mt-2 space-y-3 text-base leading-5">
                <p>
                  <span className="font-semibold">Why should I upload a past record?</span>
                  <span className="mt-1 block text-black/70">
                    It brings an older test into one place, so it can be reviewed with the results you already have.
                  </span>
                </p>
                <p>
                  <span className="font-semibold">What happens after I upload?</span>
                  <span className="mt-1 block text-black/70">
                    The file is stored. A person checks anything read from it before it is added to your biomarkers.
                  </span>
                </p>
              </div>
            </section>

            <section className="order-1 min-w-0 lg:order-2">
              <div className="flex flex-col gap-5">
                {configured === false && (
                  <p className="rounded-xl border border-black/10 bg-black/[0.04] px-4 py-3 text-sm text-black/70">
                    Adding a file needs storage, which is not switched on yet. Your existing blood tests are unchanged.
                  </p>
                )}

                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    void addFiles(event.dataTransfer.files);
                  }}
                  className={`flex min-h-60 flex-col items-center justify-center rounded-2xl border-[1.5px] border-dashed px-6 py-8 text-center ${
                    dragging ? "border-black" : "border-black/20"
                  }`}
                >
                  <p className="text-base text-black/60">
                    {dragging ? "Drop it here to start upload." : "Drop your document here"}
                  </p>
                  {!dragging && <p className="text-base text-black/60">or upload it manually.</p>}
                  <Button
                    type="button"
                    variant="secondary"
                    className="mt-4 h-11 rounded-xl bg-black/[0.04] px-5 text-sm font-semibold text-black hover:bg-black/[0.08]"
                    onClick={() => inputRef.current?.click()}
                    disabled={saving || configured === false}
                  >
                    <Upload className="mr-2 h-4 w-4" aria-hidden />
                    Upload
                  </Button>
                  <input
                    ref={inputRef}
                    type="file"
                    accept={ACCEPT}
                    multiple
                    className="sr-only"
                    onChange={(event) => {
                      if (event.target.files) void addFiles(event.target.files);
                      event.target.value = "";
                    }}
                  />
                  <p className="mt-4 max-w-md px-5 text-sm leading-[18px] text-black/60">
                    Make sure your records are clear and legible, in English, and free of unrelated personal information.
                  </p>
                </div>

                {rejectReason && (
                  <p className="text-sm text-red-700" role="alert">
                    {rejectReason}
                  </p>
                )}

                {files.length > 0 && (
                  <ul className="space-y-2" aria-live="polite">
                    {files.map((item) => (
                      <li key={item.id} className="flex items-center gap-3 rounded-xl border border-black/10 px-3 py-2">
                        <FileText className="h-5 w-5 shrink-0 text-black/50" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{item.file.name}</p>
                          <p className="text-xs text-black/50">
                            {formatSize(item.file.size)}
                            {item.status === "uploading" ? " · Uploading" : ""}
                            {item.status === "done" ? " · Added" : ""}
                            {item.error ? ` · ${item.error}` : ""}
                          </p>
                        </div>
                        {item.status !== "uploading" && item.status !== "done" && (
                          <button
                            type="button"
                            className="rounded-lg px-2 py-1 text-sm text-black/60 outline-none hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-black"
                            onClick={() => setFiles((current) => current.filter((row) => row.id !== item.id))}
                          >
                            Remove
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex flex-col gap-1 text-sm text-black/60 sm:flex-row sm:justify-between">
                  <p>Accepted file types: PDF, JPEG, PNG</p>
                  <p>File size limit up to 20 MB</p>
                </div>

                <details className="rounded-xl border border-black/10">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                    <CircleAlert className="h-5 w-5 shrink-0" aria-hidden />
                    <span className="flex-1">Automated data extraction</span>
                    <span className="text-black/40" aria-hidden>
                      ⌄
                    </span>
                  </summary>
                  <p className="px-4 pb-4 text-sm leading-[18px] text-black/70">
                    Documents are read automatically. What is found is held for a person to check, and is not added to
                    your biomarkers until that check is done. See the{" "}
                    <a href="/terms" target="_blank" rel="noreferrer" className="text-black underline">
                      Terms and Conditions
                    </a>
                    .
                  </p>
                </details>

                <Button
                  type="button"
                  onClick={() => void submit()}
                  disabled={!canSubmit}
                  className="h-14 w-full rounded-[14px] text-base font-semibold disabled:bg-black/[0.04] disabled:text-black/40"
                >
                  {saving ? "Uploading…" : "Submit"}
                </Button>

                {confirmClose && (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-black/[0.04] px-4 py-3 text-sm">
                    <p>Leave without uploading these files?</p>
                    <div className="flex gap-2">
                      <button type="button" className="rounded-lg px-3 py-1.5" onClick={() => setConfirmClose(false)}>
                        Stay
                      </button>
                      <button
                        type="button"
                        className="rounded-lg bg-black px-3 py-1.5 text-white"
                        onClick={() => router.push(MEMBER_ROUTES.records)}
                      >
                        Leave
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-center text-base text-black/60">
                  By uploading my documents, I agree to{" "}
                  <a href="/terms" target="_blank" rel="noreferrer" className="text-black underline">
                    Sanative&apos;s Terms and Conditions
                  </a>
                  .
                </p>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function declaredType(file: File): "application/pdf" | "image/jpeg" | "image/png" | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "application/pdf";
  if (file.type === "image/png" || name.endsWith(".png")) return "image/png";
  if (file.type === "image/jpeg" || name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  return null;
}

async function magicMatches(file: File, type: "application/pdf" | "image/jpeg" | "image/png"): Promise<boolean> {
  const prefix = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (type === "application/pdf") return prefix[0] === 0x25 && prefix[1] === 0x50 && prefix[2] === 0x44 && prefix[3] === 0x46;
  if (type === "image/png") return prefix[0] === 0x89 && prefix[1] === 0x50 && prefix[2] === 0x4e && prefix[3] === 0x47;
  return prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
