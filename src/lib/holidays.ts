import type { DestinationOption, HolidayWindow, PaceLevel } from '../data/holidays-2027';
import type { Trip } from '../types/trip';

/** Pure holiday filtering & postponed-trip matching helpers (unit-tested in tests/). */

export interface HolidayFilter {
  today: string;
  includeKarnataka?: boolean;
  includeOptional?: boolean;
  maxLeaves?: number | null;
  pace?: PaceLevel | 'any';
  includePast?: boolean;
}

export function filterHolidayWindows(windows: HolidayWindow[], f: HolidayFilter): HolidayWindow[] {
  return windows
    .filter((w) => {
      if (!f.includePast && w.endDate < f.today) return false;
      if (w.source === 'karnataka' && f.includeKarnataka === false) return false;
      if (w.source === 'optional' && f.includeOptional === false) return false;
      if (f.maxLeaves != null && w.leaveNeeded > f.maxLeaves) return false;
      return true;
    })
    .map((w) => {
      if (!f.pace || f.pace === 'any') return w;
      return { ...w, options: w.options.filter((o) => o.pace === f.pace) };
    })
    .filter((w) => w.options.length > 0 || !f.pace || f.pace === 'any');
}

export function nextHolidayWindow(windows: HolidayWindow[], today: string, includeKarnataka = true): HolidayWindow | undefined {
  const list = filterHolidayWindows(windows, { today, includeKarnataka, includeOptional: true });
  return list[0];
}

export function leaveRoiLabel(w: HolidayWindow): string {
  if (w.leaveNeeded === 0) return `${w.daysOff}d · 0 leave`;
  const ratio = Math.round((w.daysOff / w.leaveNeeded) * 10) / 10;
  return `${w.daysOff}d for ${w.leaveNeeded}L (${ratio}×)`;
}

/** Matches postponed trips directly to options (via matchTripId) or by duration (±1 day). */
export function matchPostponedTrips(window: HolidayWindow, trips: Trip[]): { trip: Trip; option?: DestinationOption; exact: boolean }[] {
  const postponed = trips.filter((t) => t.tripStatus === 'postponed');
  const results: { trip: Trip; option?: DestinationOption; exact: boolean }[] = [];
  for (const trip of postponed) {
    const exactOpt = window.options.find((o) => o.matchTripId && trip.id.startsWith(o.matchTripId));
    if (exactOpt) {
      results.push({ trip, option: exactOpt, exact: true });
      continue;
    }
    const tripDays = trip.days.length;
    const isPeakMonsoon = window.startDate.slice(5, 7) >= '06' && window.startDate.slice(5, 7) <= '09';
    if (Math.abs(tripDays - window.daysOff) <= 1 && !isPeakMonsoon) {
      results.push({ trip, exact: false });
    }
  }
  return results;
}

export function formatBudgetRange(opt: DestinationOption): string {
  const k = (n: number) => `₹${Math.round(n / 1000)}k`;
  return `${k(opt.budgetMinInr)}–${k(opt.budgetMaxInr)} / couple`;
}
