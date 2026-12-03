import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Share, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Avatar, Button, Card, Empty, Icon, Pill, Row, Sheet, Txt, type IconName } from '@/components/ui';
import { success, tap } from '@/lib/haptics';
import { newNoteId, noteMarkId, resolveNotes, type AccountNote, type NoteCategory, type NoteScope } from '@/lib/notes';
import { normalizeUrl } from '@/lib/shopping';
import { shortDate } from '@/lib/time';
import { travelerName, useMe } from '@/lib/trip';
import { useLedger } from '@/store/ledger';
import { useTrip } from '@/store/trips';
import { colors, radius, space } from '@/theme';

const CATS: { key: NoteCategory; label: string; icon: IconName; color: string }[] = [
  { key: 'general', label: 'General', icon: 'document-text', color: colors.gold },
  { key: 'shopping', label: 'Shopping', icon: 'bag-handle', color: colors.violet },
  { key: 'food', label: 'Food & cafes', icon: 'restaurant', color: colors.emerald },
  { key: 'transport', label: 'Cabs & transit', icon: 'car', color: colors.sky },
  { key: 'docs', label: 'Tickets & docs', icon: 'id-card', color: colors.rose },
];

interface Draft {
  id?: string;
  title: string;
  text: string;
  url: string;
  category: NoteCategory;
  dayIndex?: number;
  scope: NoteScope;
  authorId: string;
}

