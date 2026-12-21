import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { tap } from '@/lib/haptics';
import { colors, radius, space } from '@/theme';
import type { Day, DayVideo, WeatherInfo } from '@/types/trip';

import { Icon, Row, Txt, type IconName } from './ui';

const WEATHER_ICON: Record<WeatherInfo['icon'], { name: IconName; color: string }> = {
  sunny: { name: 'sunny', color: colors.gold },
  'partly-sunny': { name: 'partly-sunny', color: colors.gold },
  cloudy: { name: 'cloudy', color: colors.textDim },
  rainy: { name: 'rainy', color: colors.sky },
  moon: { name: 'moon', color: colors.sky },
};

/** Compact, offline-first weather + what-to-wear banner used on Expedition, OutfitSheet & Trip Flow. */
export function WeatherStrip({ day, compact = false }: { day: Day; compact?: boolean }) {
  const info = day.weatherInfo;
  if (!info && !day.weather) return null;

  if (!info) {
    return (
      <Row gap={6} style={{ marginTop: space.xs, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.skySoft, borderWidth: 1, borderColor: 'rgba(56,189,248,0.22)' }}>
        <Icon name="partly-sunny" size={16} color={colors.sky} />
        <Txt v="small" color={colors.text} style={{ flex: 1 }}>
          {day.weather}
        </Txt>
      </Row>
    );
  }

  const ic = WEATHER_ICON[info.icon];
  return (
    <View
      style={{
        marginTop: space.sm,
        padding: compact ? space.sm : space.md,
        borderRadius: radius.md,
        backgroundColor: 'rgba(56,189,248,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(56,189,248,0.26)',
        gap: compact ? 4 : 6,
      }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={space.md}>
        <Row gap={space.sm} style={{ flex: 1 }}>
          <View style={{ width: compact ? 28 : 34, height: compact ? 28 : 34, borderRadius: 17, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
            <Icon name={ic.name} size={compact ? 16 : 19} color={ic.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="tiny" color={colors.sky} style={{ fontSize: 9.5 }}>
              {info.place} · Dec typical
            </Txt>
            <Txt v="small" color={colors.text} style={{ fontWeight: '700' }}>
              {info.condition}
            </Txt>
            {info.rainNote && (
              <Txt v="small" color={colors.textDim} style={{ fontSize: 11, marginTop: 1 }}>
                {info.rainNote}
              </Txt>
            )}
          </View>
        </Row>
        <Txt v="h3" color={colors.gold} style={{ fontSize: compact ? 14 : 16 }}>
          {info.tempMinC}°–{info.tempMaxC}°C
        </Txt>
      </Row>
      <Row gap={6} style={{ alignItems: 'flex-start', paddingTop: compact ? 2 : 4, borderTopWidth: 1, borderColor: 'rgba(148,163,184,0.14)' }}>
        <Icon name="shirt-outline" size={14} color={colors.emerald} />
        <Txt v="small" color={colors.textDim} style={{ flex: 1, fontSize: compact ? 11.5 : 12.5 }}>
          <Txt v="small" color={colors.emerald} style={{ fontWeight: '700', fontSize: compact ? 11.5 : 12.5 }}>
            Wear / pack:{' '}
          </Txt>
          {info.packTip}
        </Txt>
      </Row>
    </View>
  );
}

/** Collapsible YouTube route/vlog reference list for any day. */
export function DayVideosBlock({ videos, label = 'Route previews & vlogs' }: { videos?: DayVideo[]; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!videos || videos.length === 0) return null;

  return (
    <View
      style={{
        marginTop: space.sm,
        borderRadius: radius.md,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
      }}>
      <Pressable
        onPress={() => {
          tap();
          setOpen((v) => !v);
        }}
        style={{ padding: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="logo-youtube" size={18} color={colors.rose} />
        <Txt v="small" style={{ flex: 1, fontWeight: '700' }}>
          {label}
        </Txt>
        <Txt v="small" color={colors.rose} style={{ fontWeight: '700', fontSize: 11 }}>
          {videos.length} video{videos.length > 1 ? 's' : ''}
        </Txt>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={15} color={colors.textDim} />
      </Pressable>

      {open && (
        <View style={{ paddingHorizontal: space.sm, paddingBottom: space.sm, gap: 6 }}>
          {videos.map((v) => (
            <Pressable
              key={v.url}
              onPress={() => {
                tap();
                void Linking.openURL(v.url);
              }}
              style={{
                padding: space.sm,
                borderRadius: radius.sm,
                backgroundColor: colors.bg,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.06)',
                gap: 3,
              }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={space.sm}>
                <Txt v="small" style={{ flex: 1, fontWeight: '700', fontSize: 12.5 }} numberOfLines={2}>
                  {v.title}
                </Txt>
                <Icon name="open-outline" size={14} color={colors.sky} />
              </Row>
              <Txt v="tiny" color={colors.gold} style={{ fontSize: 9.5 }}>
                {v.channel}
                {v.duration ? ` · ${v.duration}` : ''}
              </Txt>
              {v.note && (
                <Txt v="small" color={colors.textDim} style={{ fontSize: 11.5 }}>
                  {v.note}
                </Txt>
              )}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
