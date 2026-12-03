import type { ChecklistMark } from '../types/ledger';
import type { ID, ShopCategory, ShopItem, Trip } from '../types/trip';

export interface ShopTravelerNote {
  markId: ID;
  travelerId: ID;
  note: string;
  url?: string;
  updatedAt: string;
}

export interface ResolvedShopItem extends ShopItem {
  custom?: boolean;
  createdBy?: ID;
  picked: boolean;
  /** travelers who want this item (via wishlist toggle or custom item assignment) */
  wantedBy: ID[];
  /** per-traveler personal notes and links attached to this item */
  travelerNotes: ShopTravelerNote[];
  markId?: ID;
}

export const SHOP_CUSTOM_PREFIX = 'shopcustom:';
export const SHOP_NOTE_PREFIX = 'shopnote:';
export const SHOP_WANT_PREFIX = 'shopwant:';

export const shopCustomMarkId = (tripId: ID, customId: ID) => `${tripId}:${SHOP_CUSTOM_PREFIX}${customId}:`;
export const shopNoteMarkId = (tripId: ID, itemId: ID, travelerId: ID) => `${tripId}:${SHOP_NOTE_PREFIX}${itemId}:${travelerId}`;
export const shopWantMarkId = (tripId: ID, itemId: ID, travelerId: ID) => `${tripId}:${SHOP_WANT_PREFIX}${itemId}:${travelerId}`;
export const newCustomShopId = () => `sc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function normalizeUrl(raw?: string): string | undefined {
  const s = raw?.trim();
  if (!s) return undefined;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return `https://${s}`;
  return s;
}

/**
 * Merges shipped shopping items with user-created custom items, per-traveler wishlists,
 * per-traveler research notes/links, and "picked up" marks from the synced ledger.
 */
export function resolveShopping(trip: Trip, marks: Record<ID, ChecklistMark>): ResolvedShopItem[] {
  const validTravelers = new Set(trip.travelers.map((t) => t.id));
  const pickedSet = new Set<ID>();
  const wantsByItem = new Map<ID, Set<ID>>();
  const notesByItem = new Map<ID, ShopTravelerNote[]>();
  const customItems: ResolvedShopItem[] = [];

  for (const m of Object.values(marks)) {
    if (m.tripId !== trip.id || m.deleted) continue;

    if (m.itemId.startsWith('shop:')) {
      if (m.done) pickedSet.add(m.itemId.slice('shop:'.length));
      continue;
    }

    if (m.itemId.startsWith(SHOP_WANT_PREFIX)) {
      if (!m.done || !m.travelerId) continue;
      const itemId = m.itemId.slice(SHOP_WANT_PREFIX.length);
      const set = wantsByItem.get(itemId) ?? new Set<ID>();
      set.add(m.travelerId);
      wantsByItem.set(itemId, set);
      continue;
    }

    if (m.itemId.startsWith(SHOP_NOTE_PREFIX)) {
      const tid = m.travelerId || m.updatedBy;
      const note = m.note?.trim() ?? '';
      const url = normalizeUrl(m.url);
      if (!tid || (!note && !url)) continue;
      const itemId = m.itemId.slice(SHOP_NOTE_PREFIX.length);
      const list = notesByItem.get(itemId) ?? [];
      list.push({ markId: m.id, travelerId: tid, note, url, updatedAt: m.updatedAt });
      notesByItem.set(itemId, list);
      continue;
    }

    if (m.itemId.startsWith(SHOP_CUSTOM_PREFIX)) {
      const id = m.itemId.slice(SHOP_CUSTOM_PREFIX.length);
      const place = m.place?.trim() || 'Custom spot';
      const city = m.city?.trim() || 'Any';
      customItems.push({
        id,
        category: (m.category as ShopCategory) || 'gifts',
        title: m.title?.trim() || m.label?.trim() || 'Custom item',
        titleLocal: m.titleLocal?.trim() || undefined,
        why: m.why?.trim() || m.note?.trim() || 'Added by family member',
        price: m.price?.trim() || undefined,
        verdict: m.verdict ?? 'must',
        url: normalizeUrl(m.url),
        veg: m.veg,
        fragile: m.fragile,
        tip: m.note?.trim() && m.why?.trim() ? m.note.trim() : undefined,
        spots: [{ city, place, ...(m.dayIndex != null ? { dayIndex: m.dayIndex } : {}) }],
        status: 'confirmed',
        custom: true,
        createdBy: m.updatedBy,
        picked: false,
        wantedBy: (m.forTravelerIds ?? []).filter((x) => validTravelers.has(x)),
        travelerNotes: [],
        markId: m.id,
      });
    }
  }

  const base = (trip.shopping?.items ?? []).map<ResolvedShopItem>((item) => ({ ...item, picked: false, wantedBy: [], travelerNotes: [] }));
  const all = [...customItems.sort((a, b) => a.title.localeCompare(b.title)), ...base];

  return all.map((item) => {
    const wantSet = new Set(item.wantedBy);
    for (const tid of wantsByItem.get(item.id) ?? []) {
      if (validTravelers.has(tid)) wantSet.add(tid);
    }
    const notes = (notesByItem.get(item.id) ?? []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return {
      ...item,
      picked: pickedSet.has(item.id),
      wantedBy: [...wantSet],
      travelerNotes: notes,
    };
  });
}
