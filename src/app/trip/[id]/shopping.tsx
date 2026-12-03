import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Avatar, Button, Card, Empty, Icon, Pill, Row, SectionTitle, Sheet, StatusBadge, Txt, type IconName } from '@/components/ui';
import { success, tap } from '@/lib/haptics';
import {
  newCustomShopId,
  normalizeUrl,
  resolveShopping,
  shopCustomMarkId,
  shopNoteMarkId,
  shopWantMarkId,
  type ResolvedShopItem,
} from '@/lib/shopping';
import { openNavigation, shopKey, travelerName, useMe } from '@/lib/trip';
import { useLedger } from '@/store/ledger';
import { useTrip } from '@/store/trips';
import { colors, font, radius, space } from '@/theme';
import type { ShopCategory, ShopItem, ShopRule } from '@/types/trip';

const CATEGORIES: { key: ShopCategory; title: string; icon: IconName; color: string }[] = [
  { key: 'coffee', title: 'Coffee & brewing', icon: 'cafe', color: colors.gold },
  { key: 'food', title: 'Snacks, cashews & chocolate', icon: 'nutrition', color: colors.emerald },
  { key: 'clothing', title: 'Activewear, linen & tailoring', icon: 'shirt', color: colors.violet },
  { key: 'fashion', title: 'Shoes, bags & outdoor gear', icon: 'footsteps', color: colors.violet },
  { key: 'decor', title: 'Home, lanterns & lacquer', icon: 'color-palette', color: colors.sky },
  { key: 'gifts', title: 'Watches, silver & keepsakes', icon: 'gift', color: colors.rose },
  { key: 'beauty', title: 'Beauty & care', icon: 'flower', color: colors.emerald },
  { key: 'electronics', title: 'Electronics & cables', icon: 'hardware-chip', color: colors.sky },
];

const RULE_STYLE: Record<ShopRule['kind'], { icon: IconName; color: string; label: string }> = {
  avoid: { icon: 'ban', color: colors.rose, label: 'Avoid' },
  bargain: { icon: 'pricetag', color: colors.gold, label: 'Bargaining' },
  tip: { icon: 'bulb', color: colors.sky, label: 'Tip' },
};

const VERDICT_META: Record<NonNullable<ShopItem['verdict']>, { label: string; color: string; soft: string }> = {
  must: { label: 'Must buy', color: colors.emerald, soft: colors.emeraldSoft },
  deal: { label: 'If deal', color: colors.gold, soft: colors.goldSoft },
  skip: { label: 'Skip / Trap', color: colors.rose, soft: colors.roseSoft },
};

type ViewFilter = 'all' | 'mine' | 'must' | 'picked' | 'skip';

interface CustomDraft {
  id?: string;
  title: string;
  titleLocal: string;
  category: ShopCategory;
  verdict: NonNullable<ShopItem['verdict']>;
  price: string;
  city: string;
  place: string;
  dayIndex?: number;
  url: string;
  why: string;
  veg: boolean;
  fragile: boolean;
  forTravelerIds: string[];
}

interface NoteDraft {
  item: ResolvedShopItem;
  note: string;
  url: string;
  want: boolean;
}

