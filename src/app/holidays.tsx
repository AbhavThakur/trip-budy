import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Screen } from '@/components/screen';
import { Button, Card, Icon, Pill, Row, SectionTitle, Txt } from '@/components/ui';
import { HOLIDAY_WINDOWS_2027, WEEKEND_CLASHES_2027, type DestinationOption, type HolidayWindow, type PaceLevel } from '@/data/holidays-2027';
import { success, tap } from '@/lib/haptics';
import { filterHolidayWindows, formatBudgetRange, leaveRoiLabel, matchPostponedTrips } from '@/lib/holidays';
import { scheduleKey, SCHEDULE_ITEM_ID } from '@/lib/schedule';
import { dateRange, daysUntil, shortDate, todayIn } from '@/lib/time';
import { useLedger } from '@/store/ledger';
import { useSession } from '@/store/session';
import { useAllEffectiveTrips } from '@/store/trips';
import { colors, radius, space } from '@/theme';
import type { Trip } from '@/types/trip';

const MONTHS_2027 = [
  { key: '01', label: 'Jan' },
  { key: '02', label: 'Feb' },
  { key: '03', label: 'Mar' },
  { key: '04', label: 'Apr' },
  { key: '05', label: 'May' },
  { key: '06', label: 'Jun' },
  { key: '07', label: 'Jul' },
  { key: '08', label: 'Aug' },
  { key: '09', label: 'Sep' },
  { key: '10', label: 'Oct' },
  { key: '11', label: 'Nov' },
  { key: '12', label: 'Dec' },
] as const;

const breakDotColor = (w: HolidayWindow) => {
  if (w.daysOff >= 7) return colors.gold; // Mega break (9 days, terracotta)
  if (w.leaveNeeded === 0) return colors.emerald; // Free long weekend (0 leave, forest pine)
  return '#B87300'; // High-ROI break (1–2 leaves, ochre)
};

const SEASON_STYLE = {
  peak: { label: 'Peak season', color: colors.emerald, bg: colors.emeraldSoft },
  good: { label: 'Good season', color: colors.sky, bg: colors.skySoft },
  caution: { label: 'Rain / watch', color: colors.ochre, bg: colors.ochreSoft },
} as const;

const PACE_LABEL: Record<PaceLevel, string> = {
  relaxed: 'Relaxed pace',
  moderate: 'Moderate pace',
  active: 'Active / trek',
};

