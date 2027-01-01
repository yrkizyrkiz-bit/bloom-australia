"use client";

import { useState } from "react";
import type { ConsultResultsPayload } from "@/lib/doctor/consult-results-service";
import type { MemberStatus } from "@/lib/biomarkers/status/vocabulary";

const STATUS_STYLE: Record<MemberStatus, string> = {
  optimal: "bg-[#e6ebe3] text-[#3d4f38]",
  suboptimal: "bg-[#f0e8d8] text-[#8a5a32]",
  out_of_range: "bg-[#fde8e8] text-[#9b0c00]",
  unclassified: "bg-[#f4f7f2] text-[#5c6b57]",
};

export function ConsultResultsBoard({ initial }: { initial: ConsultResultsPayload }) {
  const [groupId, setGroupId] = useState<(typeof initial.groups)[number]["id"]>("cardiovascular");
  const [tab, setTab] = useState<"summary" | "markers">("summary");
  const [expanded, setExpanded] = useState(false);
  const [services, setServices] = useState(initial.services);
  const [published, setPublished] = useState(initial.published);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const group = initial.groups.find((item) => item.id === groupId) ?? initial.groups[0];
  const shown = tab === "summary" && !expanded ? group.markers.slice(0, 5) : group.markers;

  async function savePlan(next: typeof services, publish: boolean) {
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/doctor/results/${initial.userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceIds: next.filter((service) => service.selected).map((service) => service.id),
          publish,
        }),
      });
      const data = (await response.json()) as { error?: string; published?: boolean };
      if (!response.ok) {
        setServices(services);
        setNotice(data.error || "The action plan could not be updated");
        return;
      }
      setPublished(Boolean(data.published));
      setNotice(
        publish
          ? "Published to the member's action plan"
          : "Saved to the draft. Publish when the member should see it."
      );
    } catch {
      setServices(services);
      setNotice("The action plan could not be updated");
    } finally {
      setSaving(false);
    }
  }

  async function toggleService(id: string) {
    const next = services.map((service) => (service.id === id ? { ...service, selected: !service.selected } : service));
    setServices(next);
    setPublished(false);
    await savePlan(next, false);
  }

  return (
    <div className="min-h-screen bg-[#f7f6f3] text-[#1a1a1a]">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-6 py-8 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav className="space-y-1" aria-label="Result groups">
          {initial.groups.map((item) => {
            const selected = item.id === group.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setGroupId(item.id);
                  setExpanded(false);
                  setTab("summary");
                }}
                className={`flex w-full items-center justify-between rounded-full px-4 py-2 text-left text-sm ${
                  selected ? "bg-[#1a1a1a] text-white" : "text-[#5c6b57] hover:bg-white"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div>
          <p className="text-xs text-[#5c6b57]">Share this window in the consultation · {initial.displayName}</p>
          {initial.healthCheck ? (
            <p className="mt-2 text-xs text-[#5c6b57]">
              Linked to {initial.healthCheck.packageName}
              {initial.healthCheck.resultDateKey ? ` · test ${initial.healthCheck.resultDateKey}` : ""}
              {initial.healthCheck.reportDateKey && initial.healthCheck.reportDateKey !== initial.healthCheck.resultDateKey
                ? ` · report ${initial.healthCheck.reportDateKey}`
                : ""}
              {initial.reportStatus === "draft" ? " · draft for this consult" : ""}
              {" · "}
              <a href={initial.healthCheck.journeyHref} className="font-medium underline underline-offset-2">
                Health journey
              </a>
            </p>
          ) : (
            <p className="mt-2 text-xs text-[#5c6b57]">No Health Check record is linked to this member yet.</p>
          )}
          <div className="mt-4 grid gap-6 border-b border-[#e6ebe3] pb-6 md:grid-cols-[16rem_minmax(0,1fr)]">
            <div className="flex h-40 items-end rounded-sm bg-[#e6ebe3] p-4">
              <p className="font-serif text-lg text-[#34412f]">{group.label}</p>
            </div>
            <div>
              <p className="text-xs text-[#5c6b57]">Results</p>
              <h1 className="mt-2 font-serif text-4xl text-[#1a1a1a]">{group.label}</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[#5c6b57]">{group.summary}</p>
            </div>
          </div>

          <div className="mt-4 flex gap-6 border-b border-[#e6ebe3] text-sm">
            <button
              type="button"
              className={`pb-2 ${tab === "summary" ? "border-b-2 border-[#1a1a1a]" : "text-[#5c6b57]"}`}
              onClick={() => setTab("summary")}
            >
              Summary
            </button>
            <button
              type="button"
              className={`pb-2 ${tab === "markers" ? "border-b-2 border-[#1a1a1a]" : "text-[#5c6b57]"}`}
              onClick={() => setTab("markers")}
            >
              Results
            </button>
          </div>

          <div className="mt-6 grid gap-8 lg:grid-cols-2">
            <section>
              <h2 className="text-sm font-semibold">Priority markers</h2>
              <p className="mt-1 text-xs text-[#5c6b57]">Results from George&apos;s report for this health test.</p>
              <div className="mt-4 space-y-3">
                {shown.length === 0 ? (
                  <p className="rounded-lg border border-[#e6ebe3] bg-white px-4 py-6 text-sm text-[#5c6b57]">No result on file</p>
                ) : (
                  shown.map((marker) => (
                    <article key={marker.id} className="rounded-lg border border-[#e6ebe3] bg-white px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">{marker.name}</p>
                          {marker.status ? (
                            <span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[marker.status]}`}>
                              {marker.statusLabel}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-right">
                          <p className="text-sm">{marker.valueLabel}</p>
                          {marker.testedAt ? <p className="text-xs text-[#5c6b57]">{marker.testedAt}</p> : null}
                        </div>
                      </div>
                      {marker.position != null ? (
                        <div className="relative mt-3 h-2 rounded-full bg-[#f4f7f2]">
                          <span
                            className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-[#1a1a1a]"
                            style={{ left: `${marker.position}%` }}
                          />
                        </div>
                      ) : null}
                    </article>
                  ))
                )}
              </div>
              {tab === "summary" && group.markers.length > 5 ? (
                <button type="button" className="mt-4 text-sm text-[#3d4f38] underline" onClick={() => setExpanded((open) => !open)}>
                  {expanded ? "Show less" : "View more"}
                </button>
              ) : null}
            </section>

            <section>
              <h2 className="text-sm font-semibold">Recommended services</h2>
              <p className="mt-1 text-xs text-[#5c6b57]">
                Ticks stay on the draft until you publish. The member sees the plan after Publish.
              </p>
              <div className="mt-4 space-y-3">
                {services.map((service) => (
                  <label key={service.id} className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-[#e6ebe3] bg-white px-4 py-3">
                    <span>
                      <span className="block text-sm font-medium">{service.name}</span>
                      <span className="mt-1 block text-xs text-[#5c6b57]">{service.priceLabel}</span>
                      <span className="mt-1 block text-xs text-[#3d4f38]">
                        {service.purchaseStatus === "purchased" ? "Purchased by member" : "Member pending purchase"}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4"
                      checked={service.selected}
                      disabled={saving}
                      onChange={() => void toggleService(service.id)}
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                className="mt-4 rounded-full bg-[#1a1a1a] px-4 py-2 text-sm text-white disabled:opacity-50"
                disabled={saving || published}
                onClick={() => void savePlan(services, true)}
              >
                {published ? "Published" : "Publish"}
              </button>
              {notice ? <p className="mt-3 text-xs text-[#3d4f38]">{notice}</p> : null}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
