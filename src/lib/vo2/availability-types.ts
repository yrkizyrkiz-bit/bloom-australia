export type Vo2Slot = {
  slotId: string;
  startTime: string;
  endTime: string;
  timezone: string;
  durationMinutes: number;
  availableClinicians: number;
  doctorIds: string[];
};

export type Vo2AvailabilityResult = {
  slots: Vo2Slot[];
  timezone: string;
  generatedAt: string;
  hasRoster: boolean;
  daysAhead: number;
  location?: string;
  defaultLocation?: string;
  locations?: Array<{ id: string; label: string }>;
  warning?: string;
};
