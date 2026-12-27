import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { JoinedStack } from '@/components/identity';
import { SyncDot } from '@/components/sync-dot';
import { Button, Card, Icon, IconButton, Ring, Row, Txt } from '@/components/ui';
import { HOLIDAY_WINDOWS_2027 } from '@/data/holidays-2027';
import { filterHolidayWindows, leaveRoiLabel, matchPostponedTrips, nextHolidayWindow } from '@/lib/holidays';
import { dateRange, daysUntil, todayIn, tripPhase } from '@/lib/time';
import { useReadiness } from '@/lib/trip';
import { useSyncRefresh } from '@/lib/use-sync-refresh';
import { isTestApp } from '@/lib/variant';
import { useSession } from '@/store/session';
import { useAllEffectiveTrips } from '@/store/trips';
import { colors, radius, space } from '@/theme';
import type { Trip } from '@/types/trip';

type Item = { kind: 'trip'; trip: Trip } | { kind: 'add' };

const phaseRank = { active: 0, upcoming: 1, postponed: 2, completed: 3 } as const;

export default function Home() {
  const insets = useSafeAreaInsets();
  const refreshControl = useSyncRefresh();
  const { width, height } = useWindowDimensions();
  const allTrips = useAllEffectiveTrips();
  const includeKA = useSession((s) => s.includeKarnatakaHolidays);
  const leaveBalance = useSession((s) => s.leaveBalance);
  const cardW = Math.min(width * 0.78, 360, (height - 340) / 1.38);
  const gap = space.lg;
  const step = cardW + gap;
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });

  const today = todayIn('Asia/Kolkata');
  const upcomingWindows = filterHolidayWindows(HOLIDAY_WINDOWS_2027, { today, includeKarnataka: includeKA, includeOptional: true });
  const nextBreak = nextHolidayWindow(HOLIDAY_WINDOWS_2027, today, includeKA);
  const nextMatches = nextBreak ? matchPostponedTrips(nextBreak, allTrips) : [];

  const items: Item[] = [
    ...allTrips
      .sort((a, b) => {
        const pa = tripPhase(a);
        const pb = tripPhase(b);
        if (pa !== pb) return phaseRank[pa] - phaseRank[pb];
        return pa === 'completed' ? b.startDate.localeCompare(a.startDate) : a.startDate.localeCompare(b.startDate);
      })
      .map((trip) => ({ kind: 'trip' as const, trip })),
    { kind: 'add' },
  ];

  return (
    <ScrollView
      refreshControl={refreshControl}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + space.md }}>
      <Row style={{ paddingHorizontal: space.xl, justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Txt v="tiny" color={isTestApp ? colors.rose : colors.gold}>
            {isTestApp ? 'Trip Buddy · TEST app — data is separate' : 'Trip Buddy · Offline ready'}
          </Txt>
          <Txt v="h1" numberOfLines={1}>
            Your expeditions
          </Txt>
        </View>
        <Row gap={space.xs}>
          <IconButton icon="calendar-outline" onPress={() => router.push('/holidays')} color={colors.emerald} bg={colors.surface} label="2027 Holidays" />
          <IconButton icon="settings-outline" onPress={() => router.push('/settings')} color={colors.text} bg={colors.surface} label="Settings" />
        </Row>
      </Row>
      <View style={{ paddingHorizontal: space.xl, marginTop: 6, alignSelf: 'flex-start' }}>
        <SyncDot />
      </View>

      <Animated.FlatList
        data={items}
        keyExtractor={(it) => (it.kind === 'trip' ? it.trip.id : 'add')}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: (width - cardW) / 2, paddingVertical: space.lg, gap }}
        renderItem={({ item, index }) => (
          <Tilt index={index} step={step} scrollX={scrollX}>
            {item.kind === 'trip' ? <PassportCard trip={item.trip} width={cardW} /> : <AddCard width={cardW} />}
          </Tilt>
        )}
      />

      {nextBreak && (
        <View style={{ paddingHorizontal: space.xl, marginTop: space.xs }}>
          <Card onPress={() => router.push('/holidays')} style={{ borderColor: colors.borderStrong, padding: space.md, backgroundColor: colors.surface }}>
            <Row style={{ justifyContent: 'space-between' }} gap={space.md}>
              <View style={s.sunriseBadge}>
                <Svg width={42} height={42} viewBox="0 0 42 42">
                  <Circle cx={21} cy={22} r={8} fill="#E07A5F" opacity={0.9} />
                  <Path d="M0,30 Q12,20 22,27 Q32,19 42,29 L42,42 L0,42 Z" fill="#1B4332" />
                  <Path d="M0,35 Q16,28 28,34 Q36,31 42,35 L42,42 L0,42 Z" fill="#0F2D21" />
                </Svg>
              </View>
              <View style={{ flex: 1 }}>
                <Row gap={6}>
                  <Txt v="tiny" color={colors.emerald}>
                    Next break · {daysUntil(nextBreak.startDate)}d away
                  </Txt>
                  <View style={s.roiTag}>
                    <Txt v="tiny" color={colors.emerald} style={{ fontSize: 9 }}>
                      {leaveRoiLabel(nextBreak)}
                    </Txt>
                  </View>
                </Row>
                <Txt v="h3" numberOfLines={1} style={{ marginTop: 2 }}>
                  {nextBreak.title}
                </Txt>
                <Txt v="small" color={colors.textDim} numberOfLines={1} style={{ marginTop: 1 }}>
                  {dateRange(nextBreak.startDate, nextBreak.endDate)} ·{' '}
                  {nextMatches.length > 0
                    ? `reuse ${nextMatches[0].trip.title}`
                    : nextBreak.options
                        .map((o) => o.name.split(' ')[0])
                        .slice(0, 3)
                        .join(' · ')}
                </Txt>
              </View>
              <Icon name="chevron-forward" size={16} color={colors.textDim} />
            </Row>
          </Card>
        </View>
      )}

      <Row style={{ justifyContent: 'center', marginTop: space.md, paddingHorizontal: space.xl, flexWrap: 'wrap' }} gap={space.xs}>
        <View style={s.statPill}>
          <Txt v="small" color={colors.textDim} style={{ fontSize: 11, fontWeight: '700' }}>
            {allTrips.length} trips
          </Txt>
        </View>
        <View style={s.statPill}>
          <Txt v="small" color={colors.emerald} style={{ fontSize: 11, fontWeight: '700' }}>
            {leaveBalance} leaves left
          </Txt>
        </View>
        <Pressable onPress={() => router.push('/holidays')} style={s.statPill}>
          <Txt v="small" color={colors.gold} style={{ fontSize: 11, fontWeight: '700' }}>
            {upcomingWindows.length} breaks in 2027 →
          </Txt>
        </Pressable>
      </Row>

      <View style={{ flex: 1 }} />
      <Txt v="small" color={colors.textMute} style={{ textAlign: 'center', marginTop: space.md, marginBottom: insets.bottom + space.lg }}>
        Swipe cards to switch trips · pull down to sync · works offline
      </Txt>
    </ScrollView>
  );
}

