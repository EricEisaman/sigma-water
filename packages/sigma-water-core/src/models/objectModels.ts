export type BoatModelId = 'lakeLaunch' | 'lakeKayak';
export type IslandModelId = 'boathouseIsland' | 'lighthouseIsland';
export type LegacyBoatModelId = 'divingBoat' | 'zodiacBoat' | 'fishingBoat';

export function getDefaultBoatYOffset(model: BoatModelId): number {
  return model === 'lakeKayak' ? 0.28 : 0.05;
}

export interface ObjectModelOption<T extends string> {
  id: T;
  label: string;
}

export const BOAT_MODEL_OPTIONS: readonly ObjectModelOption<BoatModelId>[] = [
  { id: 'lakeLaunch', label: 'Cedar Runabout' },
  { id: 'lakeKayak', label: 'Kayak and Paddler' },
] as const;

export const ISLAND_MODEL_OPTIONS: readonly ObjectModelOption<IslandModelId>[] = [
  { id: 'boathouseIsland', label: 'Boathouse Island' },
  { id: 'lighthouseIsland', label: 'Lighthouse Island' },
] as const;

export function isBoatModelId(value: string): value is BoatModelId {
  return value === 'lakeLaunch' || value === 'lakeKayak';
}

export function normalizeBoatModelId(value: string): BoatModelId | null {
  if (isBoatModelId(value)) {
    return value;
  }

  if (value === 'divingBoat' || value === 'zodiacBoat' || value === 'fishingBoat') {
    return 'lakeLaunch';
  }

  return null;
}

export function isIslandModelId(value: string): value is IslandModelId {
  return value === 'boathouseIsland' || value === 'lighthouseIsland';
}