export default function NotesScreen() {
  const { id, title: preTitle, day: preDay, cat: preCat, url: preUrl } = useLocalSearchParams<{
    id: string;
    title?: string;
    day?: string;
    cat?: string;
    url?: string;
  }>();
  const trip = useTrip(id)!;
  const me = useMe(trip);
  const marks = useLedger((s) => s.checklist);
  const put = useLedger((s) => s.put);
  const remove = useLedger((s) => s.remove);

  const [tab, setTab] = useState<'all' | 'mine' | 'private'>('all');
  const [catFilter, setCatFilter] = useState<NoteCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(() => {
    if (!preTitle && !preUrl) return null;
    const validCat = CATS.some((c) => c.key === preCat) ? (preCat as NoteCategory) : 'general';
    const parsedDay = preDay != null && !Number.isNaN(Number(preDay)) ? Number(preDay) : undefined;
    return {
      title: preTitle ?? '',
      text: '',
      url: preUrl ?? '',
      category: validCat,
      dayIndex: parsedDay,
      scope: 'family',
      authorId: me?.id ?? trip.travelers[0]?.id ?? '',
    };
  });

  const notes = useMemo(() => resolveNotes(trip, marks, me?.id), [trip, marks, me?.id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (tab === 'mine' && n.authorId !== me?.id) return false;
      if (tab === 'private' && n.scope !== 'private') return false;
      if (catFilter !== 'all' && n.category !== catFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.text.toLowerCase().includes(q) ||
        (n.url ?? '').toLowerCase().includes(q) ||
        travelerName(trip, n.authorId).toLowerCase().includes(q)
      );
    });
  }, [notes, tab, catFilter, query, me?.id, trip]);

  const myCount = notes.filter((n) => n.authorId === me?.id).length;
  const privateCount = notes.filter((n) => n.scope === 'private').length;

  const openNew = () => {
    tap();
    setDraft({
      title: '',
      text: '',
      url: '',
      category: catFilter === 'all' ? 'general' : catFilter,
      dayIndex: undefined,
      scope: tab === 'private' ? 'private' : 'family',
      authorId: me?.id ?? trip.travelers[0]?.id ?? '',
    });
  };

  const openEdit = (n: AccountNote) => {
    tap();
    setDraft({
      id: n.id,
      title: n.title,
      text: n.text,
      url: n.url ?? '',
      category: n.category,
      dayIndex: n.dayIndex,
      scope: n.scope,
      authorId: n.authorId,
    });
  };

  const saveDraft = () => {
    if (!draft) return;
    const noteId = draft.id ?? newNoteId();
    const markId = noteMarkId(trip.id, noteId);
    put('checklist', {
      id: markId,
      tripId: trip.id,
      itemId: `note:${noteId}`,
      travelerId: draft.scope === 'private' ? draft.authorId : '',
      done: true,
      title: draft.title.trim() || 'Saved note',
      note: draft.text.trim() || undefined,
      url: normalizeUrl(draft.url),
      category: draft.category,
      dayIndex: draft.dayIndex,
      scope: draft.scope,
      updatedBy: draft.authorId,
    });
    success();
    setDraft(null);
  };

  const deleteNote = (noteId: string) => {
    const markId = noteMarkId(trip.id, noteId);
    Alert.alert('Delete note?', 'This removes it from synced trip notes.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          remove('checklist', markId);
          setDraft(null);
        },
      },
    ]);
  };

  return (
    <Screen
      title="Notes & links"
      subtitle={`${notes.length} saved · synced across phones`}
      right={<Pill small icon="add" label="New note" active onPress={openNew} />}>
      <Card style={{ backgroundColor: colors.surface2 }}>
        <Row gap={space.sm}>
          <Icon name="person-circle" color={colors.gold} size={20} />
          <Txt v="small" color={colors.textDim} style={{ flex: 1 }}>
            Signed in as <Txt v="small" color={colors.gold} style={{ fontWeight: '700' }}>{me?.shortName ?? 'Traveler'}</Txt>. Save YouTube vlogs, restaurant pins, or shopping links either for everyone or privately on your account.
          </Txt>
        </Row>
      </Card>

      <Row style={{ marginTop: space.md, backgroundColor: colors.surface, borderRadius: radius.pill, padding: 4 }} gap={4}>
        {(
          [
            ['all', `Everyone · ${notes.length}`],
            ['mine', `${me?.shortName ?? 'Mine'} · ${myCount}`],
            ['private', `Private · ${privateCount}`],
          ] as const
        ).map(([k, label]) => (
          <Pressable
            key={k}
            onPress={() => {
              tap();
              setTab(k);
            }}
            style={{ flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center', backgroundColor: tab === k ? colors.gold : 'transparent' }}>
            <Txt v="small" style={{ fontWeight: '700', fontSize: 12 }} color={tab === k ? colors.bg : colors.textDim}>
              {label}
            </Txt>
          </Pressable>
        ))}
      </Row>

      <Row style={{ marginTop: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md }}>
        <Icon name="search" size={16} color={colors.textMute} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search notes, links, shops, people…"
          placeholderTextColor={colors.textMute}
          style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 10, paddingHorizontal: space.sm }}
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <Icon name="close-circle" size={16} color={colors.textMute} />
          </Pressable>
        )}
      </Row>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, marginTop: space.md, marginBottom: space.md }}>
        <Pill small label="All topics" active={catFilter === 'all'} onPress={() => setCatFilter('all')} />
        {CATS.map((c) => (
          <Pill key={c.key} small icon={c.icon} label={c.label} color={c.color} active={catFilter === c.key} onPress={() => setCatFilter(c.key)} />
        ))}
      </ScrollView>

      {filtered.length === 0 ? (
        <Empty
          icon="bookmarks-outline"
          title="No saved notes yet"
          body="Tap “New note” to pin a Google Maps spot, vlog link, shop reminder, or personal checklist note to your account."
        />
      ) : (
        filtered.map((n) => {
          const author = trip.travelers.find((t) => t.id === n.authorId);
          const cat = CATS.find((c) => c.key === n.category) ?? CATS[0];
          const day = n.dayIndex != null ? trip.days.find((d) => d.index === n.dayIndex) : undefined;
          return (
            <Card key={n.id} style={{ marginBottom: space.sm, borderColor: n.scope === 'private' ? colors.gold : colors.border }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <Row style={{ flex: 1 }} gap={space.sm}>
                  {author && <Avatar t={author} size={28} />}
                  <View style={{ flex: 1 }}>
                    <Txt v="h3">{n.title}</Txt>
                    <Txt v="small" color={colors.textMute} style={{ fontSize: 11 }}>
                      {author?.shortName ?? 'Traveler'}
                      {day ? ` · Day ${day.index} (${shortDate(day.date)})` : ''}
                    </Txt>
                  </View>
                </Row>
                <Row gap={6}>
                  {n.scope === 'private' ? (
                    <Pill small icon="lock-closed" label="Private" color={colors.gold} />
                  ) : (
                    <Pill small icon={cat.icon} label={cat.label} color={cat.color} />
                  )}
                </Row>
              </Row>

              {n.text ? (
                <Txt v="body" color={colors.textDim} style={{ marginTop: space.sm }} selectable>
                  {n.text}
                </Txt>
              ) : null}

              <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                {n.url && (
                  <Pill
                    small
                    icon="open-outline"
                    label={n.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] || 'Open link'}
                    color={colors.sky}
                    onPress={() => void Linking.openURL(normalizeUrl(n.url) ?? n.url!)}
                  />
                )}
                <Pill
                  small
                  icon="share-outline"
                  label="Share"
                  onPress={() => void Share.share({ message: `📝 *${n.title}*${n.text ? `\n${n.text}` : ''}${n.url ? `\n🔗 ${n.url}` : ''}` })}
                />
                <Pill small icon="create-outline" label="Edit" onPress={() => openEdit(n)} />
              </Row>
            </Card>
          );
        })
      )}

      <Sheet visible={Boolean(draft)} onClose={() => setDraft(null)} title={draft?.id ? 'Edit note' : 'New note or link'}>
        {draft && (
          <View style={{ gap: space.md }}>
            <Row style={{ backgroundColor: colors.surface, borderRadius: radius.pill, padding: 4 }} gap={4}>
              {(
                [
                  ['family', 'people', 'Share with family'],
                  ['private', 'lock-closed', `Private (${me?.shortName ?? 'Me'})`],
                ] as const
              ).map(([sc, icon, label]) => (
                <Pressable
                  key={sc}
                  onPress={() => setDraft((d) => (d ? { ...d, scope: sc } : d))}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 8,
                    borderRadius: radius.pill,
                    backgroundColor: draft.scope === sc ? colors.gold : 'transparent',
                  }}>
                  <Icon name={icon} size={14} color={draft.scope === sc ? colors.bg : colors.textDim} />
                  <Txt v="small" style={{ fontWeight: '700' }} color={draft.scope === sc ? colors.bg : colors.textDim}>
                    {label}
                  </Txt>
                </Pressable>
              ))}
            </Row>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Title
              </Txt>
              <TextInput
                value={draft.title}
                onChangeText={(v) => setDraft((d) => (d ? { ...d, title: v } : d))}
                placeholder="e.g. Lululemon-style shop on Lương Văn Can"
                placeholderTextColor={colors.textMute}
                style={{ color: colors.text, fontSize: 16, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Link (Google Maps / YouTube / Store URL)
              </Txt>
              <TextInput
                value={draft.url}
                onChangeText={(v) => setDraft((d) => (d ? { ...d, url: v } : d))}
                placeholder="https://..."
                placeholderTextColor={colors.textMute}
                autoCapitalize="none"
                keyboardType="url"
                style={{ color: colors.sky, fontSize: 14, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Notes / Prices / Reminders
              </Txt>
              <TextInput
                value={draft.text}
                onChangeText={(v) => setDraft((d) => (d ? { ...d, text: v } : d))}
                placeholder="Write prices, timings, what to buy, or instructions…"
                placeholderTextColor={colors.textMute}
                multiline
                numberOfLines={3}
                style={{ color: colors.text, fontSize: 15, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong, minHeight: 72, textAlignVertical: 'top' }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Topic
              </Txt>
              <Row style={{ flexWrap: 'wrap' }}>
                {CATS.map((c) => (
                  <Pill
                    key={c.key}
                    small
                    icon={c.icon}
                    label={c.label}
                    color={c.color}
                    active={draft.category === c.key}
                    onPress={() => setDraft((d) => (d ? { ...d, category: c.key } : d))}
                  />
                ))}
              </Row>
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Link to a day (optional)
              </Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                <Pill small label="General" active={draft.dayIndex == null} onPress={() => setDraft((d) => (d ? { ...d, dayIndex: undefined } : d))} />
                {trip.days.map((day) => (
                  <Pill
                    key={day.index}
                    small
                    label={`Day ${day.index}`}
                    active={draft.dayIndex === day.index}
                    onPress={() => setDraft((d) => (d ? { ...d, dayIndex: day.index } : d))}
                  />
                ))}
              </ScrollView>
            </View>

            <Button
              label={draft.id ? 'Save changes' : 'Save note'}
              icon="checkmark"
              disabled={!draft.title.trim() && !draft.text.trim() && !draft.url.trim()}
              onPress={saveDraft}
            />
            {draft.id && <Button kind="ghost" label="Delete note" icon="trash-outline" onPress={() => deleteNote(draft.id!)} />}
          </View>
        )}
      </Sheet>
    </Screen>
  );
}