export default function Shopping() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id)!;
  const me = useMe(trip);
  const marks = useLedger((s) => s.checklist);
  const put = useLedger((s) => s.put);
  const remove = useLedger((s) => s.remove);
  const guide = trip.shopping;

  const [city, setCity] = useState('All');
  const [view, setView] = useState<ViewFilter>('all');
  const [query, setQuery] = useState('');
  const [calcOpen, setCalcOpen] = useState(false);
  const [quoteText, setQuoteText] = useState('1000000');
  const [customDraft, setCustomDraft] = useState<CustomDraft | null>(null);
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null);

  const items = useMemo(() => resolveShopping(trip, marks), [trip, marks]);
  const cities = useMemo(
    () => ['All', ...new Set(items.flatMap((i) => i.spots.map((s) => s.city)).filter((c) => c && c !== 'Any'))],
    [items],
  );

  // Checked-bag allowance on flight home
  const homeKg = useMemo(() => {
    const last = trip.flights.filter((f) => f.depart.startsWith(trip.endDate));
    return last.length ? { kg: Math.min(...last.map((f) => f.checkinKg)), flight: last[last.length - 1].flightNo } : undefined;
  }, [trip]);

  const myId = me?.id ?? '';
  const myCount = useMemo(
    () => items.filter((i) => i.wantedBy.includes(myId) || i.createdBy === myId || i.travelerNotes.some((n) => n.travelerId === myId)).length,
    [items, myId],
  );
  const doneCount = items.filter((i) => i.picked).length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (city !== 'All' && !i.spots.some((s) => s.city === city || s.city === 'Any')) return false;
      if (view === 'mine' && !i.wantedBy.includes(myId) && i.createdBy !== myId && !i.travelerNotes.some((n) => n.travelerId === myId)) return false;
      if (view === 'must' && i.verdict === 'skip') return false;
      if (view === 'picked' && !i.picked) return false;
      if (view === 'skip' && i.verdict !== 'skip') return false;
      if (!q) return true;
      const hay = [
        i.title,
        i.titleLocal,
        i.why,
        i.price,
        i.tip,
        i.hours,
        ...i.spots.map((s) => `${s.city} ${s.place} ${s.note ?? ''}`),
        ...i.travelerNotes.map((n) => `${travelerName(trip, n.travelerId)} ${n.note}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, city, view, query, myId, trip]);

  // Quote math for quick bargain & 6.8% VAT helper (for VND or trip currency)
  const quoteNum = Number(quoteText.replace(/[^\d]/g, '')) || 0;
  const isVnd = trip.currency.code === 'VND';
  const cardRate = isVnd ? 0.00355 : trip.currency.inrPerUnit;
  const cashRate = isVnd ? 0.003856 : trip.currency.inrPerUnit;
  const hanoiOffer = Math.round(quoteNum * 0.7);
  const marketOffer = Math.round(quoteNum * 0.5);
  const vatEligible = isVnd && quoteNum >= 2000000;
  const vatRefund = vatEligible ? Math.round(quoteNum * 0.068) : 0;

  const togglePicked = (i: ResolvedShopItem) => {
    tap();
    put('checklist', { id: shopKey(trip.id, i.id), tripId: trip.id, itemId: `shop:${i.id}`, travelerId: '', done: !i.picked, updatedBy: me?.id });
  };

  const toggleWant = (i: ResolvedShopItem) => {
    if (!me) return;
    tap();
    const wanted = i.wantedBy.includes(me.id);
    put('checklist', {
      id: shopWantMarkId(trip.id, i.id, me.id),
      tripId: trip.id,
      itemId: `shopwant:${i.id}`,
      travelerId: me.id,
      done: !wanted,
      updatedBy: me.id,
    });
  };

  const openNoteEditor = (i: ResolvedShopItem) => {
    if (!me) return;
    tap();
    const existing = i.travelerNotes.find((n) => n.travelerId === me.id);
    setNoteDraft({
      item: i,
      note: existing?.note ?? '',
      url: existing?.url ?? '',
      want: i.wantedBy.includes(me.id),
    });
  };

  const saveItemNote = () => {
    if (!noteDraft || !me) return;
    const { item, note, url, want } = noteDraft;
    const noteId = shopNoteMarkId(trip.id, item.id, me.id);
    const cleanNote = note.trim();
    const cleanUrl = normalizeUrl(url);
    if (!cleanNote && !cleanUrl) {
      if (marks[noteId]) remove('checklist', noteId);
    } else {
      put('checklist', {
        id: noteId,
        tripId: trip.id,
        itemId: `shopnote:${item.id}`,
        travelerId: me.id,
        done: true,
        note: cleanNote || undefined,
        url: cleanUrl,
        updatedBy: me.id,
      });
    }
    const currentlyWanted = item.wantedBy.includes(me.id);
    if (want !== currentlyWanted) {
      put('checklist', {
        id: shopWantMarkId(trip.id, item.id, me.id),
        tripId: trip.id,
        itemId: `shopwant:${item.id}`,
        travelerId: me.id,
        done: want,
        updatedBy: me.id,
      });
    }
    success();
    setNoteDraft(null);
  };

  const openAddCustom = () => {
    tap();
    setCustomDraft({
      title: '',
      titleLocal: '',
      category: 'gifts',
      verdict: 'must',
      price: '',
      city: city === 'All' ? 'Hanoi' : city,
      place: '',
      dayIndex: undefined,
      url: '',
      why: '',
      veg: true,
      fragile: false,
      forTravelerIds: me ? [me.id] : [],
    });
  };

  const openEditCustom = (i: ResolvedShopItem) => {
    tap();
    const sp = i.spots[0];
    setCustomDraft({
      id: i.id,
      title: i.title,
      titleLocal: i.titleLocal ?? '',
      category: i.category,
      verdict: i.verdict ?? 'must',
      price: i.price ?? '',
      city: sp?.city && sp.city !== 'Any' ? sp.city : '',
      place: sp?.place ?? '',
      dayIndex: sp?.dayIndex,
      url: i.url ?? '',
      why: i.why,
      veg: Boolean(i.veg),
      fragile: Boolean(i.fragile),
      forTravelerIds: i.wantedBy,
    });
  };

  const saveCustomItem = () => {
    if (!customDraft || !customDraft.title.trim()) return;
    const itemId = customDraft.id ?? newCustomShopId();
    put('checklist', {
      id: shopCustomMarkId(trip.id, itemId),
      tripId: trip.id,
      itemId: `shopcustom:${itemId}`,
      travelerId: '',
      done: true,
      title: customDraft.title.trim(),
      titleLocal: customDraft.titleLocal.trim() || undefined,
      category: customDraft.category,
      verdict: customDraft.verdict,
      price: customDraft.price.trim() || undefined,
      city: customDraft.city.trim() || 'Any',
      place: customDraft.place.trim() || 'Custom shop',
      dayIndex: customDraft.dayIndex,
      url: normalizeUrl(customDraft.url),
      why: customDraft.why.trim() || 'Added to custom family shopping list',
      veg: customDraft.veg || undefined,
      fragile: customDraft.fragile || undefined,
      forTravelerIds: customDraft.forTravelerIds,
      updatedBy: me?.id,
    });
    success();
    setCustomDraft(null);
  };

  const deleteCustomItem = (itemId: string) => {
    Alert.alert('Remove item?', 'Removes this custom shopping item on every synced phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          remove('checklist', shopCustomMarkId(trip.id, itemId));
          setCustomDraft(null);
        },
      },
    ]);
  };

  return (
    <Screen
      title="Shopping guide"
      subtitle={`${items.length} items · ${doneCount} picked up`}
      right={<Pill small icon="add" label="Add item" active onPress={openAddCustom} />}>
      {(guide?.intro || homeKg) && (
        <Card style={{ backgroundColor: colors.surface2 }}>
          {guide?.intro && (
            <Txt v="small" color={colors.textDim}>
              {guide.intro}
            </Txt>
          )}
          {homeKg && (
            <Row style={{ marginTop: guide?.intro ? space.md : 0, alignItems: 'flex-start' }}>
              <Icon name="briefcase" size={18} color={colors.sky} />
              <Txt v="small" color={colors.sky} style={{ flex: 1 }}>
                Checked bag on {homeKg.flight} home: {homeKg.kg} kg each (+ 7 kg combined cabin). Weigh before shopping.
              </Txt>
            </Row>
          )}
        </Card>
      )}

      {/* Collapsible Bargain, Quick Phone Math & 6.8% VAT Helper */}
      <Card style={{ marginTop: space.md, padding: space.md, borderColor: calcOpen ? colors.gold : colors.border }}>
        <Pressable onPress={() => { tap(); setCalcOpen((o) => !o); }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={space.sm}>
              <Icon name="calculator" color={colors.gold} size={18} />
              <View>
                <Txt v="h3">Bargain & VAT quick helper</Txt>
                <Txt v="small" color={colors.textDim} style={{ fontSize: 11 }}>
                  {isVnd ? 'Phone math: drop 3 zeros × 3.6 · Hanoi 20–35% off' : `Tap to convert & calculate counter-offers`}
                </Txt>
              </View>
            </Row>
            <Icon name={calcOpen ? 'chevron-up' : 'chevron-down'} color={colors.textDim} />
          </Row>
        </Pressable>

        {calcOpen && (
          <View style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderColor: colors.border, gap: space.md }}>
            <View>
              <Txt v="tiny" color={colors.textDim}>
                Seller quotes ({trip.currency.code})
              </Txt>
              <Row style={{ marginTop: 6, backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md }}>
                <Txt v="h3" color={colors.gold}>
                  {trip.currency.symbol}
                </Txt>
                <TextInput
                  value={quoteText}
                  onChangeText={setQuoteText}
                  keyboardType="numeric"
                  style={[{ flex: 1, color: colors.text, fontSize: 20, fontWeight: '700', paddingVertical: 8, paddingHorizontal: space.sm }, font.mono]}
                />
                <Txt v="small" color={colors.textDim}>
                  ≈ ₹{Math.round(quoteNum * cardRate).toLocaleString('en-IN')} card{isVnd ? ` / ₹${Math.round(quoteNum * cashRate).toLocaleString('en-IN')} cash` : ''}
                </Txt>
              </Row>
              {isVnd && (
                <Row style={{ flexWrap: 'wrap', marginTop: space.sm }}>
                  {[100000, 350000, 600000, 1000000, 1800000, 3600000].map((v) => (
                    <Pill key={v} small label={v >= 1000000 ? `${v / 1000000}M` : `${v / 1000}k`} active={quoteNum === v} onPress={() => setQuoteText(String(v))} />
                  ))}
                </Row>
              )}
            </View>

            <Row gap={space.sm}>
              <View style={{ flex: 1, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.emeraldSoft }}>
                <Txt v="tiny" color={colors.emerald}>
                  Hanoi polite (30% off)
                </Txt>
                <Txt v="h3" color={colors.emerald} style={font.mono}>
                  {trip.currency.symbol}{hanoiOffer.toLocaleString()}
                </Txt>
                <Txt v="small" color={colors.textDim} style={{ fontSize: 11 }}>
                  ≈ ₹{Math.round(hanoiOffer * cardRate).toLocaleString('en-IN')}
                </Txt>
              </View>
              <View style={{ flex: 1, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.goldSoft }}>
                <Txt v="tiny" color={colors.gold}>
                  Open market (50% off)
                </Txt>
                <Txt v="h3" color={colors.gold} style={font.mono}>
                  {trip.currency.symbol}{marketOffer.toLocaleString()}
                </Txt>
                <Txt v="small" color={colors.textDim} style={{ fontSize: 11 }}>
                  ≈ ₹{Math.round(marketOffer * cardRate).toLocaleString('en-IN')}
                </Txt>
              </View>
            </Row>

            {isVnd && (
              <View style={{ padding: space.sm, borderRadius: radius.md, backgroundColor: vatEligible ? colors.skySoft : colors.surface2 }}>
                <Txt v="small" color={vatEligible ? colors.sky : colors.textDim}>
                  {vatEligible
                    ? `✓ Eligible for ~6.8% VAT refund: ≈ ${trip.currency.symbol}${vatRefund.toLocaleString()} (₹${Math.round(vatRefund * cardRate).toLocaleString('en-IN')}) back at Noi Bai T2`
                    : 'VAT refund threshold: ≥ ₫2,000,000 on one receipt with passport + VAT declaration form.'}
                </Txt>
              </View>
            )}
          </View>
        )}
      </Card>

      {/* Search & Account Filters */}
      <Row style={{ marginTop: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md }}>
        <Icon name="search" size={16} color={colors.textMute} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search items, markets, prices, notes…"
          placeholderTextColor={colors.textMute}
          style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 10, paddingHorizontal: space.sm }}
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <Icon name="close-circle" size={16} color={colors.textMute} />
          </Pressable>
        )}
      </Row>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, marginTop: space.md }}>
        {(
          [
            ['all', `All · ${items.length}`],
            ['mine', `My picks (${me?.shortName ?? 'Me'}) · ${myCount}`],
            ['must', 'Recommended'],
            ['picked', `Picked up · ${doneCount}`],
            ['skip', 'Skip / Traps'],
          ] as [ViewFilter, string][]
        ).map(([k, label]) => (
          <Pill key={k} small label={label} color={k === 'skip' ? colors.rose : colors.gold} active={view === k} onPress={() => setView(k)} />
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, marginTop: space.sm }}>
        {cities.map((c) => (
          <Pill key={c} small label={c === 'All' ? 'All cities' : c} color={colors.sky} active={city === c} onPress={() => setCity(c)} />
        ))}
      </ScrollView>

      {visible.length === 0 && (
        <Empty
          icon="bag-handle-outline"
          title="No matching items"
          body={view === 'mine' ? 'Tap “Want” or “Note / Link” on any item, or add your own custom find with “+ Add item”.' : 'Try clearing your search or switching city filters.'}
        />
      )}

      {CATEGORIES.map((cat) => {
        const list = visible.filter((i) => i.category === cat.key);
        if (!list.length) return null;
        return (
          <View key={cat.key}>
            <SectionTitle title={cat.title} />
            {list.map((i) => {
              const got = i.picked;
              const wantedByMe = Boolean(me && i.wantedBy.includes(me.id));
              const spots = i.spots.filter((s) => (city === 'All' ? true : s.city === city || s.city === 'Any'));
              const vMeta = i.verdict ? VERDICT_META[i.verdict] : undefined;
              const creator = i.createdBy ? trip.travelers.find((t) => t.id === i.createdBy) : undefined;
              return (
                <Card
                  key={i.id}
                  style={{
                    marginBottom: space.sm,
                    borderColor: got ? colors.emerald : i.verdict === 'skip' ? colors.rose : i.custom ? colors.violet : colors.border,
                  }}>
                  <Row style={{ alignItems: 'flex-start' }}>
                    <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: got ? colors.emeraldSoft : colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={got ? 'checkmark' : cat.icon} color={got ? colors.emerald : cat.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Row gap={6} style={{ flexWrap: 'wrap' }}>
                        <Txt v="h3" style={{ flexShrink: 1 }}>
                          {i.title}
                        </Txt>
                        {vMeta && (
                          <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: vMeta.soft }}>
                            <Txt v="tiny" color={vMeta.color} style={{ fontSize: 9 }}>
                              {vMeta.label}
                            </Txt>
                          </View>
                        )}
                        {i.custom && (
                          <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: colors.violetSoft }}>
                            <Txt v="tiny" color={colors.violet} style={{ fontSize: 9 }}>
                              {creator ? `By ${creator.shortName}` : 'Custom'}
                            </Txt>
                          </View>
                        )}
                        {!i.custom && <StatusBadge status={i.status} />}
                      </Row>
                      {i.titleLocal && (
                        <Txt v="small" color={colors.textDim}>
                          {i.titleLocal}
                        </Txt>
                      )}
                    </View>
                  </Row>

                  <Txt v="small" color={colors.textDim} style={{ marginTop: space.sm }}>
                    {i.why}
                  </Txt>

                  {i.price && (
                    <Txt v="small" color={colors.gold} style={{ marginTop: 4, fontWeight: '700' }}>
                      {i.price}
                    </Txt>
                  )}

                  {i.hours && (
                    <Row style={{ marginTop: 6, alignItems: 'center' }} gap={6}>
                      <Icon name="time-outline" size={14} color={i.hours.includes('CLOSES') ? colors.rose : colors.sky} />
                      <Txt v="small" color={i.hours.includes('CLOSES') ? colors.rose : colors.sky} style={{ flex: 1, fontWeight: i.hours.includes('CLOSES') ? '700' : '500' }}>
                        {i.hours}
                      </Txt>
                    </Row>
                  )}

                  {i.tip && (
                    <Row style={{ marginTop: space.sm, alignItems: 'flex-start' }} gap={6}>
                      <Icon name="bulb" size={14} color={colors.gold} />
                      <Txt v="small" style={{ flex: 1 }}>
                        {i.tip}
                      </Txt>
                    </Row>
                  )}

                  {i.url && (
                    <Row style={{ marginTop: space.sm }}>
                      <Pill small icon="open-outline" label="Open item link" color={colors.sky} onPress={() => void Linking.openURL(i.url!)} />
                    </Row>
                  )}

                  {spots.map((s, k) => (
                    <Row key={k} style={{ marginTop: space.sm, alignItems: 'flex-start' }} gap={6}>
                      <Icon name="location" size={14} color={colors.sky} />
                      <View style={{ flex: 1 }}>
                        <Txt v="small">
                          {s.city === 'Any' ? 'Any city' : s.city}
                          {s.dayIndex ? ` · Day ${s.dayIndex}` : ''}: {s.place}
                        </Txt>
                        {s.note && (
                          <Txt v="small" color={colors.textMute}>
                            {s.note}
                          </Txt>
                        )}
                      </View>
                      {s.city !== 'Any' && (
                        <Pill small icon="navigate" label="Map" onPress={() => void openNavigation({ address: `${s.place.split(',')[0]}, ${s.city}, ${trip.country}` })} />
                      )}
                    </Row>
                  ))}

                  {/* Wanted by travelers */}
                  {i.wantedBy.length > 0 && (
                    <Row style={{ marginTop: space.sm, flexWrap: 'wrap' }} gap={6}>
                      <Txt v="small" color={colors.textMute} style={{ fontSize: 11 }}>
                        Wanted by:
                      </Txt>
                      {i.wantedBy.map((tid) => {
                        const tr = trip.travelers.find((x) => x.id === tid);
                        if (!tr) return null;
                        return (
                          <Row key={tid} gap={4} style={{ paddingRight: 6, borderRadius: radius.pill, backgroundColor: colors.surface2 }}>
                            <Avatar t={tr} size={18} />
                            <Txt v="small" style={{ fontSize: 11 }}>
                              {tr.shortName}
                            </Txt>
                          </Row>
                        );
                      })}
                    </Row>
                  )}

                  {/* Per-account notes & links saved on this item */}
                  {i.travelerNotes.length > 0 && (
                    <View style={{ marginTop: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderColor: colors.border, gap: 6 }}>
                      {i.travelerNotes.map((tn) => {
                        const author = trip.travelers.find((t) => t.id === tn.travelerId);
                        return (
                          <Row key={tn.markId} style={{ alignItems: 'flex-start' }} gap={6}>
                            {author && <Avatar t={author} size={20} />}
                            <View style={{ flex: 1 }}>
                              <Txt v="small" style={{ fontWeight: '700', fontSize: 11 }} color={colors.gold}>
                                {author?.shortName ?? tn.travelerId}’s note
                              </Txt>
                              {tn.note ? (
                                <Txt v="small" color={colors.textDim}>
                                  {tn.note}
                                </Txt>
                              ) : null}
                              {tn.url ? (
                                <Pressable onPress={() => void Linking.openURL(tn.url!)} style={{ marginTop: 2 }}>
                                  <Txt v="small" color={colors.sky} style={{ textDecorationLine: 'underline' }}>
                                    🔗 {tn.url}
                                  </Txt>
                                </Pressable>
                              ) : null}
                            </View>
                          </Row>
                        );
                      })}
                    </View>
                  )}

                  <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                    {i.veg && <Pill small icon="leaf" label="Veg-safe" color={colors.emerald} />}
                    {i.fragile && <Pill small icon="alert-circle" label="Fragile" color={colors.rose} />}
                    {i.verdict !== 'skip' && (
                      <>
                        <Pill
                          small
                          active={wantedByMe}
                          color={colors.violet}
                          icon={wantedByMe ? 'heart' : 'heart-outline'}
                          label={wantedByMe ? 'In my list' : 'Want'}
                          onPress={() => toggleWant(i)}
                        />
                        <Pill
                          small
                          active={got}
                          color={colors.emerald}
                          icon={got ? 'checkmark-circle' : 'ellipse-outline'}
                          label={got ? 'Picked up' : 'Mark picked up'}
                          onPress={() => togglePicked(i)}
                        />
                      </>
                    )}
                    <Pill
                      small
                      icon="create-outline"
                      color={colors.gold}
                      label={i.travelerNotes.some((n) => n.travelerId === myId) ? 'Edit my note' : 'Note / Link'}
                      onPress={() => openNoteEditor(i)}
                    />
                    {i.titleLocal && (
                      <Pill
                        small
                        icon="storefront"
                        label="Show shopkeeper"
                        color={colors.sky}
                        onPress={() => router.push({ pathname: '/trip/[id]/card', params: { id: trip.id, local: i.titleLocal!, english: i.title } })}
                      />
                    )}
                    {i.verdict !== 'skip' && (
                      <Pill small icon="wallet" label="Log spend" onPress={() => router.push({ pathname: '/trip/[id]/expense', params: { id: trip.id, title: i.title, cat: 'shopping' } })} />
                    )}
                    {i.custom && <Pill small icon="options-outline" label="Edit item" onPress={() => openEditCustom(i)} />}
                  </Row>
                </Card>
              );
            })}
          </View>
        );
      })}

      {(guide?.rules?.length ?? 0) > 0 && (
        <>
          <SectionTitle title="Good to know · Bargaining, ATMs & VAT" />
          {guide!.rules.map((r) => {
            const st = RULE_STYLE[r.kind];
            return (
              <Card key={r.id} style={{ marginBottom: space.sm }}>
                <Row style={{ alignItems: 'flex-start' }} gap={space.md}>
                  <Icon name={st.icon} size={20} color={st.color} />
                  <View style={{ flex: 1 }}>
                    <Txt v="tiny" color={st.color}>
                      {st.label}
                    </Txt>
                    <Txt v="h3">{r.title}</Txt>
                    <Txt v="small" color={colors.textDim} style={{ marginTop: 2 }}>
                      {r.text}
                    </Txt>
                  </View>
                </Row>
              </Card>
            );
          })}
        </>
      )}

      <Card onPress={() => router.push(`/trip/${trip.id}/notes`)} style={{ marginTop: space.md, backgroundColor: colors.surface2 }}>
        <Row>
          <Icon name="bookmarks" color={colors.gold} size={22} />
          <View style={{ flex: 1 }}>
            <Txt v="h3">Open Notes & Saved Links</Txt>
            <Txt v="small" color={colors.textDim}>
              Pin YouTube vlogs, maps links, or personal shopping reminders to your account
            </Txt>
          </View>
          <Icon name="chevron-forward" color={colors.textDim} size={16} />
        </Row>
      </Card>

      {/* Per-Traveler Note & Link Sheet for any Shopping Item */}
      <Sheet visible={Boolean(noteDraft)} onClose={() => setNoteDraft(null)} title={`${me?.shortName ?? 'My'} note & link`}>
        {noteDraft && (
          <View style={{ gap: space.md }}>
            <Txt v="h3" color={colors.gold}>
              {noteDraft.item.title}
            </Txt>
            <Pill
              active={noteDraft.want}
              color={colors.violet}
              icon={noteDraft.want ? 'heart' : 'heart-outline'}
              label={noteDraft.want ? `Added to ${me?.shortName ?? 'my'} picks` : `Add to ${me?.shortName ?? 'my'} picks`}
              onPress={() => setNoteDraft((d) => (d ? { ...d, want: !d.want } : d))}
            />
            <View>
              <Txt v="tiny" color={colors.textDim}>
                Personal note (visible with your name & avatar)
              </Txt>
              <TextInput
                value={noteDraft.note}
                onChangeText={(v) => setNoteDraft((d) => (d ? { ...d, note: v } : d))}
                placeholder="e.g. Look for cream color size M / Aanya wants 2 pcs…"
                placeholderTextColor={colors.textMute}
                multiline
                numberOfLines={3}
                style={{ color: colors.text, fontSize: 15, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong, minHeight: 70, textAlignVertical: 'top' }}
              />
            </View>
            <View>
              <Txt v="tiny" color={colors.textDim}>
                Reference link (Google Maps / YouTube / Store)
              </Txt>
              <TextInput
                value={noteDraft.url}
                onChangeText={(v) => setNoteDraft((d) => (d ? { ...d, url: v } : d))}
                placeholder="https://..."
                placeholderTextColor={colors.textMute}
                autoCapitalize="none"
                keyboardType="url"
                style={{ color: colors.sky, fontSize: 14, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>
            <Button label="Save to my account" icon="checkmark" onPress={saveItemNote} />
          </View>
        )}
      </Sheet>

      {/* Add / Edit Custom Shopping Item Sheet */}
      <Sheet visible={Boolean(customDraft)} onClose={() => setCustomDraft(null)} title={customDraft?.id ? 'Edit custom item' : 'Add custom shopping item'}>
        {customDraft && (
          <View style={{ gap: space.md }}>
            <View>
              <Txt v="tiny" color={colors.textDim}>
                Item name *
              </Txt>
              <TextInput
                value={customDraft.title}
                onChangeText={(v) => setCustomDraft((d) => (d ? { ...d, title: v } : d))}
                placeholder="e.g. Coconut coffee sachets / Birkenstock sandals"
                placeholderTextColor={colors.textMute}
                style={{ color: colors.text, fontSize: 16, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Local name (for showing shopkeeper, optional)
              </Txt>
              <TextInput
                value={customDraft.titleLocal}
                onChangeText={(v) => setCustomDraft((d) => (d ? { ...d, titleLocal: v } : d))}
                placeholder="e.g. Cà phê dừa"
                placeholderTextColor={colors.textMute}
                style={{ color: colors.text, fontSize: 15, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Verdict
              </Txt>
              <Row>
                {(['must', 'deal', 'skip'] as const).map((v) => (
                  <Pill
                    key={v}
                    small
                    label={VERDICT_META[v].label}
                    color={VERDICT_META[v].color}
                    active={customDraft.verdict === v}
                    onPress={() => setCustomDraft((d) => (d ? { ...d, verdict: v } : d))}
                  />
                ))}
              </Row>
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Category
              </Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                {CATEGORIES.map((c) => (
                  <Pill
                    key={c.key}
                    small
                    icon={c.icon}
                    label={c.title.split(' ')[0]}
                    color={c.color}
                    active={customDraft.category === c.key}
                    onPress={() => setCustomDraft((d) => (d ? { ...d, category: c.key } : d))}
                  />
                ))}
              </ScrollView>
            </View>

            <Row gap={space.md}>
              <View style={{ flex: 1 }}>
                <Txt v="tiny" color={colors.textDim}>
                  Target price / budget
                </Txt>
                <TextInput
                  value={customDraft.price}
                  onChangeText={(v) => setCustomDraft((d) => (d ? { ...d, price: v } : d))}
                  placeholder="₫350k–450k"
                  placeholderTextColor={colors.textMute}
                  style={{ color: colors.gold, fontSize: 15, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Txt v="tiny" color={colors.textDim}>
                  City
                </Txt>
                <TextInput
                  value={customDraft.city}
                  onChangeText={(v) => setCustomDraft((d) => (d ? { ...d, city: v } : d))}
                  placeholder="Hanoi / Da Nang"
                  placeholderTextColor={colors.textMute}
                  style={{ color: colors.text, fontSize: 15, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
                />
              </View>
            </Row>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Shop or street name
              </Txt>
              <TextInput
                value={customDraft.place}
                onChangeText={(v) => setCustomDraft((d) => (d ? { ...d, place: v } : d))}
                placeholder="e.g. Lương Văn Can / GO! Da Nang"
                placeholderTextColor={colors.textMute}
                style={{ color: colors.text, fontSize: 15, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Best day (optional)
              </Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                <Pill small label="Any day" active={customDraft.dayIndex == null} onPress={() => setCustomDraft((d) => (d ? { ...d, dayIndex: undefined } : d))} />
                {trip.days.map((day) => (
                  <Pill
                    key={day.index}
                    small
                    label={`Day ${day.index}`}
                    active={customDraft.dayIndex === day.index}
                    onPress={() => setCustomDraft((d) => (d ? { ...d, dayIndex: day.index } : d))}
                  />
                ))}
              </ScrollView>
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Reference link (URL)
              </Txt>
              <TextInput
                value={customDraft.url}
                onChangeText={(v) => setCustomDraft((d) => (d ? { ...d, url: v } : d))}
                placeholder="https://..."
                placeholderTextColor={colors.textMute}
                autoCapitalize="none"
                keyboardType="url"
                style={{ color: colors.sky, fontSize: 14, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Why buy / notes
              </Txt>
              <TextInput
                value={customDraft.why}
                onChangeText={(v) => setCustomDraft((d) => (d ? { ...d, why: v } : d))}
                placeholder="Sizing, brand tip, gift for someone…"
                placeholderTextColor={colors.textMute}
                multiline
                style={{ color: colors.text, fontSize: 15, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Who wants this?
              </Txt>
              <Row style={{ flexWrap: 'wrap' }}>
                {trip.travelers.map((t) => {
                  const on = customDraft.forTravelerIds.includes(t.id);
                  return (
                    <Pill
                      key={t.id}
                      small
                      label={t.shortName}
                      color={t.color}
                      active={on}
                      onPress={() =>
                        setCustomDraft((d) =>
                          d
                            ? {
                                ...d,
                                forTravelerIds: on ? d.forTravelerIds.filter((x) => x !== t.id) : [...d.forTravelerIds, t.id],
                              }
                            : d,
                        )
                      }
                    />
                  );
                })}
              </Row>
            </View>

            <Row>
              <Pill small icon="leaf" label="Veg-safe" color={colors.emerald} active={customDraft.veg} onPress={() => setCustomDraft((d) => (d ? { ...d, veg: !d.veg } : d))} />
              <Pill small icon="alert-circle" label="Fragile" color={colors.rose} active={customDraft.fragile} onPress={() => setCustomDraft((d) => (d ? { ...d, fragile: !d.fragile } : d))} />
            </Row>

            <Button label={customDraft.id ? 'Save item' : 'Add to shopping guide'} icon="checkmark" disabled={!customDraft.title.trim()} onPress={saveCustomItem} />
            {customDraft.id && <Button kind="ghost" label="Remove item" icon="trash-outline" onPress={() => deleteCustomItem(customDraft.id!)} />}
          </View>
        )}
      </Sheet>
    </Screen>
  );
}