function Tilt({ index, step, scrollX, children }: { index: number; step: number; scrollX: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const pos = scrollX.value / step - index;
    return {
      transform: [
        { perspective: 1200 },
        { rotateY: `${interpolate(pos, [-1, 0, 1], [-18, 0, 18], 'clamp')}deg` },
        { scale: interpolate(Math.abs(pos), [0, 1], [1, 0.9], 'clamp') },
      ],
      opacity: interpolate(Math.abs(pos), [0, 1.2], [1, 0.62], 'clamp'),
    };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

const CREAM = '#FDF9F0';
const CREAM_DIM = 'rgba(253,249,240,0.78)';
const CREAM_LINE = 'rgba(253,249,240,0.22)';

function PassportCard({ trip, width }: { trip: Trip; width: number }) {
  const ready = useReadiness(trip);
  const shared = useSession((s) => Boolean(s.joinCodes[trip.id]));
  const syncing = useSession((s) => s.sync.status === 'syncing');
  const phase = tripPhase(trip);
  const d = daysUntil(trip.startDate);
  const status =
    phase === 'postponed'
      ? 'Postponed · Saved'
      : phase === 'active'
        ? 'On the road now'
        : phase === 'completed'
          ? 'Completed'
          : d === 1
            ? 'Takeoff tomorrow'
            : `${d} days to takeoff`;
  const pillColor = phase === 'postponed' ? '#FBBF24' : phase === 'active' ? '#6EE7B7' : phase === 'completed' ? '#CBD5E1' : '#FCD34D';

  return (
    <Pressable onPress={() => router.push(`/trip/${trip.id}`)} style={({ pressed }) => [{ width, opacity: pressed ? 0.94 : 1 }]}>
      <LinearGradient colors={[trip.cover.from, trip.cover.to]} start={{ x: 0, y: 0 }} end={{ x: 0.9, y: 1 }} style={[s.passport, { height: width * 1.38 }]}>
        {/* Subtle topographic contour motif + winding route arc */}
        <Svg width={width} height={width * 1.38} viewBox="0 0 320 440" style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path d="M-20,120 Q80,60 180,125 T360,105" stroke="rgba(253,249,240,0.08)" strokeWidth={1.4} fill="none" />
          <Path d="M-20,150 Q90,90 190,155 T360,135" stroke="rgba(253,249,240,0.06)" strokeWidth={1.2} fill="none" />
          <Path d="M-20,305 Q100,245 200,310 T360,285" stroke="rgba(253,249,240,0.07)" strokeWidth={1.3} fill="none" />
          <Path d="M35,280 C95,250 130,310 195,280 C235,262 255,220 285,205" stroke="rgba(253,249,240,0.16)" strokeWidth={1.5} strokeDasharray="5 5" fill="none" />
          <Circle cx={35} cy={280} r={3.5} fill="rgba(253,249,240,0.35)" />
          <Circle cx={285} cy={205} r={4} fill={trip.cover.accent} opacity={0.8} />
        </Svg>
        <View style={s.stitch} pointerEvents="none" />

        <Row style={{ justifyContent: 'space-between' }}>
          <View style={s.frostChip}>
            <Txt v="tiny" color={CREAM} style={{ fontSize: 10 }}>
              Passport · {trip.country}
            </Txt>
          </View>
          <Txt style={{ fontSize: 28 }}>{trip.flag}</Txt>
        </Row>

        <View style={{ alignItems: 'center', marginTop: space.md }}>
          <View style={[s.crest, { borderColor: trip.cover.accent }]}>
            <Txt style={{ fontSize: 36, lineHeight: 44, color: trip.cover.accent }}>{trip.cover.emblem}</Txt>
          </View>
          <Txt v="display" color={CREAM} style={{ marginTop: space.md, textAlign: 'center', fontSize: 30, lineHeight: 35 }}>
            {trip.title}
          </Txt>
          <Txt v="small" color={CREAM_DIM} style={{ textAlign: 'center', marginTop: 4 }} numberOfLines={2}>
            {trip.subtitle}
          </Txt>
        </View>

        <View style={{ flex: 1 }} />

        <View style={[s.statusPill, { borderColor: pillColor }]}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: pillColor }} />
          <Txt v="small" color={pillColor} style={{ fontWeight: '700', fontSize: 12 }}>
            {status}
          </Txt>
        </View>

        <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
          <View style={{ gap: 6, flex: 1 }}>
            <Txt v="tiny" color={CREAM_DIM} style={{ fontSize: 10 }}>
              {phase === 'postponed' ? `Was ${dateRange(trip.startDate, trip.endDate)}` : dateRange(trip.startDate, trip.endDate)}
            </Txt>
            <JoinedStack trip={trip} />
            <Txt v="small" color={CREAM_DIM} style={{ fontSize: 12 }}>
              {trip.travelers.length} travelers{shared ? '' : syncing ? ' · connecting…' : ' · local copy'}
            </Txt>
          </View>
          <Pressable onPress={() => router.push(`/trip/${trip.id}/readiness`)} hitSlop={8}>
            {phase === 'completed' ? (
              <Ring pct={1} size={74} color="#6EE7B7">
                <Icon name="checkmark" size={24} color="#6EE7B7" />
                <Txt v="tiny" color={CREAM_DIM} style={{ fontSize: 8 }}>
                  Done
                </Txt>
              </Ring>
            ) : phase === 'postponed' ? (
              <View style={s.stamp}>
                <Icon name="pause" size={18} color="#FBBF24" />
                <Txt v="tiny" color="#FBBF24" style={{ fontSize: 9 }}>
                  Saved
                </Txt>
              </View>
            ) : (
              <Ring pct={ready.pct} size={74} color={ready.pct >= 0.99 ? '#6EE7B7' : trip.cover.accent}>
                <Txt v="h3" color={CREAM}>
                  {Math.round(ready.pct * 100)}%
                </Txt>
                <Txt v="tiny" color={CREAM_DIM} style={{ fontSize: 8 }}>
                  Ready
                </Txt>
              </Ring>
            )}
          </Pressable>
        </Row>
      </LinearGradient>
    </Pressable>
  );
}

