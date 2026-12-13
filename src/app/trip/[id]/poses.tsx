import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { Screen } from '@/components/screen';
import { Avatar, Button, Card, Empty, Icon, IconButton, Pill, Row, Sheet, Txt, type IconName } from '@/components/ui';
import { Zoomable } from '@/components/zoomable';
import { importToVault, localFile } from '@/lib/files';
import { success, tap } from '@/lib/haptics';
import {
  newPoseId,
  poseCustomMarkId,
  poseDoneMarkId,
  poseFileId,
  resolvePoses,
  type ResolvedPose,
} from '@/lib/poses';
import { useMe } from '@/lib/trip';
import { useLedger } from '@/store/ledger';
import { useTrip } from '@/store/trips';
import { colors, radius, space } from '@/theme';
import type { PoseGroup, PoseIdea } from '@/types/trip';

const GROUPS: { key: PoseGroup | 'all'; label: string; icon: IconName; color: string }[] = [
  { key: 'all', label: 'All poses', icon: 'camera', color: colors.gold },
  { key: 'couples', label: 'Couples', icon: 'heart', color: colors.rose },
  { key: 'family', label: 'Family (5 pax)', icon: 'people', color: colors.emerald },
  { key: 'parents', label: 'Parents', icon: 'sunny', color: colors.gold },
  { key: 'solo', label: 'Solo / Candid', icon: 'person', color: colors.sky },
];

interface PoseDraft {
  id?: string;
  group: PoseGroup;
  dayIndex?: number;
  title: string;
  spot: string;
  framing: string;
  cue: string;
  fileId?: string;
  receiptPath?: string;
}

