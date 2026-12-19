export type DexaSlot = {
  slotId: string;
  startTime: string;
  endTime: string;
  timezone: string;
  durationMinutes: number;
  availableClinicians: number;
  doctorIds: string[];
};

export type DexaAvailabilityResult = {
  slots: DexaSlot[];
  timezone: string;
  generatedAt: string;
  hasRoster: boolean;
  daysAhead: number;
  location?: string;
  defaultLocation?: string;
  locations?: Array<{ id: string; label: string }>;
  warning?: string;
};
