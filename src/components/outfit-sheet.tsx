import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Modal, Pressable, TextInput, View } from 'react-native';

import { importToVault, localFile } from '@/lib/files';
import { success, tap } from '@/lib/haptics';
import { outfitFileId, resolveDayOutfits } from '@/lib/outfits';
import { shortDate } from '@/lib/time';
import { useMe } from '@/lib/trip';
import { useLedger } from '@/store/ledger';
import { colors, radius, space } from '@/theme';
import type { Day, Trip } from '@/types/trip';

import { DayVideosBlock, WeatherStrip } from './day-extras';
import { Avatar, Button, Icon, IconButton, Pill, Row, SectionTitle, Sheet, Txt } from './ui';
import { Zoomable } from './zoomable';

export function OutfitSheet({ trip, day, visible, onClose }: { trip: Trip; day: Day; visible: boolean; onClose: () => void }) {
  const me = useMe(trip);
  const marks = useLedger((s) => s.checklist);
  const put = useLedger((s) => s.put);
  const outfits = useMemo(() => resolveDayOutfits(trip, day, marks), [trip, day, marks]);
  const mine = outfits.find((o) => o.traveler.id === me?.id) ?? outfits[0];

  const [text, setText] = useState(mine?.outfit ?? '');
  const [note, setNote] = useState(mine?.note ?? '');
  const [done, setDone] = useState(mine?.done ?? false);
  const [fileId, setFileId] = useState<string | undefined>(mine?.fileId);
  const [receiptPath, setReceiptPath] = useState<string | undefined>(mine?.receiptPath);
  const [photoRev, setPhotoRev] = useState(0);
  const [previewUri, setPreviewUri] = useState<string | null>(null);

  // Sync draft when sheet opens for a different day/traveler
  const [syncKey, setSyncKey] = useState('');
  const currentKey = `${trip.id}:${day.index}:${mine?.traveler.id ?? ''}:${visible ? '1' : '0'}`;
  if (syncKey !== currentKey) {
    setSyncKey(currentKey);
    if (visible && mine) {
      setText(mine.outfit);
      setNote(mine.note ?? '');
      setDone(mine.done);
      setFileId(mine.fileId);
      setReceiptPath(mine.receiptPath);
    }
  }

  const myPhotoUri = useMemo(() => {
    if (!fileId || !receiptPath) return undefined;
    const f = localFile(fileId, 'image/jpeg');
    return f.exists ? `${f.uri}?r=${photoRev}` : undefined;
  }, [fileId, receiptPath, photoRev]);

  const pickPhoto = async (camera: boolean) => {
    if (!me) return;
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.65 };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    const fid = outfitFileId(trip.id, day.index, me.id);
    importToVault(res.assets[0].uri, fid, 'image/jpeg');
    setFileId(fid);
    setReceiptPath('local:pending');
    setPhotoRev((v) => v + 1);
  };

  const save = () => {
    if (!mine) return;
    put('checklist', {
      id: mine.markId,
      tripId: trip.id,
      itemId: `outfit:${day.index}`,
      travelerId: mine.traveler.id,
      done,
      title: text.trim(),
      note: note.trim() || undefined,
      fileId: receiptPath ? fileId : undefined,
      receiptPath,
      updatedBy: me?.id,
    });
    success();
    onClose();
  };

  const others = outfits.filter((o) => o.traveler.id !== mine?.traveler.id);

  return (
    <Sheet visible={visible} onClose={onClose} title={`Day ${day.index} Outfits · ${shortDate(day.date)}`}>
      <View style={{ marginBottom: space.md }}>
        <WeatherStrip day={day} compact />
        <DayVideosBlock videos={day.videos} label="See how this day looks" />
      </View>
      {mine && (
        <View style={{ gap: space.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={space.sm}>
              <Avatar t={mine.traveler} size={28} />
              <Txt v="h3">{mine.traveler.shortName}’s outfit</Txt>
            </Row>
            <Pill
              small
              active={done}
              color={colors.emerald}
              icon={done ? 'checkmark-circle' : 'ellipse-outline'}
              label={done ? 'Packed' : 'Mark packed'}
              onPress={() => {
                tap();
                setDone((d) => !d);
              }}
            />
          </Row>

          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="e.g. Steel-blue polo + black jeans + beige HOKA + black sling"
            placeholderTextColor={colors.textMute}
            multiline
            style={{ color: colors.text, fontSize: 15, padding: space.md, backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong, minHeight: 68, textAlignVertical: 'top' }}
          />

          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Accessory / weather / dress-code note (optional)"
            placeholderTextColor={colors.textMute}
            style={{ color: colors.textDim, fontSize: 14, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: colors.borderStrong }}
          />

          <View>
            <Txt v="tiny" color={colors.textDim} style={{ marginBottom: 6 }}>
              Outfit reference photo (syncs to family)
            </Txt>
            <Row style={{ flexWrap: 'wrap' }}>
              <Pill small icon="camera-outline" label="Camera" onPress={() => void pickPhoto(true)} />
              <Pill small icon="images-outline" label="Gallery" onPress={() => void pickPhoto(false)} />
              {myPhotoUri && (
                <Pill
                  small
                  icon="trash-outline"
                  color={colors.rose}
                  label="Remove photo"
                  onPress={() => {
                    setFileId(undefined);
                    setReceiptPath(undefined);
                  }}
                />
              )}
            </Row>
            {myPhotoUri && (
              <Pressable onPress={() => setPreviewUri(myPhotoUri)} style={{ marginTop: space.sm }}>
                <Image source={{ uri: myPhotoUri }} style={{ width: '100%', height: 150, borderRadius: radius.md, backgroundColor: colors.bg }} contentFit="cover" />
              </Pressable>
            )}
          </View>

          <Button label="Save my outfit" icon="checkmark" onPress={save} />
        </View>
      )}

      {others.length > 0 && (
        <View style={{ marginTop: space.md }}>
          <SectionTitle title="Family color coordination" />
          {others.map((o) => {
            const pUri = o.fileId && o.receiptPath ? (() => { const f = localFile(o.fileId!, 'image/jpeg'); return f.exists ? f.uri : undefined; })() : undefined;
            return (
              <Row key={o.traveler.id} style={{ paddingVertical: space.sm, borderTopWidth: 1, borderColor: colors.border, alignItems: 'flex-start' }} gap={space.sm}>
                <Avatar t={o.traveler} size={26} />
                <View style={{ flex: 1 }}>
                  <Row gap={6}>
                    <Txt v="small" style={{ fontWeight: '700' }}>
                      {o.traveler.shortName}
                    </Txt>
                    {o.done && <Icon name="checkmark-circle" size={14} color={colors.emerald} />}
                  </Row>
                  <Txt v="small" color={o.outfit ? colors.textDim : colors.textMute}>
                    {o.outfit || 'Not added yet'}
                  </Txt>
                  {o.note && (
                    <Txt v="small" color={colors.textMute} style={{ fontSize: 11 }}>
                      {o.note}
                    </Txt>
                  )}
                </View>
                {pUri && (
                  <Pressable onPress={() => setPreviewUri(pUri)}>
                    <Image source={{ uri: pUri }} style={{ width: 44, height: 44, borderRadius: radius.sm }} contentFit="cover" />
                  </Pressable>
                )}
              </Row>
            );
          })}
        </View>
      )}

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
    </Sheet>
  );
}
