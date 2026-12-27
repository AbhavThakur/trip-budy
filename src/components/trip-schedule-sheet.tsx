import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, TextInput } from 'react-native';

import { Button, Card, Icon, Pill, Row, Sheet, Txt } from '@/components/ui';
import { HOLIDAY_WINDOWS_2027 } from '@/data/holidays-2027';
import { success, tap } from '@/lib/haptics';
import { filterHolidayWindows } from '@/lib/holidays';
import { addDays } from '@/lib/new-trip';
import { cancellationAlerts, cloneTripForDates, scheduleKey, SCHEDULE_ITEM_ID } from '@/lib/schedule';
import { dateRange, shortDate, todayIn } from '@/lib/time';
import { variantTripId } from '@/lib/variant';
import { useLedger } from '@/store/ledger';
import { useSession } from '@/store/session';
import { useTrips } from '@/store/trips';
import { colors, radius, space } from '@/theme';
import type { Trip } from '@/types/trip';

export function TripScheduleSheet({ trip, visible, onClose }: { trip: Trip; visible: boolean; onClose: () => void }) {
  const put = useLedger((s) => s.put);
  const remove = useLedger((s) => s.remove);
  const setTrip = useTrips((s) => s.setTrip);
  const includeKA = useSession((s) => s.includeKarnatakaHolidays);
  const hasOverride = Boolean(useLedger((s) => s.checklist[scheduleKey(trip.id)] && !s.checklist[scheduleKey(trip.id)].deleted));

  const today = todayIn('Asia/Kolkata');
  const upcomingWindows = useMemo(
    () => filterHolidayWindows(HOLIDAY_WINDOWS_2027, { today, includeKarnataka: includeKA, includeOptional: true }).slice(0, 6),
    [today, includeKA],
  );

  const [newStart, setNewStart] = useState(trip.startDate);
  const [note, setNote] = useState(trip.postponedNote ?? '');
  const alerts = useMemo(() => cancellationAlerts(trip), [trip]);
  const isPostponed = trip.tripStatus === 'postponed';

  const markPostponed = () => {
    const orig = trip.originalDates ?? { startDate: trip.startDate, endDate: trip.endDate };
    put('checklist', {
      id: scheduleKey(trip.id),
      tripId: trip.id,
      itemId: SCHEDULE_ITEM_ID,
      travelerId: '',
      done: true,
      tripStatus: 'postponed',
      origStartDate: orig.startDate,
      origEndDate: orig.endDate,
      note: note.trim() || `Postponed from ${dateRange(orig.startDate, orig.endDate)} — saved to reuse later.`,
    });
    success();
    onClose();
  };

  const applyNewDate = () => {
    const orig = trip.originalDates ?? { startDate: trip.startDate, endDate: trip.endDate };
    put('checklist', {
      id: scheduleKey(trip.id),
      tripId: trip.id,
      itemId: SCHEDULE_ITEM_ID,
      travelerId: '',
      done: true,
      tripStatus: 'planned',
      newStartDate: newStart,
      origStartDate: orig.startDate,
      origEndDate: orig.endDate,
      note: note.trim() || `Rescheduled from ${dateRange(orig.startDate, orig.endDate)} — re-verify stays & permits.`,
    });
    success();
    onClose();
  };

  const restoreOriginal = () => {
    remove('checklist', scheduleKey(trip.id));
    success();
    onClose();
  };

  const duplicateTrip = () => {
    const baseId = `${trip.id.replace(/-[a-z0-9]{4}$/, '')}-copy-${Date.now().toString(36).slice(-4)}`;
    const newId = variantTripId(baseId);
    const cloned = cloneTripForDates(trip, newStart, newId, `${trip.title} (Plan)`);
    setTrip(cloned, { source: 'local', version: 0, dirty: false });
    success();
    onClose();
    Alert.alert('Editable copy created', `"${cloned.title}" is now saved as a custom trip starting ${shortDate(cloned.startDate)}.`, [
      { text: 'Open copy', onPress: () => router.replace(`/trip/${cloned.id}`) },
    ]);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Postpone or reschedule">
      <Txt v="small" color={colors.textDim}>
        Keep all research, routes, stays, fuel plan, outfits & vlogs — just park this trip or shift every date in 1 tap. Synced with your family automatically.
      </Txt>

      {isPostponed && (
        <Card style={{ marginTop: space.md, borderColor: colors.ochre, backgroundColor: colors.ochreSoft, padding: space.md }}>
          <Txt v="tiny" color={colors.gold}>
            Currently postponed
          </Txt>
          <Txt v="small" style={{ marginTop: 2 }}>
            {trip.postponedNote || 'Saved to plan again later.'}
          </Txt>
        </Card>
      )}

      <Txt v="tiny" color={colors.textDim} style={{ marginTop: space.lg }}>
        Reason / note (optional)
      </Txt>
      <TextInput
        value={note}
        onChangeText={setNote}
        multiline
        placeholder="e.g. Postponed for health recovery — plan in Jan/Apr"
        placeholderTextColor={colors.textMute}
        style={{
          color: colors.text,
          fontSize: 14,
          padding: space.md,
          minHeight: 72,
          textAlignVertical: 'top',
          backgroundColor: colors.surface2,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          marginTop: space.xs,
        }}
      />

      {!isPostponed && (
        <Button kind="ghost" label="Park as Postponed (keep research)" icon="pause-circle-outline" onPress={markPostponed} style={{ marginTop: space.md }} />
      )}

      {alerts.length > 0 && (
        <Card style={{ marginTop: space.md, borderColor: colors.rose, padding: space.md }}>
          <Row gap={6} style={{ marginBottom: 4 }}>
            <Icon name="alert-circle" size={16} color={colors.rose} />
            <Txt v="h3" color={colors.rose}>
              Cancel / re-check checklist
            </Txt>
          </Row>
          {alerts.map((a) => (
            <Txt key={a.id} v="small" color={a.urgent ? colors.text : colors.textDim} style={{ marginTop: 4 }}>
              • <Txt v="small" style={{ fontWeight: '700' }}>{a.title}:</Txt> {a.detail}
            </Txt>
          ))}
        </Card>
      )}

      <Txt v="tiny" color={colors.textDim} style={{ marginTop: space.lg }}>
        Reschedule to a new start date
      </Txt>
      <Row style={{ justifyContent: 'space-between', marginTop: space.xs, backgroundColor: colors.surface2, borderRadius: radius.md, padding: space.sm }}>
        <Row gap={4}>
          <Pill small label="−7" onPress={() => setNewStart(addDays(newStart, -7))} />
          <Pill small label="−1" onPress={() => setNewStart(addDays(newStart, -1))} />
        </Row>
        <Txt v="h3">{shortDate(newStart)}</Txt>
        <Row gap={4}>
          <Pill small label="+1" onPress={() => setNewStart(addDays(newStart, 1))} />
          <Pill small label="+7" onPress={() => setNewStart(addDays(newStart, 7))} />
        </Row>
      </Row>

      <Txt v="small" color={colors.textMute} style={{ marginTop: space.sm }}>
        Or snap to a 2027 long weekend:
      </Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs, marginTop: space.xs }}>
        {upcomingWindows.map((w) => {
          const shortTitle = w.title
            .replace(' Extended Break', '')
            .replace(' Mega Break', '')
            .replace(' Break', '')
            .replace(' Monsoon', '')
            .replace(' Weekend', '');
          return (
            <Pill
              key={w.id}
              small
              active={newStart === w.startDate}
              label={`${shortDate(w.startDate).slice(5)} · ${shortTitle} (${w.daysOff}d)`}
              onPress={() => {
                tap();
                setNewStart(w.startDate);
              }}
            />
          );
        })}
      </ScrollView>

      <Txt v="small" color={colors.textDim} style={{ marginTop: space.xs }}>
        New range: {dateRange(newStart, addDays(newStart, trip.days.length - 1))} ({trip.days.length} days)
      </Txt>

      <Button label="Shift all dates here" icon="calendar" onPress={applyNewDate} style={{ marginTop: space.md }} />
      <Button kind="ghost" label="Clone as editable copy" icon="copy-outline" onPress={duplicateTrip} style={{ marginTop: space.sm }} />
      {hasOverride && (
        <Button kind="ghost" label="Clear schedule override" icon="refresh-outline" onPress={restoreOriginal} style={{ marginTop: space.sm }} />
      )}
    </Sheet>
  );
}
