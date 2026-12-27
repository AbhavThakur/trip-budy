import type { ChecklistMark } from '../types/ledger';
import type { ID, Trip, TripStatus } from '../types/trip';

/**
 * Pure postpone / reschedule / clone helpers (no React Native imports, unit-tested in tests/).
 * Schedule overrides are stored as synced ledger rows (kind "checklist", itemId "trip-schedule")
 * so both phones stay in sync and app updates never wipe a rescheduled or postponed trip.
 */

export const SCHEDULE_ITEM_ID = 'trip-schedule';
/** Matches checklistKey() in store/ledger without pulling RN deps into pure tests. */
export const scheduleKey = (tripId: ID) => `${tripId}:${SCHEDULE_ITEM_ID}:`;

const DAY_MS = 864e5;

export function dayDiff(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T12:00:00Z`);
  const b = Date.parse(`${toYmd}T12:00:00Z`);
  return Math.round((b - a) / DAY_MS);
}

export function shiftYmd(ymd: string, deltaDays: number): string {
  if (!deltaDays) return ymd;
  return new Date(Date.parse(`${ymd}T12:00:00Z`) + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

/** Shifts an ISO-8601 timestamp with offset by whole calendar days, keeping wall-clock time & offset intact. */
export function shiftIso(iso: string | undefined, deltaDays: number): string | undefined {
  if (!iso || !deltaDays) return iso;
  const datePart = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return iso;
  return shiftYmd(datePart, deltaDays) + iso.slice(10);
}

function shiftTripContent(trip: Trip, newStartDate: string, markNote?: string): Trip {
  const delta = dayDiff(trip.startDate, newStartDate);
  const origDates = trip.originalDates ?? { startDate: trip.startDate, endDate: trip.endDate };
  if (delta === 0) return trip;

  const downgraded = new Set<string>();
  const downgrade = <T extends { status: 'confirmed' | 'placeholder' | 'verify'; notes?: string; note?: string; title?: string; name?: string }>(
    item: T,
    kind: 'stay' | 'flight' | 'transfer' | 'pass',
  ): T => {
    if (item.status !== 'confirmed') return item;
    downgraded.add(item.name ?? item.title ?? kind);
    const prefix = `Rescheduled from ${origDates.startDate} to ${newStartDate} — re-confirm booking/pass.`;
    if (kind === 'pass') return { ...item, status: 'verify', note: item.note ? `${prefix} ${item.note}` : prefix };
    return { ...item, status: 'verify', notes: item.notes ? `${prefix} ${item.notes}` : prefix };
  };

  const shifted: Trip = {
    ...trip,
    startDate: shiftYmd(trip.startDate, delta),
    endDate: shiftYmd(trip.endDate, delta),
    tripStatus: 'planned',
    postponedNote: markNote || `Rescheduled from ${origDates.startDate} – ${origDates.endDate}`,
    originalDates: origDates,
    flights: trip.flights.map((f) =>
      downgrade(
        {
          ...f,
          depart: shiftIso(f.depart, delta)!,
          arrive: shiftIso(f.arrive, delta)!,
        },
        'flight',
      ),
    ),
    stays: trip.stays.map((s) =>
      downgrade(
        {
          ...s,
          checkIn: shiftIso(s.checkIn, delta)!,
          checkOut: shiftIso(s.checkOut, delta)!,
        },
        'stay',
      ),
    ),
    transfers: trip.transfers.map((tr) =>
      downgrade(
        {
          ...tr,
          when: shiftIso(tr.when, delta),
        },
        'transfer',
      ),
    ),
    days: trip.days.map((d) => ({
      ...d,
      date: shiftYmd(d.date, delta),
      stops: d.stops.map((st) => ({
        ...st,
        start: shiftIso(st.start, delta),
        end: shiftIso(st.end, delta),
      })),
    })),
    passes: trip.passes?.map((p) => downgrade(p, 'pass')),
  };

  const alert = `Rescheduled from ${origDates.startDate} – ${origDates.endDate} → ${shifted.startDate} – ${shifted.endDate}. Re-verify ${
    downgraded.size ? [...downgraded].slice(0, 4).join(', ') : 'stays, permits & seasonal weather'
  }.`;
  const existing = trip.openQuestions ?? [];
  shifted.openQuestions = existing.includes(alert) ? existing : [alert, ...existing];
  return shifted;
}

/**
 * Applies a synced `trip-schedule` checklist row on top of a Trip document.
 * Works for both bundled trips (Valparai, Hampi, etc.) and custom trips created on-device.
 */
export function applyScheduleOverride(trip: Trip, override?: ChecklistMark): Trip {
  if (!override || override.deleted) return trip;
  const status = (override.tripStatus ?? trip.tripStatus ?? 'planned') as TripStatus;
  if (override.newStartDate && override.newStartDate !== trip.startDate) {
    const shifted = shiftTripContent(trip, override.newStartDate, override.note);
    return {
      ...shifted,
      tripStatus: status,
      postponedNote: override.note ?? shifted.postponedNote,
      originalDates:
        override.origStartDate && override.origEndDate
          ? { startDate: override.origStartDate, endDate: override.origEndDate }
          : shifted.originalDates,
    };
  }
  return {
    ...trip,
    tripStatus: status,
    postponedNote: override.note ?? trip.postponedNote,
    originalDates:
      override.origStartDate && override.origEndDate
        ? { startDate: override.origStartDate, endDate: override.origEndDate }
        : trip.originalDates ?? (status === 'postponed' ? { startDate: trip.startDate, endDate: trip.endDate } : undefined),
  };
}

export interface CancellationAlert {
  id: ID;
  kind: 'stay' | 'pass' | 'flight';
  title: string;
  detail: string;
  urgent: boolean;
}

/** Lists confirmed stays, passes, and flights that need cancelling, shifting, or refund tracking. */
export function cancellationAlerts(trip: Trip): CancellationAlert[] {
  const out: CancellationAlert[] = [];
  for (const s of trip.stays) {
    if (s.status !== 'confirmed') continue;
    const detail = [s.payment, s.cancellation].filter(Boolean).join(' · ') || 'Confirm cancellation or date change with property.';
    const urgent = /free cancel|before |paid /i.test(detail) && !/no advance/i.test(detail);
    out.push({ id: `stay-${s.id}`, kind: 'stay', title: s.name, detail, urgent });
  }
  for (const p of trip.passes ?? []) {
    if (p.status !== 'confirmed') continue;
    out.push({
      id: `pass-${p.id}`,
      kind: 'pass',
      title: p.title,
      detail: p.note || 'Date-bound permit/ticket — re-apply or verify validity for new dates.',
      urgent: false,
    });
  }
  for (const f of trip.flights) {
    if (f.status !== 'confirmed') continue;
    out.push({
      id: `flight-${f.id}`,
      kind: 'flight',
      title: `${f.airline} ${f.flightNo} (${f.from.code}→${f.to.code})`,
      detail: 'Check airline reschedule / refund policy.',
      urgent: true,
    });
  }
  return out;
}

/** Duplicates any trip (including bundled seeds) into a fully editable local trip at new dates. */
export function cloneTripForDates(trip: Trip, newStartDate: string, newId: ID, newTitle?: string): Trip {
  const copy = structuredClone(trip);
  const shifted = newStartDate !== copy.startDate ? shiftTripContent(copy, newStartDate) : copy;
  return {
    ...shifted,
    id: newId,
    title: newTitle?.trim() || `${trip.title} (Copy)`,
    tripStatus: 'planned',
    postponedNote: `Cloned from ${trip.title} — edit freely on this phone.`,
    originalDates: undefined,
  };
}