export default function Holidays() {
  const today = todayIn('Asia/Kolkata');
  const allTrips = useAllEffectiveTrips();
  const postponedTrips = useMemo(() => allTrips.filter((t) => t.tripStatus === 'postponed'), [allTrips]);

  const includeKA = useSession((s) => s.includeKarnatakaHolidays);
  const leaveBalance = useSession((s) => s.leaveBalance);
  const setPref = useSession((s) => s.setPref);
  const put = useLedger((s) => s.put);

  const [maxLeaves, setMaxLeaves] = useState<number | null>(null);
  const [pace, setPace] = useState<PaceLevel | 'any'>('any');
  const [expandedId, setExpandedId] = useState<string | null>(() => {
    const first = filterHolidayWindows(HOLIDAY_WINDOWS_2027, { today, includeKarnataka: includeKA, includeOptional: true })[0];
    return first?.id ?? null;
  });

  const windows = useMemo(
    () =>
      filterHolidayWindows(HOLIDAY_WINDOWS_2027, {
        today,
        includeKarnataka: includeKA,
        includeOptional: true,
        maxLeaves,
        pace,
      }),
    [today, includeKA, maxLeaves, pace],
  );

  const activeMonth = useMemo(() => windows.find((w) => w.id === expandedId)?.startDate.slice(5, 7) ?? null, [windows, expandedId]);

  const planOption = (w: HolidayWindow, opt: DestinationOption) => {
    tap();
    router.push({
      pathname: '/new-trip',
      params: {
        title: opt.name,
        destination: opt.region,
        presetKey: opt.presetKey,
        startDate: w.startDate,
        days: String(w.daysOff),
      },
    });
  };

  const rescheduleHere = (trip: Trip, w: HolidayWindow) => {
    Alert.alert(
      `Move "${trip.title}" here?`,
      `This shifts all ${trip.days.length} days, stays & stops to start on ${shortDate(w.startDate)} (${w.title}). Previously confirmed bookings will be marked "verify" so you remember to re-confirm them.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Shift dates',
          onPress: () => {
            const orig = trip.originalDates ?? { startDate: trip.startDate, endDate: trip.endDate };
            put('checklist', {
              id: scheduleKey(trip.id),
              tripId: trip.id,
              itemId: SCHEDULE_ITEM_ID,
              travelerId: '',
              done: true,
              tripStatus: 'planned',
              newStartDate: w.startDate,
              origStartDate: orig.startDate,
              origEndDate: orig.endDate,
              note: `Rescheduled to ${w.title} (${shortDate(w.startDate)}) — re-verify stays, permits & cancellation credits.`,
            });
            success();
            router.push(`/trip/${trip.id}`);
          },
        },
      ],
    );
  };

  return (
    <Screen title="2027 Long Weekends" subtitle="Bengaluru-first break & destination planner · offline">
      {/* Compact Leave Balance + Region + 2027 Month Strip with clear legend */}
      <Card style={{ marginBottom: space.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <Txt v="tiny" color={colors.textDim}>
              Annual leave balance
            </Txt>
            <Txt v="h2">{leaveBalance} leaves left</Txt>
          </View>
          <Row gap={space.xs}>
            <Pill small label="−" onPress={() => setPref({ leaveBalance: Math.max(0, leaveBalance - 1) })} />
            <Pill small label="+" onPress={() => setPref({ leaveBalance: Math.min(60, leaveBalance + 1) })} />
          </Row>
        </Row>

        {/* Full 3-letter month strip with dots + explicit color legend */}
        <Txt v="tiny" color={colors.textMute} style={{ marginTop: space.md, marginBottom: 6 }}>
          2027 calendar overview — tap a month with a dot
        </Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {MONTHS_2027.map((m) => {
            const mWins = windows.filter((w) => w.startDate.slice(5, 7) === m.key);
            const hasBreak = mWins.length > 0;
            const isSel = activeMonth === m.key;
            return (
              <Pressable
                key={m.key}
                disabled={!hasBreak}
                onPress={() => {
                  tap();
                  if (mWins[0]) setExpandedId(mWins[0].id);
                }}
                style={[
                  s.monthChip,
                  isSel && { backgroundColor: colors.emerald, borderColor: colors.emerald },
                  !hasBreak && { opacity: 0.45 },
                ]}>
                <Txt v="small" color={isSel ? '#FFFFFF' : colors.text} style={{ fontSize: 12, fontWeight: '700' }}>
                  {m.label}
                </Txt>
                <Row gap={3} style={{ marginTop: 4, minHeight: 8 }}>
                  {hasBreak ? (
                    mWins.map((w) => (
                      <View
                        key={w.id}
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 4,
                          backgroundColor: isSel ? '#FDF9F0' : breakDotColor(w),
                        }}
                      />
                    ))
                  ) : (
                    <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong }} />
                  )}
                </Row>
              </Pressable>
            );
          })}
        </ScrollView>
        <Row gap={space.md} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
          <Row gap={5}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.emerald }} />
            <Txt v="small" color={colors.textDim} style={{ fontSize: 11 }}>
              0 leave (free)
            </Txt>
          </Row>
          <Row gap={5}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#B87300' }} />
            <Txt v="small" color={colors.textDim} style={{ fontSize: 11 }}>
              1–2 leaves
            </Txt>
          </Row>
          <Row gap={5}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold }} />
            <Txt v="small" color={colors.textDim} style={{ fontSize: 11 }}>
              Mega break (9d)
            </Txt>
          </Row>
        </Row>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs, marginTop: space.md }}>
          <Pill small active={includeKA} color={colors.emerald} label={includeKA ? 'Bengaluru / KA ON' : 'DoPT only'} onPress={() => setPref({ includeKarnatakaHolidays: !includeKA })} />
          <Pill small active={maxLeaves === null} label="All leaves" onPress={() => setMaxLeaves(null)} />
          <Pill small active={maxLeaves === 0} label="0 leave" onPress={() => setMaxLeaves(0)} />
          <Pill small active={maxLeaves === 1} label="≤ 1 leave" onPress={() => setMaxLeaves(1)} />
          <Pill small active={maxLeaves === 3} label="≤ 3 leaves" onPress={() => setMaxLeaves(3)} />
          <Pill small active={pace === 'relaxed'} color={colors.sky} label="Relaxed pace" onPress={() => setPace((p) => (p === 'relaxed' ? 'any' : 'relaxed'))} />
        </ScrollView>
      </Card>

      {postponedTrips.length > 0 && (
        <View style={s.ticketBanner}>
          <View style={[s.notch, { left: -8 }]} />
          <View style={[s.notch, { right: -8 }]} />
          <Row gap={space.sm} style={{ marginBottom: 4 }}>
            <Icon name="bookmark" size={16} color={colors.ochre} />
            <Txt v="h3" color={colors.ochre}>
              Saved / postponed trip ready to reuse
            </Txt>
          </Row>
          {postponedTrips.map((t) => (
            <Row key={t.id} style={{ justifyContent: 'space-between', marginTop: 6 }}>
              <View style={{ flex: 1 }}>
                <Txt v="body" style={{ fontWeight: '700' }}>
                  {t.flag} {t.title} ({t.days.length}d)
                </Txt>
                <Txt v="small" color={colors.textDim}>
                  Tap any matching window below to shift all days in 1 tap.
                </Txt>
              </View>
              <Pill small label="Open" onPress={() => router.push(`/trip/${t.id}`)} />
            </Row>
          ))}
        </View>
      )}

      <Txt v="small" color={colors.textMute} style={{ marginBottom: space.sm }}>
        Showing {windows.length} upcoming holiday window{windows.length === 1 ? '' : 's'} · * moon-sighting dates may shift ±1 day
      </Txt>

      {windows.map((w) => {
        const isOpen = expandedId === w.id;
        const d = daysUntil(w.startDate);
        const matches = matchPostponedTrips(w, allTrips);
        const canAfford = w.leaveNeeded <= leaveBalance;
        const accent = breakDotColor(w);

        return (
          <Card key={w.id} style={{ marginBottom: space.md, padding: 0, borderColor: matches.some((m) => m.exact) ? colors.ochre : colors.border }}>
            <Pressable
              onPress={() => {
                tap();
                setExpandedId(isOpen ? null : w.id);
              }}
              style={{ padding: space.lg }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
                    <View style={[s.roiBadge, { backgroundColor: `${accent}18` }]}>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
                      <Txt v="tiny" color={accent} style={{ fontSize: 10 }}>
                        {leaveRoiLabel(w)}
                      </Txt>
                    </View>
                    {w.source === 'karnataka' && (
                      <Txt v="tiny" color={colors.sky} style={{ fontSize: 10 }}>
                        KA Bonus
                      </Txt>
                    )}
                    {!canAfford && (
                      <Txt v="tiny" color={colors.rose} style={{ fontSize: 10 }}>
                        Exceeds leaves
                      </Txt>
                    )}
                  </Row>
                  <Txt v="h2" style={{ marginTop: 4 }}>
                    {w.title}
                  </Txt>
                  <Txt v="small" color={colors.textDim}>
                    {dateRange(w.startDate, w.endDate)} · {d <= 0 ? 'Now' : `${d}d away`}
                  </Txt>
                </View>
                <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} color={colors.textDim} />
              </Row>

              {matches.length > 0 && (
                <View style={{ marginTop: space.sm, paddingVertical: 5, paddingHorizontal: 10, borderRadius: radius.sm, backgroundColor: colors.ochreSoft, alignSelf: 'flex-start' }}>
                  <Txt v="small" color={colors.ochre} style={{ fontWeight: '700', fontSize: 12 }}>
                    {matches[0].exact ? `Best fit for postponed ${matches[0].trip.title}` : `Fits length of ${matches[0].trip.title} (${matches[0].trip.days.length}d)`}
                  </Txt>
                </View>
              )}
            </Pressable>

            {isOpen && (
              <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md, gap: space.md }}>
                <Txt v="small" color={colors.textDim}>
                  {w.occasion}
                </Txt>
                {w.note && (
                  <Row gap={6} style={{ alignItems: 'flex-start', backgroundColor: colors.skySoft, padding: space.sm, borderRadius: radius.sm }}>
                    <Icon name="information-circle-outline" size={16} color={colors.sky} />
                    <Txt v="small" color={colors.sky} style={{ flex: 1 }}>
                      {w.note}
                    </Txt>
                  </Row>
                )}

                {matches.map((m) => (
                  <Card key={`match-${m.trip.id}`} style={{ backgroundColor: colors.ochreSoft, borderColor: colors.ochre, padding: space.md }}>
                    <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                      <View style={{ flex: 1 }}>
                        <Txt v="h3">
                          {m.trip.flag} Reuse {m.trip.title}
                        </Txt>
                        <Txt v="small" color={colors.textDim}>
                          Shift all {m.trip.days.length} days, stays & fuel plan to {shortDate(w.startDate)}
                        </Txt>
                      </View>
                      <Button label="Move here" icon="calendar" kind="success" onPress={() => rescheduleHere(m.trip, w)} style={{ paddingVertical: 8, paddingHorizontal: 12 }} />
                    </Row>
                  </Card>
                ))}

                {w.options.map((opt) => {
                  const st = SEASON_STYLE[opt.seasonRating];
                  const matchedTrip = opt.matchTripId ? allTrips.find((t) => t.id.startsWith(opt.matchTripId!)) : undefined;
                  return (
                    <View key={opt.id} style={s.optionCard}>
                      {/* Subtle scenic hill/wave strip header */}
                      <View style={[s.optionBanner, { backgroundColor: opt.vibes.includes('beach') ? '#E0EEF4' : '#E7EFE8' }]}>
                        <Svg width="100%" height={44} viewBox="0 0 320 44" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
                          <Path
                            d={opt.vibes.includes('beach') ? 'M0,26 Q80,14 160,26 T320,24 L320,44 L0,44 Z' : 'M0,34 L60,12 L130,30 L210,8 L280,26 L320,16 L320,44 L0,44 Z'}
                            fill={opt.vibes.includes('beach') ? '#1D5B79' : '#1B4332'}
                            opacity={0.14}
                          />
                        </Svg>
                        <Row style={{ justifyContent: 'space-between', paddingHorizontal: space.md, height: '100%' }}>
                          <Txt v="tiny" color={colors.textDim} style={{ fontSize: 10 }}>
                            {opt.region}
                          </Txt>
                          <View style={{ backgroundColor: st.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill }}>
                            <Txt v="tiny" color={st.color} style={{ fontSize: 10 }}>
                              {st.label}
                            </Txt>
                          </View>
                        </Row>
                      </View>

                      <View style={{ padding: space.md }}>
                        <Txt v="h3">
                          {opt.flag} {opt.name}
                        </Txt>
                        <Txt v="small" color={colors.textDim} style={{ marginTop: 2 }}>
                          {opt.subtitle}
                        </Txt>

                        <Row gap={space.xs} style={{ flexWrap: 'wrap', marginTop: space.sm }}>
                          <Pill small icon={opt.mode === 'flight' ? 'airplane-outline' : 'car-outline'} label={opt.travelTimeLabel} />
                          <Pill small icon="cash-outline" label={formatBudgetRange(opt)} />
                          <Pill small icon="walk-outline" label={PACE_LABEL[opt.pace]} />
                        </Row>

                        <View style={{ marginTop: space.sm, gap: 2 }}>
                          {opt.highlights.map((h, i) => (
                            <Txt key={i} v="small" color={colors.text}>
                              • {h}
                            </Txt>
                          ))}
                        </View>

                        {opt.watchOut && (
                          <Row gap={6} style={{ alignItems: 'flex-start', marginTop: space.sm, backgroundColor: colors.ochreSoft, padding: 8, borderRadius: radius.sm }}>
                            <Icon name="alert-circle-outline" size={14} color={colors.ochre} />
                            <Txt v="small" color={colors.ochre} style={{ flex: 1, fontSize: 12 }}>
                              {opt.watchOut}
                            </Txt>
                          </Row>
                        )}

                        <Row gap={space.sm} style={{ marginTop: space.md }}>
                          {matchedTrip && matchedTrip.tripStatus === 'postponed' ? (
                            <Button label={`Move ${matchedTrip.title.split(' ')[0]} here`} icon="calendar" kind="success" onPress={() => rescheduleHere(matchedTrip, w)} style={{ flex: 1 }} />
                          ) : matchedTrip ? (
                            <Button kind="ghost" label="Open trip" icon="compass-outline" onPress={() => router.push(`/trip/${matchedTrip.id}`)} style={{ flex: 1 }} />
                          ) : null}
                          <Button kind={matchedTrip ? 'ghost' : 'primary'} label="Plan this" icon="add-circle-outline" onPress={() => planOption(w, opt)} style={{ flex: 1 }} />
                        </Row>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </Card>
        );
      })}

      <SectionTitle title="2027 weekend clashes (0 extra days off)" />
      <Card>
        {WEEKEND_CLASHES_2027.filter((c) => includeKA || c.source !== 'karnataka').map((c, idx, arr) => (
          <Row key={c.date} style={{ justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: idx < arr.length - 1 ? 1 : 0, borderColor: colors.border }}>
            <Txt v="small" style={{ fontWeight: '600' }}>
              {c.occasion}
            </Txt>
            <Txt v="small" color={colors.textMute}>
              {c.day}, {shortDate(c.date).slice(5)}
            </Txt>
          </Row>
        ))}
        <Txt v="small" color={colors.textMute} style={{ marginTop: space.sm }}>
          Per DoPT rules, no compensatory off is granted when a gazetted holiday falls on Sat/Sun (unless your company offers one).
        </Txt>
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  monthChip: {
    minWidth: 46,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    alignItems: 'center',
  },
  ticketBanner: {
    backgroundColor: colors.ochreSoft,
    borderWidth: 1,
    borderColor: colors.ochre,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.md,
    overflow: 'hidden',
  },
  notch: {
    position: 'absolute',
    top: '50%',
    marginTop: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.ochre,
  },
  roiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  optionCard: {
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  optionBanner: {
    height: 44,
    justifyContent: 'center',
    overflow: 'hidden',
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
});
