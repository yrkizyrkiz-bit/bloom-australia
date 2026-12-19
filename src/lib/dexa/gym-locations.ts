import { prisma } from "@/lib/prisma";
import {
  DEXA_CLINIC_LOCATIONS,
  DEXA_DEFAULT_CLINIC_LOCATION,
  type DexaClinicLocationId,
} from "@/lib/dexa/roster";

export type GymLocationOption = { id: string; label: string };

const FALLBACK_LOCATIONS: GymLocationOption[] = DEXA_CLINIC_LOCATIONS.map((location) => ({
  id: location.id,
  label: location.label,
}));

/** Active gym / clinic sites. Falls back to the seeded list if the table is empty. */
export async function listGymLocations(): Promise<GymLocationOption[]> {
  if (!prisma.gymLocation?.findMany) return FALLBACK_LOCATIONS;
  try {
    const rows = await prisma.gymLocation.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
      select: { id: true, label: true },
    });
    return rows.length > 0 ? rows : FALLBACK_LOCATIONS;
  } catch (error) {
    console.error("[gym-locations] falling back to the seeded list", error);
    return FALLBACK_LOCATIONS;
  }
}

export async function isActiveGymLocationId(value: string | null | undefined): Promise<boolean> {
  if (!value?.trim()) return false;
  const locations = await listGymLocations();
  return locations.some((location) => location.id === value);
}

export function gymLocationLabel(
  id: string | null | undefined,
  locations: readonly GymLocationOption[]
): string | null {
  if (!id) return null;
  return locations.find((location) => location.id === id)?.label ?? null;
}

export function resolveGymLocationId(
  value: string | null | undefined,
  locations: readonly GymLocationOption[]
): string {
  if (value && locations.some((location) => location.id === value)) return value;
  return locations[0]?.id ?? DEXA_DEFAULT_CLINIC_LOCATION;
}

export type { DexaClinicLocationId };
