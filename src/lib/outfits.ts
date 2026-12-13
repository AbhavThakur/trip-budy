import type { ChecklistMark } from '../types/ledger';
import type { Day, ID, Traveler, Trip } from '../types/trip';

export interface ResolvedOutfit {
  traveler: Traveler;
  outfit: string;
  note?: string;
  done: boolean;
  fileId?: ID;
  receiptPath?: string;
  markId: ID;
  isDefault: boolean;
}

export const OUTFIT_PREFIX = 'outfit:';
export const outfitMarkId = (tripId: ID, dayIndex: number, travelerId: ID) => `${tripId}:${OUTFIT_PREFIX}${dayIndex}:${travelerId}`;
export const outfitFileId = (tripId: ID, dayIndex: number, travelerId: ID) => `outfit-${tripId}-d${dayIndex}-${travelerId}`;

/**
 * Merges pre-loaded per-day capsule outfits (`day.defaultOutfits`) with each traveler's
 * synced edits, notes, packed status, and outfit reference photo from `ledger.checklist`.
 */
export function resolveDayOutfits(trip: Trip, day: Day, marks: Record<ID, ChecklistMark>): ResolvedOutfit[] {
  return trip.travelers.map((traveler) => {
    const markId = outfitMarkId(trip.id, day.index, traveler.id);
    const m = marks[markId];
    const active = m && !m.deleted ? m : undefined;
    const shipped = day.defaultOutfits?.[traveler.id] ?? '';
    const outfit = active?.title !== undefined ? active.title : shipped;
    return {
      traveler,
      outfit,
      note: active?.note?.trim() || undefined,
      done: Boolean(active?.done),
      fileId: active?.fileId,
      receiptPath: active?.receiptPath,
      markId,
      isDefault: active?.title === undefined && Boolean(shipped),
    };
  });
}
