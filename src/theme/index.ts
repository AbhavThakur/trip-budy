import type { PoiCategory, StopCategory } from '@/types/trip';

/**
 * Sunlit Travel Journal theme — warm cream parchment surfaces, deep forest pine,
 * sun-baked terracotta, and espresso ink tuned for bright outdoor sunlight legibility.
 */
export const colors = {
  bg: '#FDF9F0',
  surface: '#FFFFFF',
  surface2: '#F1EEE5',
  border: '#E6E0D3',
  borderStrong: '#CBC3B2',
  text: '#1C1C17',
  textDim: '#555C56',
  textMute: '#787E75',
  gold: '#A04023',
  goldSoft: 'rgba(160,64,35,0.12)',
  emerald: '#1B4332',
  emeraldSoft: 'rgba(27,67,50,0.11)',
  rose: '#B42318',
  roseSoft: 'rgba(180,35,24,0.10)',
  sky: '#1D5B79',
  skySoft: 'rgba(29,91,121,0.11)',
  violet: '#6D4C9E',
  violetSoft: 'rgba(109,76,158,0.11)',
  ochre: '#8A5300',
  ochreSoft: '#FFEEDD',
  pine: '#012D1D',
  overlay: 'rgba(253,249,240,0.92)',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

export const font = {
  /** large display numbers (countdowns, totals) */
  display: { fontSize: 34, lineHeight: 42, fontWeight: '800' as const, letterSpacing: -1 },
  h1: { fontSize: 26, lineHeight: 33, fontWeight: '800' as const, letterSpacing: -0.6 },
  h2: { fontSize: 20, fontWeight: '700' as const, letterSpacing: -0.3 },
  h3: { fontSize: 16, fontWeight: '700' as const },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 21 },
  small: { fontSize: 13, fontWeight: '500' as const },
  tiny: { fontSize: 11, fontWeight: '700' as const, letterSpacing: 0.8, textTransform: 'uppercase' as const },
  mono: { fontFamily: 'monospace', fontVariant: ['tabular-nums' as const] },
};

type Cat = StopCategory | PoiCategory;

export const categoryStyle: Record<Cat, { color: string; soft: string; icon: string; label: string }> = {
  sight: { color: colors.gold, soft: colors.goldSoft, icon: 'camera', label: 'Sight' },
  activity: { color: colors.gold, soft: colors.goldSoft, icon: 'compass', label: 'Activity' },
  food: { color: colors.emerald, soft: colors.emeraldSoft, icon: 'leaf', label: 'Pure veg' },
  shopping: { color: colors.violet, soft: colors.violetSoft, icon: 'bag-handle', label: 'Shopping' },
  transit: { color: colors.textDim, soft: 'rgba(85,92,86,0.12)', icon: 'car', label: 'Transit' },
  flight: { color: colors.sky, soft: colors.skySoft, icon: 'airplane', label: 'Flight' },
  stay: { color: colors.sky, soft: colors.skySoft, icon: 'bed', label: 'Stay' },
  hospital: { color: colors.rose, soft: colors.roseSoft, icon: 'medkit', label: 'Hospital' },
};
