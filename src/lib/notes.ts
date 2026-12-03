import type { ChecklistMark } from '../types/ledger';
import type { ID, Trip } from '../types/trip';

export type NoteCategory = 'general' | 'shopping' | 'food' | 'transport' | 'docs';
export type NoteScope = 'family' | 'private';

export interface AccountNote {
  id: ID;
  markId: ID;
  title: string;
  text: string;
  url?: string;
  category: NoteCategory;
  dayIndex?: number;
  authorId: ID;
  scope: NoteScope;
  updatedAt: string;
}

export const NOTE_PREFIX = 'note:';
export const noteMarkId = (tripId: ID, noteId: ID) => `${tripId}:${NOTE_PREFIX}${noteId}:`;
export const newNoteId = () => `nt-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const VALID_CATEGORIES = new Set<NoteCategory>(['general', 'shopping', 'food', 'transport', 'docs']);

/**
 * Resolves personal and family-shared notes/research links stored in synced ledger rows.
 * Notes marked "private" are visible only when `viewerId` matches the note's author.
 */
export function resolveNotes(trip: Trip, marks: Record<ID, ChecklistMark>, viewerId?: ID): AccountNote[] {
  const out: AccountNote[] = [];
  for (const m of Object.values(marks)) {
    if (m.tripId !== trip.id || m.deleted || !m.itemId.startsWith(NOTE_PREFIX)) continue;
    const authorId = m.updatedBy || m.travelerId || trip.travelers[0]?.id || '';
    const scope: NoteScope = m.scope === 'private' ? 'private' : 'family';
    if (scope === 'private' && (!viewerId || viewerId !== authorId)) continue;

    const category = VALID_CATEGORIES.has(m.category as NoteCategory) ? (m.category as NoteCategory) : 'general';
    out.push({
      id: m.itemId.slice(NOTE_PREFIX.length),
      markId: m.id,
      title: m.title?.trim() || m.label?.trim() || 'Note',
      text: m.note?.trim() ?? '',
      url: m.url?.trim() || undefined,
      category,
      dayIndex: typeof m.dayIndex === 'number' ? m.dayIndex : undefined,
      authorId,
      scope,
      updatedAt: m.updatedAt,
    });
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
