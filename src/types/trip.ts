/**
 * Static trip content: authored data that ships with the app (src/data/trips/*.json)
 * and is synced as one versioned document (tb_trips.data). Shared, frequently-edited
 * state (expenses, checklist ticks, documents) lives in separate synced rows — see ledger.ts.
 *
 * All timestamps are ISO-8601 strings WITH the local UTC offset of where the event happens,
 * e.g. "2026-12-04T09:45:00+07:00". The local calendar date is therefore iso.slice(0, 10).
 */

export type ID = string;

/** Any field that still holds dummy/unconfirmed data must be flagged so the UI can warn. */
export type DataStatus = 'confirmed' | 'placeholder' | 'verify';

export interface Traveler {
  id: ID;
  name: string;
  shortName: string;
  color: string;
  role?: string;
  phone?: string;
  homeCity?: string;
  tags?: ('senior' | 'veg' | 'jain' | 'lead')[];
  /** private — only present when scripts/seed/private.local.mjs exists */
  passportNo?: string;
  passportExpiry?: string;
  dob?: string;
}

export interface Currency {
  code: string;
  symbol: string;
  /** digits after the decimal point that the currency actually uses (VND = 0, INR = 2) */
  decimals: number;
  /** fallback/offline conversion rate: how many INR one unit is worth */
  inrPerUnit: number;
}

export interface Airport {
  code: string;
  city: string;
  name?: string;
  terminal?: string;
}

export interface Booking {
  pnr: string;
  travelerIds: ID[];
  bookedVia?: string;
  bookingId?: string;
  eTickets?: Record<ID, string>;
}

export interface Flight {
  id: ID;
  airline: string;
  flightNo: string;
  from: Airport;
  to: Airport;
  depart: string;
  arrive: string;
  bookings: Booking[];
  cabinKg: number;
  checkinKg: number;
  status: DataStatus;
  /** groups legs of one connecting journey (e.g. BLR→CCU→HAN) */
  journey?: string;
  checkinUrl?: string;
  notes?: string;
}

export interface Room {
  type: string;
  guests: number;
  travelerIds?: ID[];
  confirmation?: string;
  priceLocal?: number;
}

export interface StayOption {
  name: string;
  tier: string;
  priceRange: string;
  note?: string;
  warning?: string;
  links: { label: string; url: string }[];
  lat?: number;
  lng?: number;
}

export interface Stay {
  id: ID;
  kind: 'hotel' | 'cruise' | 'homestay';
  name: string;
  city: string;
  address: string;
  addressLocal?: string;
  phone?: string;
  lat: number;
  lng: number;
  checkIn: string;
  checkOut: string;
  rooms: Room[];
  bookedVia?: string;
  payment?: string;
  cancellation?: string;
  notes?: string;
  options?: StayOption[];
  status: DataStatus;
}

export interface Transfer {
  id: ID;
  when?: string;
  label: string;
  route: string;
  vehicle?: string;
  costLocal?: number;
  notes?: string;
  status: DataStatus;
}

export type StopCategory = 'sight' | 'food' | 'shopping' | 'transit' | 'stay' | 'flight' | 'activity';

export interface Tip {
  kind: 'senior' | 'insider' | 'photo' | 'shopping';
  text: string;
}

export interface Stop {
  id: ID;
  start?: string;
  end?: string;
  title: string;
  titleLocal?: string;
  category: StopCategory;
  lat?: number;
  lng?: number;
  address?: string;
  notes?: string;
  tips?: Tip[];
  transitToNext?: string;
  /** set for timeline entries generated from flights / stays */
  ref?: { type: 'flight' | 'stay-in' | 'stay-out'; id: ID };
}

export interface WeatherInfo {
  place: string;
  tempMinC: number;
  tempMaxC: number;
  condition: string;
  rainNote?: string;
  icon: 'sunny' | 'partly-sunny' | 'cloudy' | 'rainy' | 'moon';
  packTip: string;
}

export interface DayVideo {
  title: string;
  channel: string;
  duration?: string;
  note?: string;
  url: string;
}

export interface Day {
  index: number;
  date: string;
  title: string;
  subtitle?: string;
  weather?: string;
  weatherInfo?: WeatherInfo;
  videos?: DayVideo[];
  stayId?: ID;
  highlights?: string[];
  /** optional pre-loaded outfit ideas keyed by traveler id */
  defaultOutfits?: Record<ID, string>;
  stops: Stop[];
}

export type PhraseGroup = 'diet' | 'taxi' | 'market' | 'help' | 'courtesy';

export interface Phrase {
  id: ID;
  group: PhraseGroup;
  local: string;
  phonetic?: string;
  english: string;
  /** optional bundled recording — preferred over TTS when present */
  audio?: string;
}

export interface EmergencyContact {
  id: ID;
  kind: 'police' | 'ambulance' | 'fire' | 'embassy' | 'hospital' | 'operator' | 'insurance' | 'other';
  label: string;
  phone: string;
  note?: string;
  status: DataStatus;
}