export default function PosesScreen() {
  const { id, day: preDay } = useLocalSearchParams<{ id: string; day?: string }>();
  const trip = useTrip(id)!;
  const me = useMe(trip);
  const marks = useLedger((s) => s.checklist);
  const put = useLedger((s) => s.put);
  const remove = useLedger((s) => s.remove);

  const [group, setGroup] = useState<PoseGroup | 'all'>('all');
  const [dayFilter, setDayFilter] = useState<number | 'all'>(() =>
    preDay != null && !Number.isNaN(Number(preDay)) ? Number(preDay) : 'all',
  );
  const [onlyUnshot, setOnlyUnshot] = useState(false);
  const [draft, setDraft] = useState<PoseDraft | null>(null);
  const [photoRev, setPhotoRev] = useState(0);
  const [previewUri, setPreviewUri] = useState<string | null>(null);

  const poses = useMemo(() => resolvePoses(trip, marks), [trip, marks]);
  const shotCount = poses.filter((p) => p.shot).length;

  const filtered = useMemo(
    () =>
      poses.filter((p) => {
        if (group !== 'all' && p.group !== group) return false;
        if (dayFilter !== 'all' && p.dayIndex !== dayFilter) return false;
        if (onlyUnshot && p.shot) return false;
        return true;
      }),
    [poses, group, dayFilter, onlyUnshot],
  );

  const toggleShot = (p: ResolvedPose) => {
    tap();
    put('checklist', {
      id: poseDoneMarkId(trip.id, p.id),
      tripId: trip.id,
      itemId: `posedone:${p.id}`,
      travelerId: '',
      done: !p.shot,
      updatedBy: me?.id,
    });
  };

  const openAdd = () => {
    tap();
    setDraft({
      group: group === 'all' ? 'couples' : group,
      dayIndex: dayFilter === 'all' ? undefined : dayFilter,
      title: '',
      spot: '',
      framing: '',
      cue: '',
    });
  };

  const openEdit = (p: ResolvedPose) => {
    tap();
    setDraft({
      id: p.id,
      group: p.group,
      dayIndex: p.dayIndex,
      title: p.title,
      spot: p.spot,
      framing: p.framing,
      cue: p.cue,
      fileId: p.fileId,
      receiptPath: p.receiptPath,
    });
  };

  const pickRefImage = async (camera: boolean) => {
    if (!draft) return;
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    const pid = draft.id ?? newPoseId();
    const fid = poseFileId(pid);
    importToVault(res.assets[0].uri, fid, 'image/jpeg');
    setDraft((d) => (d ? { ...d, id: pid, fileId: fid, receiptPath: 'local:pending' } : d));
    setPhotoRev((v) => v + 1);
  };

  const savePose = () => {
    if (!draft || !draft.title.trim()) return;
    const pid = draft.id ?? newPoseId();
    put('checklist', {
      id: poseCustomMarkId(trip.id, pid),
      tripId: trip.id,
      itemId: `posecustom:${pid}`,
      travelerId: '',
      done: true,
      title: draft.title.trim(),
      category: draft.group,
      dayIndex: draft.dayIndex,
      place: draft.spot.trim() || 'Scenic viewpoint',
      label: draft.framing.trim() || '0.5x wide or 1x portrait',
      note: draft.cue.trim() || undefined,
      fileId: draft.receiptPath ? draft.fileId : undefined,
      receiptPath: draft.receiptPath,
      updatedBy: me?.id,
    });
    success();
    setDraft(null);
  };

  const deletePose = (pid: string) => {
    Alert.alert('Remove pose idea?', 'Removes it from everyone’s photo guide.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          remove('checklist', poseCustomMarkId(trip.id, pid));
          setDraft(null);
        },
      },
    ]);
  };

  const draftPhotoUri =
    draft?.fileId && draft.receiptPath
      ? (() => {
          const f = localFile(draft.fileId, 'image/jpeg');
          return f.exists ? `${f.uri}?r=${photoRev}` : undefined;
        })()
      : undefined;

  return (
    <Screen
      title="Photo poses & spots"
      subtitle={`${poses.length} ideas · ${shotCount} captured`}
      right={<Pill small icon="add" label="Add pose" active onPress={openAdd} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {GROUPS.map((g) => (
          <Pill key={g.key} small icon={g.icon} label={g.label} color={g.color} active={group === g.key} onPress={() => setGroup(g.key)} />
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, marginTop: space.sm, marginBottom: space.md }}>
        <Pill small label="All days" color={colors.sky} active={dayFilter === 'all'} onPress={() => setDayFilter('all')} />
        {trip.days
          .filter((d) => d.index > 0)
          .map((d) => (
            <Pill key={d.index} small label={`Day ${d.index}`} color={colors.sky} active={dayFilter === d.index} onPress={() => setDayFilter(d.index)} />
          ))}
        <Pill small icon="ellipse-outline" label="To shoot" color={colors.emerald} active={onlyUnshot} onPress={() => setOnlyUnshot((v) => !v)} />
      </ScrollView>

      {filtered.length === 0 ? (
        <Empty
          icon="camera-outline"
          title="No poses for this filter"
          body="Tap “Add pose” to save a couple, family, or parent reference image from your gallery."
        />
      ) : (
        filtered.map((p) => {
          const gMeta = GROUPS.find((g) => g.key === p.group) ?? GROUPS[0];
          const creator = p.createdBy ? trip.travelers.find((t) => t.id === p.createdBy) : undefined;
          const imgUri =
            p.fileId && p.receiptPath
              ? (() => {
                  const f = localFile(p.fileId!, 'image/jpeg');
                  return f.exists ? f.uri : undefined;
                })()
              : undefined;
          return (
            <Card key={p.id} style={{ marginBottom: space.md, borderColor: p.shot ? colors.emerald : p.custom ? colors.violet : colors.border }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={space.sm}>
                <View style={{ flex: 1 }}>
                  <Row gap={6} style={{ flexWrap: 'wrap' }}>
                    <Pill small icon={gMeta.icon} label={gMeta.label} color={gMeta.color} />
                    {p.dayIndex != null && <Pill small label={`Day ${p.dayIndex}`} color={colors.sky} />}
                    {p.custom && creator && (
                      <Row gap={4} style={{ paddingRight: 6, borderRadius: radius.pill, backgroundColor: colors.violetSoft }}>
                        <Avatar t={creator} size={18} />
                        <Txt v="tiny" color={colors.violet} style={{ fontSize: 9 }}>
                          {creator.shortName}
                        </Txt>
                      </Row>
                    )}
                  </Row>
                  <Txt v="h2" style={{ marginTop: space.sm }}>
                    {p.title}
                  </Txt>
                  <Txt v="small" color={colors.gold} style={{ marginTop: 2 }}>
                    📍 {p.spot}
                  </Txt>
                </View>
                {!imgUri && p.diagram && <PoseDiagram kind={p.diagram} />}
              </Row>

              {imgUri && (
                <Pressable onPress={() => setPreviewUri(imgUri)} style={{ marginTop: space.md }}>
                  <Image source={{ uri: imgUri }} style={{ width: '100%', height: 210, borderRadius: radius.md, backgroundColor: colors.bg }} contentFit="cover" />
                </Pressable>
              )}

              <View style={{ marginTop: space.md, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.surface2, gap: 4 }}>
                <Txt v="tiny" color={colors.sky}>
                  Camera & Framing
                </Txt>
                <Txt v="small" color={colors.textDim}>
                  {p.framing}
                </Txt>
              </View>

              {p.cue ? (
                <Row style={{ marginTop: space.sm, alignItems: 'flex-start' }} gap={6}>
                  <Icon name="sparkles" size={14} color={colors.gold} />
                  <Txt v="small" style={{ flex: 1 }}>
                    {p.cue}
                  </Txt>
                </Row>
              ) : null}

              <Row style={{ marginTop: space.md }}>
                <Pill
                  small
                  active={p.shot}
                  color={colors.emerald}
                  icon={p.shot ? 'checkmark-circle' : 'camera-outline'}
                  label={p.shot ? 'Shot ✓' : 'Mark shot'}
                  onPress={() => toggleShot(p)}
                />
                {p.custom && <Pill small icon="create-outline" label="Edit" onPress={() => openEdit(p)} />}
              </Row>
            </Card>
          );
        })
      )}

      <Sheet visible={Boolean(draft)} onClose={() => setDraft(null)} title={draft?.id ? 'Edit pose idea' : 'Add pose or reference photo'}>
        {draft && (
          <View style={{ gap: space.md }}>
            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Group
              </Txt>
              <Row style={{ flexWrap: 'wrap' }}>
                {GROUPS.filter((g) => g.key !== 'all').map((g) => (
                  <Pill
                    key={g.key}
                    small
                    icon={g.icon}
                    label={g.label}
                    color={g.color}
                    active={draft.group === g.key}
                    onPress={() => setDraft((d) => (d ? { ...d, group: g.key as PoseGroup } : d))}
                  />
                ))}
              </Row>
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Pose title *
              </Txt>
              <TextInput
                value={draft.title}
                onChangeText={(v) => setDraft((d) => (d ? { ...d, title: v } : d))}
                placeholder="e.g. Golden Bridge hand-hold look back"
                placeholderTextColor={colors.textMute}
                style={{ color: colors.text, fontSize: 16, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Spot / Location
              </Txt>
              <TextInput
                value={draft.spot}
                onChangeText={(v) => setDraft((d) => (d ? { ...d, spot: v } : d))}
                placeholder="e.g. Hoi An River / Golden Bridge"
                placeholderTextColor={colors.textMute}
                style={{ color: colors.text, fontSize: 15, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Day (optional)
              </Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                <Pill small label="Any day" active={draft.dayIndex == null} onPress={() => setDraft((d) => (d ? { ...d, dayIndex: undefined } : d))} />
                {trip.days.filter((x) => x.index > 0).map((day) => (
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

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Camera angle / framing tip
              </Txt>
              <TextInput
                value={draft.framing}
                onChangeText={(v) => setDraft((d) => (d ? { ...d, framing: v } : d))}
                placeholder="0.5x wide from low angle"
                placeholderTextColor={colors.textMute}
                style={{ color: colors.text, fontSize: 14, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim}>
                Pose instructions / cue
              </Txt>
              <TextInput
                value={draft.cue}
                onChangeText={(v) => setDraft((d) => (d ? { ...d, cue: v } : d))}
                placeholder="How to stand, look, or hold props…"
                placeholderTextColor={colors.textMute}
                multiline
                style={{ color: colors.text, fontSize: 14, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
              />
            </View>

            <View>
              <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
                Reference screenshot or sample photo
              </Txt>
              <Row style={{ flexWrap: 'wrap' }}>
                <Pill small icon="images-outline" label="Pick from Gallery" color={colors.gold} onPress={() => void pickRefImage(false)} />
                <Pill small icon="camera-outline" label="Take photo" onPress={() => void pickRefImage(true)} />
                {draftPhotoUri && (
                  <Pill
                    small
                    icon="trash-outline"
                    color={colors.rose}
                    label="Remove"
                    onPress={() => setDraft((d) => (d ? { ...d, fileId: undefined, receiptPath: undefined } : d))}
                  />
                )}
              </Row>
              {draftPhotoUri && (
                <Image source={{ uri: draftPhotoUri }} style={{ width: '100%', height: 150, borderRadius: radius.md, marginTop: space.sm, backgroundColor: colors.bg }} contentFit="cover" />
              )}
            </View>

            <Button label={draft.id ? 'Save pose' : 'Add pose idea'} icon="checkmark" disabled={!draft.title.trim()} onPress={savePose} />
            {draft.id && <Button kind="ghost" label="Delete pose" icon="trash-outline" onPress={() => deletePose(draft.id!)} />}
          </View>
        )}
      </Sheet>

      <Modal visible={Boolean(previewUri)} transparent animationType="fade" onRequestClose={() => setPreviewUri(null)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <View style={{ position: 'absolute', top: 44, right: 16, zIndex: 10 }}>
            <IconButton icon="close" onPress={() => setPreviewUri(null)} bg={colors.surface2} label="Close" />
          </View>
          {previewUri && (
            <Zoomable>
              <Image source={{ uri: previewUri }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
            </Zoomable>
          )}
        </View>
      </Modal>
    </Screen>
  );
}

/** Crisp offline SVG silhouette/composition guide for each curated pose style. */
function PoseDiagram({ kind }: { kind: NonNullable<PoseIdea['diagram']> }) {
  const stroke = colors.gold;
  const muted = 'rgba(245,158,11,0.35)';
  return (
    <View style={{ width: 68, height: 68, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={56} height={56} viewBox="0 0 64 64">
        {kind === 'bridge-walk' && (
          <>
            <Path d="M6 52 Q32 42 58 52" stroke={muted} strokeWidth={2.5} fill="none" />
            <Path d="M16 50 L20 26 M48 50 L44 26" stroke={muted} strokeWidth={2} />
            <Circle cx="26" cy="24" r="4" fill={stroke} />
            <Path d="M26 28 L25 41 M25 32 L33 34 M25 41 L22 50 M25 41 L28 50" stroke={stroke} strokeWidth={2.4} strokeLinecap="round" />
            <Circle cx="37" cy="25" r="3.8" fill={colors.sky} />
            <Path d="M37 29 L38 41 M38 33 L33 34 M38 41 L35 50 M38 41 L41 50" stroke={colors.sky} strokeWidth={2.4} strokeLinecap="round" />
          </>
        )}
        {kind === 'lantern-glow' && (
          <>
            <Circle cx="48" cy="18" r="7" fill={muted} stroke={stroke} strokeWidth={1.8} />
            <Line x1="48" y1="6" x2="48" y2="11" stroke={stroke} strokeWidth={1.5} />
            <Circle cx="22" cy="24" r="4.5" fill={stroke} />
            <Path d="M22 29 L22 48 M22 35 L33 33" stroke={stroke} strokeWidth={2.4} strokeLinecap="round" />
            <Circle cx="36" cy="26" r="4.2" fill={colors.rose} />
            <Path d="M36 31 L36 48 M36 35 L30 34" stroke={colors.rose} strokeWidth={2.4} strokeLinecap="round" />
          </>
        )}
        {kind === 'boat-sit' && (
          <>
            <Path d="M8 44 Q32 54 56 44 L50 52 L14 52 Z" stroke={colors.sky} strokeWidth={2} fill="none" />
            <Circle cx="20" cy="30" r="3.5" fill={stroke} />
            <Circle cx="32" cy="28" r="3.8" fill={colors.emerald} />
            <Circle cx="44" cy="30" r="3.5" fill={colors.rose} />
            <Line x1="16" y1="36" x2="48" y2="36" stroke={stroke} strokeWidth={2} strokeLinecap="round" />
          </>
        )}
        {kind === 'family-v' && (
          <>
            <Path d="M32 10 L14 50 M32 10 L50 50" stroke={muted} strokeWidth={1.5} />
            <Circle cx="32" cy="22" r="4" fill={stroke} />
            <Circle cx="20" cy="28" r="3.5" fill={colors.emerald} />
            <Circle cx="44" cy="28" r="3.5" fill={colors.rose} />
            <Circle cx="12" cy="34" r="3" fill={colors.sky} />
            <Circle cx="52" cy="34" r="3" fill={colors.violet} />
          </>
        )}
        {kind === 'arch-frame' && (
          <>
            <Path d="M12 54 L12 24 A20 18 0 0 1 52 24 L52 54" stroke={muted} strokeWidth={2.2} fill="none" />
            <Circle cx="27" cy="30" r="3.8" fill={stroke} />
            <Circle cx="37" cy="30" r="3.8" fill={colors.rose} />
            <Line x1="27" y1="35" x2="27" y2="52" stroke={stroke} strokeWidth={2.2} />
            <Line x1="37" y1="35" x2="37" y2="52" stroke={colors.rose} strokeWidth={2.2} />
          </>
        )}
        {kind === 'sunset-toast' && (
          <>
            <Circle cx="50" cy="14" r="7" fill={muted} />
            <Line x1="6" y1="44" x2="58" y2="44" stroke={muted} strokeWidth={2} />
            <Circle cx="18" cy="26" r="3.6" fill={stroke} />
            <Circle cx="31" cy="25" r="3.6" fill={colors.emerald} />
            <Circle cx="44" cy="26" r="3.6" fill={colors.sky} />
            <Path d="M18 31 L24 26 M31 30 L37 25" stroke={stroke} strokeWidth={2} />
          </>
        )}
        {kind === 'track-lean' && (
          <>
            <Line x1="10" y1="54" x2="28" y2="12" stroke={muted} strokeWidth={1.8} />
            <Line x1="54" y1="54" x2="36" y2="12" stroke={muted} strokeWidth={1.8} />
            <Rect x="22" y="38" width="16" height="4" rx="2" fill={muted} />
            <Circle cx="30" cy="24" r="4.5" fill={stroke} />
            <Path d="M30 29 L30 40 L37 46" stroke={stroke} strokeWidth={2.4} strokeLinecap="round" fill="none" />
          </>
        )}
        {kind === 'beach-stroll' && (
          <>
            <Line x1="6" y1="48" x2="58" y2="48" stroke={colors.sky} strokeWidth={2} />
            <Circle cx="48" cy="16" r="6" fill={muted} />
            <Circle cx="24" cy="26" r="4" fill={stroke} />
            <Circle cx="36" cy="27" r="3.8" fill={colors.rose} />
            <Path d="M24 31 L24 47 M36 32 L36 47 M24 35 L36 35" stroke={stroke} strokeWidth={2.2} strokeLinecap="round" />
          </>
        )}
      </Svg>
    </View>
  );
}
