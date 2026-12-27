"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { programTileCta } from "@/components/dashboard/ProgramGridDashboard";
import { CatalogueIcon, CatalogueRow } from "@/components/portal/services/CatalogueRow";
import { ProgramPanel } from "@/components/portal/services/ProgramPanel";
import { usePortalContext } from "@/hooks/usePortalContext";
import type { ProgramKey } from "@/lib/membership/keys";
import { hasProgramMembership } from "@/lib/membership/program-access";
import {
  LIVER_BIOMARKER_INSIGHTS_CARD,
  SUPPLEMENTS_CARD,
  getProgramCardsForGender,
  type DashboardProgramCard,
} from "@/lib/programs/catalog";
import { prefetchWmHome } from "@/lib/weight-management/wm-client-cache";

type RowModel = {
  id: string;
  href: string;
  title: string;
  description: string;
  tag: string;
  price: string | null;
  action: string;
  media: React.ReactNode;
  onActivate?: () => void;
};

function priceLabel(value: string | null | undefined): string | null {
  if (!value || !/\$|every/i.test(value)) return null;
  return value;
}

function matches(query: string, row: RowModel): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [row.title, row.description, row.tag, row.price ?? "", row.action].join(" ").toLowerCase().includes(needle);
}

export function MembershipRows({
  query,
  servicesEmpty,
}: {
  query: string;
  servicesEmpty: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const { data: portal } = usePortalContext();
  const membership = portal?.membership;

  useEffect(() => {
    if (!hasProgramMembership(membership, "WEIGHT_MANAGEMENT")) return;
    void router.prefetch("/dashboard/weight-management");
    void prefetchWmHome();
  }, [membership, router]);

  const entitledProgramKeys = (Object.keys(membership?.programs ?? {}) as ProgramKey[]).filter(
    (key) => membership?.programs?.[key]?.hasEntitlement
  );
  const [openProgram, setOpenProgram] = useState<DashboardProgramCard | null>(null);
  const cards = getProgramCardsForGender(user?.gender, { entitledProgramKeys });
  const rows = [
    ...cards.map((card) => programRow(card, membership, () => setOpenProgram(card))),
    ...(portal?.hasLiverBiomarkerInsights ? [liverRow()] : []),
    supplementsRow(),
  ].filter((row) => matches(query, row));

  if (rows.length === 0) {
    if (!servicesEmpty) return null;
    return <p className="mt-8 text-sm text-muted-foreground">No services match that search.</p>;
  }

  return (
    <>
      <ul className={servicesEmpty ? "mt-6 space-y-4" : "mt-4 space-y-4"}>
        {rows.map((row) => (
          <CatalogueRow
            key={row.id}
            href={row.href}
            onActivate={row.onActivate}
            media={row.media}
            title={row.title}
            description={row.description}
            tag={row.tag}
            price={row.price}
            action={row.action}
          />
        ))}
      </ul>
      {openProgram ? <ProgramPanel card={openProgram} onClose={() => setOpenProgram(null)} /> : null}
    </>
  );
}

function programMedia(card: DashboardProgramCard) {
  if (!card.image) return <CatalogueIcon icon={card.icon} />;
  return (
    <img
      src={card.image.src}
      alt=""
      style={{ objectPosition: card.image.objectPosition ?? "center" }}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

function programRow(
  card: DashboardProgramCard,
  membership: Parameters<typeof programTileCta>[1],
  onPurchase: () => void
): RowModel {
  const cta = programTileCta(card, membership);
  const purchasable = cta.state === "locked_upgrade";
  const tag = cta.badgeLabel ? `Program · ${cta.badgeLabel}` : "Program";
  return {
    id: card.key,
    href: cta.href,
    title: card.label,
    description: card.tagline,
    tag,
    price: priceLabel(card.priceHint),
    action: purchasable ? "Purchase" : cta.ctaLabel,
    media: programMedia(card),
    onActivate: purchasable ? onPurchase : undefined,
  };
}

function liverRow(): RowModel {
  return {
    id: "liver",
    href: LIVER_BIOMARKER_INSIGHTS_CARD.route,
    title: "Liver Care",
    description: LIVER_BIOMARKER_INSIGHTS_CARD.tagline,
    tag: "Program",
    price: null,
    action: "Open",
    media: <CatalogueIcon icon={LIVER_BIOMARKER_INSIGHTS_CARD.icon} />,
  };
}

function supplementsRow(): RowModel {
  return {
    id: "supplements",
    href: SUPPLEMENTS_CARD.route,
    title: SUPPLEMENTS_CARD.label,
    description: SUPPLEMENTS_CARD.tagline,
    tag: "Shop",
    price: null,
    action: "Shop now",
    media: <CatalogueIcon icon={SUPPLEMENTS_CARD.icon} />,
  };
}