export interface ChecklistItem {
  id: ID;
  text: string;
  detail?: string;
  /** tick per traveler instead of once for the whole group */
  perTraveler?: boolean;
}

export interface ChecklistSection {
  id: ID;
  title: string;
  items: ChecklistItem[];
}

export type DocKind = 'passport' | 'visa' | 'flight' | 'hotel' | 'activity' | 'insurance' | 'other';

/** A document the trip expects. Files get attached to a slot at runtime (ledger DocFile). */
export interface DocSlot {
  id: ID;
  kind: DocKind;
  title: string;
  travelerIds: ID[];
  ref?: string;
  required: boolean;
  linkedId?: ID;
  note?: string;
}

export type PoiCategory = 'food' | 'shopping' | 'sight' | 'hospital' | 'stay';

export interface Poi {
  id: ID;
  name: string;
  category: PoiCategory;
  lat?: number;
  lng?: number;
  city?: string;
  address?: string;
  note?: string;
}

export interface BudgetLine {
  id: ID;
  category: ExpenseCategory;
  label: string;
  amountInr: number;
  status: 'paid' | 'due' | 'estimate' | 'placeholder';
  note?: string;
}

export type ExpenseCategory =
  | 'flights'
  | 'stays'
  | 'tours'
  | 'transport'
  | 'food'
  | 'shopping'
  | 'visa'
  | 'other';

/** An entry ticket / pass needed on a given day (e.g. Ba Na Hills cable car for the Golden Bridge). */
export interface Pass {
  id: ID;
  dayIndex: number;
  title: string;
  place: string;
  /** price per person in the trip currency (0 = free) */
  pricePerPerson?: number;
  priceNote?: string;
  buy: 'online' | 'gate' | 'included' | 'free';
  /** book before the trip (sells out / cheaper online) */
  bookAhead?: boolean;
  bookUrl?: string;
  note?: string;
  status: DataStatus;
}

export type ShopCategory = 'coffee' | 'food' | 'clothing' | 'fashion' | 'decor' | 'gifts' | 'beauty' | 'electronics';

/** Where to buy something. city "Any" = every city on the trip (supermarkets, chains). */
export interface ShopSpot {
  city: string;
  place: string;
  note?: string;
  /** itinerary day that fits best */
  dayIndex?: number;
}

export interface ShopItem {
  id: ID;
  category: ShopCategory;
  title: string;
  /** local-language name to show a shopkeeper */
  titleLocal?: string;
  why: string;
  price?: string;
  /** curated recommendation tier: must-buy, conditional deal, or avoid/trap */
  verdict?: 'must' | 'deal' | 'skip';
  /** store opening hours / closing-time warning */
  hours?: string;
  /** optional reference link (shop / map / video) */
  url?: string;
  /** safe for vegetarian travelers */
  veg?: boolean;
  fragile?: boolean;
  tip?: string;
  spots: ShopSpot[];
  status: DataStatus;
}

export interface ShopRule {
  id: ID;
  kind: 'avoid' | 'bargain' | 'tip';
  title: string;
  text: string;
}

/** Souvenir & shopping guide for the destination. */
export interface ShopGuide {
  intro?: string;
  items: ShopItem[];
  rules: ShopRule[];
}

export type PoseGroup = 'couples' | 'family' | 'parents' | 'solo';

export interface PoseIdea {
  id: ID;
  group: PoseGroup;
  dayIndex?: number;
  title: string;
  spot: string;
  framing: string;
  cue: string;
  diagram?: 'bridge-walk' | 'lantern-glow' | 'boat-sit' | 'arch-frame' | 'family-v' | 'sunset-toast' | 'track-lean' | 'beach-stroll';
}

export interface OfflineRegion {
  id: ID;
  name: string;
  /** [west, south, east, north] */
  bounds: [number, number, number, number];
}

export type TripStatus = 'planned' | 'postponed' | 'cancelled';

export interface Trip {
  schemaVersion: 1;
  id: ID;
  title: string;
  subtitle: string;
  destination: string;
  country: string;
  flag: string;
  startDate: string;
  endDate: string;
  /** Optional lifecycle override (e.g. parked after a cancellation to reschedule later). */
  tripStatus?: TripStatus;
  postponedNote?: string;
  originalDates?: { startDate: string; endDate: string };
  timezone: string;
  homeTimezone: string;
  speechLocale: string;
  currency: Currency;
  /** Optional round-trip road distance in km used by the Wallet fuel estimator. */
  roadDistanceKm?: number;
  cover: { from: string; to: string; accent: string; emblem: string };
  travelers: Traveler[];
  flights: Flight[];
  stays: Stay[];
  transfers: Transfer[];
  days: Day[];
  phrases: Phrase[];
  emergency: EmergencyContact[];
  checklist: ChecklistSection[];
  docSlots: DocSlot[];
  pois: Poi[];
  budget: BudgetLine[];
  passes?: Pass[];
  shopping?: ShopGuide;
  poses?: PoseIdea[];
  offlineRegions: OfflineRegion[];
  /** human-readable list of things still unverified, surfaced on the readiness screen */
  openQuestions?: string[];
}