function AddCard({ width }: { width: number }) {
  return (
    <View style={[s.add, { width, height: width * 1.38 }]}>
      <View style={s.addIcon}>
        <Icon name="add" size={34} color={colors.emerald} />
      </View>
      <Txt v="h2">Add a trip</Txt>
      <Txt v="small" color={colors.textDim} style={{ textAlign: 'center', paddingHorizontal: space.xl }}>
        Planning somewhere new, or got a family code?
      </Txt>
      <View style={{ gap: space.sm, alignSelf: 'stretch', paddingHorizontal: space.xl }}>
        <Button label="New trip" icon="airplane" kind="success" onPress={() => router.push('/new-trip')} />
        <Button label="Join with code" icon="enter" kind="ghost" onPress={() => router.push('/join')} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  passport: {
    borderRadius: radius.xl,
    padding: space.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(28,28,23,0.12)',
    shadowColor: '#1C1C17',
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  stitch: {
    ...StyleSheet.absoluteFill,
    margin: 9,
    borderRadius: radius.xl - 6,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: CREAM_LINE,
  },
  frostChip: {
    backgroundColor: 'rgba(253,249,240,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(253,249,240,0.22)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  crest: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 5,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  stamp: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#FBBF24',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(251,191,36,0.12)',
    transform: [{ rotate: '-10deg' }],
  },
  sunriseBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#FFEEDD',
  },
  roiTag: {
    backgroundColor: colors.emeraldSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  statPill: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: 5,
    paddingHorizontal: 11,
  },
  add: {
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  addIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.emeraldSoft, alignItems: 'center', justifyContent: 'center' },
});
