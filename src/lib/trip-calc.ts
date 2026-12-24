import type { Trip } from '../types/trip';

export interface FuelEstimateInput {
  distanceKm: number;
  bufferPct: number;
  mileageKmPerL: number;
  fuelPriceInr: number;
  tollsInr: number;
  foodPerPersonDayInr: number;
  travelers: number;
  days: number;
}

export interface FuelEstimateResult {
  effectiveKm: number;
  litres: number;
  fuelCostInr: number;
  transportTotalInr: number;
  foodTotalInr: number;
}

/** Infer total driving distance from explicit trip metadata or `~NNN km` strings in transfers. */
export function defaultRoadDistanceKm(trip: Trip): number {
  if (trip.roadDistanceKm && trip.roadDistanceKm > 0) return trip.roadDistanceKm;
  let sum = 0;
  for (const t of trip.transfers) {
    const m = (t.vehicle ?? t.notes ?? '').match(/~?\s*(\d{2,4})\s*km/i);
    if (m) sum += Number(m[1]);
  }
  return sum || 400;
}

/** Deterministic integer-rounded road-trip fuel, toll & food estimator. */
export function estimateRoadTripCost(i: FuelEstimateInput): FuelEstimateResult {
  const dist = Math.max(0, i.distanceKm);
  const effectiveKm = Math.round(dist * (1 + Math.max(0, i.bufferPct) / 100));
  const mileage = Math.max(1, i.mileageKmPerL);
  const litres = Math.round((effectiveKm / mileage) * 10) / 10;
  const fuelCostInr = Math.round((effectiveKm / mileage) * Math.max(0, i.fuelPriceInr));
  const tolls = Math.max(0, Math.round(i.tollsInr));
  const transportTotalInr = fuelCostInr + tolls;
  const foodTotalInr = Math.max(0, Math.round(i.foodPerPersonDayInr * Math.max(1, i.travelers) * Math.max(1, i.days)));
  return { effectiveKm, litres, fuelCostInr, transportTotalInr, foodTotalInr };
}
