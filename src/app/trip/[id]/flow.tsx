import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking, useWindowDimensions, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgGrad,
  Path,
  Polygon,
  Rect,
  Stop as SvgStop,
  Text as SvgText,
} from 'react-native-svg';

import { DayVideosBlock, WeatherStrip } from '@/components/day-extras';
import { Screen } from '@/components/screen';
import { Card, Icon, Pill, Row, StatusBadge, Txt, type IconName } from '@/components/ui';
import { tap } from '@/lib/haptics';
import { dateRange, localTime, shortDate, stopsForDay } from '@/lib/time';
import { openNavigation } from '@/lib/trip';
import { useTrip } from '@/store/trips';
import { categoryStyle, colors, radius, space } from '@/theme';
import type { Day, Pass, Stay, Trip } from '@/types/trip';

const DAY_COLORS = [colors.gold, colors.emerald, colors.sky, colors.violet, colors.rose, '#FB923C', '#2DD4BF'];
const dayColor = (idx: number) => DAY_COLORS[Math.abs(idx - 1) % DAY_COLORS.length];

const hasCoords = (lat?: number, lng?: number): lat is number => lat != null && lng != null && !(lat === 0 && lng === 0);

interface Vec2 {
  x: number;
  y: number;
}
interface SampledPath {
  points: Vec2[];
  cumLen: number[];
  total: number;
  d: string;
}
interface DayAnchor {
  dayIndex: number;
  t: number;
  x: number;
  y: number;
}

/** Catmull-Rom spline sampling -> smooth constant-speed polyline lookup for the animated car. */
function sampleSmoothPath(ctrl: Vec2[], closed = false, stepsPerSeg = 24): SampledPath {
  const n = ctrl.length;
  const pts: Vec2[] = [];
  const get = (i: number) => {
    if (closed) return ctrl[(i + n) % n];
    return ctrl[Math.max(0, Math.min(n - 1, i))];
  };
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      pts.push({ x, y });
    }
  }
  pts.push(closed ? ctrl[0] : ctrl[n - 1]);

  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cumLen.push(total);
  }
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  return { points: pts, cumLen, total, d };
}

function pointAt(path: SampledPath, t: number): { x: number; y: number; angle: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const target = clamped * path.total;
  let lo = 0;
  let hi = path.cumLen.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (path.cumLen[mid] <= target) lo = mid;
    else hi = mid;
  }
  const a = path.points[lo];
  const b = path.points[hi];
  const span = Math.max(0.0001, path.cumLen[hi] - path.cumLen[lo]);
  const f = (target - path.cumLen[lo]) / span;
  const x = a.x + (b.x - a.x) * f;
  const y = a.y + (b.y - a.y) * f;
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return { x, y, angle };
}

// 23 unique control points (closed = true connects back to Bengaluru seamlessly without a pause segment)
const VALPARAI_CTRL: Vec2[] = [
  { x: 190, y: 54 }, // Start/Finish: Bengaluru (Bellandur)
  { x: 158, y: 92 }, // Day 1 node
  { x: 108, y: 112 },
  { x: 64, y: 132 }, // Hairpin bend 1
  { x: 116, y: 150 },
  { x: 52, y: 170 }, // Hairpin bend 2
  { x: 120, y: 188 },
  { x: 76, y: 208 }, // Hairpin bend 3 (Loam's View)
  { x: 138, y: 226 },
  { x: 124, y: 266 }, // Day 2 node: Valparai Tea Hills
  { x: 136, y: 312 },
  { x: 154, y: 356 },
  { x: 122, y: 398 }, // Day 3 node: Sholayar -> Athirappilly
  { x: 126, y: 454 },
  { x: 176, y: 492 }, // Southern rainforest sweep
  { x: 230, y: 472 },
  { x: 214, y: 424 }, // Chalakudy hanging bridge
  { x: 248, y: 386 }, // Day 4 node: Thumboormuzhi -> Adiyogi
  { x: 294, y: 342 },
  { x: 296, y: 288 },
  { x: 270, y: 232 },
  { x: 266, y: 172 }, // Day 5 node: Coimbatore -> NH 44
  { x: 242, y: 108 },
];

// Exact spline progress t & badge coordinates placed in verified open gaps around the road
const VALPARAI_STOPS = [
  { dayIndex: 1, t: 0.0423, x: 158, y: 92, badgeX: 166, badgeY: 138, title: 'BLR → VALPARAI', sub: '460 KM · 40 HAIRPINS' },
  { dayIndex: 2, t: 0.3845, x: 124, y: 266, badgeX: 59, badgeY: 278, title: 'VALPARAI HILLS', sub: 'NALLAMUDI · BALAJI' },
  { dayIndex: 3, t: 0.4961, x: 122, y: 398, badgeX: 59, badgeY: 394, title: 'SHOLAYAR → FALLS', sub: 'SH-21 · ATHIRAPPILLY' },
  { dayIndex: 4, t: 0.7088, x: 248, y: 386, badgeX: 312, badgeY: 476, title: 'HANGING BRIDGE', sub: 'KOLLENGODE · ADIYOGI' },
  { dayIndex: 5, t: 0.8888, x: 266, y: 172, badgeX: 318, badgeY: 154, title: 'CBE → BENGALURU', sub: '365 KM · HOME 3:30 PM' },
];

const VALPARAI_ROAD = sampleSmoothPath(VALPARAI_CTRL, true, 24);

/** Clean illustrated SUV glyph oriented along +X so rotate(angle) steers smoothly around every bend. */
function SuvSprite({ x, y, angle, nightMode }: { x: number; y: number; angle: number; nightMode: boolean }) {
  return (
    <G transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${angle.toFixed(1)})`}>
      {nightMode && <Polygon points="12,-5 54,-21 54,21 12,5" fill="#FEF08A" opacity={0.34} />}
      <Ellipse cx={0} cy={2} rx={14.5} ry={8} fill="rgba(0,0,0,0.42)" />
      <Rect x={-10} y={-8.5} width={6} height={2.5} rx={1} fill="#0F172A" />
      <Rect x={4} y={-8.5} width={6} height={2.5} rx={1} fill="#0F172A" />
      <Rect x={-10} y={6} width={6} height={2.5} rx={1} fill="#0F172A" />
      <Rect x={4} y={6} width={6} height={2.5} rx={1} fill="#0F172A" />
      <Rect x={-14} y={-7} width={28} height={14} rx={4.5} fill="#F8FAFC" stroke="#1E293B" strokeWidth={1.2} />
      <Path d="M4,-5.5 L9,-4.5 L9,4.5 L4,5.5 Z" fill="#334155" />
      <Path d="M-11,-5 L-7,-5.5 L-7,5.5 L-11,5 Z" fill="#475569" />
      <Rect x={-6.5} y={-5} width={10} height={10} rx={2} fill="#E2E8F0" stroke="#94A3B8" strokeWidth={0.6} />
      <Line x1={-5.5} y1={-3.8} x2={2.5} y2={-3.8} stroke="#64748B" strokeWidth={0.9} />
      <Line x1={-5.5} y1={3.8} x2={2.5} y2={3.8} stroke="#64748B" strokeWidth={0.9} />
      <Circle cx={13.2} cy={-4} r={1.4} fill={nightMode ? '#FEF08A' : '#FDE68A'} />
      <Circle cx={13.2} cy={4} r={1.4} fill={nightMode ? '#FEF08A' : '#FDE68A'} />
      <Rect x={-14.2} y={-4.8} width={1.4} height={2.8} rx={0.6} fill="#EF4444" />
      <Rect x={-14.2} y={2} width={1.4} height={2.8} rx={0.6} fill="#EF4444" />
    </G>
  );
}

function DayBadge({
  cx,
  cy,
  dayIndex,
  title,
  sub,
  active,
  onPress,
}: {
  cx: number;
  cy: number;
  dayIndex: number;
  title: string;
  sub: string;
  active: boolean;
  onPress: () => void;
}) {
  const bw = 100;
  const bh = 35;
  const left = Math.max(6, Math.min(374 - bw, cx - bw / 2));
  const top = Math.max(66, Math.min(502, cy - bh / 2));
  const midX = left + bw / 2;
  const accent = active ? '#D97706' : '#52795A';
  return (
    <G onPress={onPress}>
      <Rect x={left + 1} y={top + 2} width={bw} height={bh} rx={8} fill="rgba(15,23,42,0.22)" />
      <Rect
        x={left}
        y={top}
        width={bw}
        height={bh}
        rx={8}
        fill={active ? '#FFFBEB' : '#FBF6EA'}
        stroke={active ? '#D97706' : '#8A9A7B'}
        strokeWidth={active ? 2 : 1.1}
      />
      <Rect x={midX - 22} y={top - 9} width={44} height={14} rx={7} fill={accent} />
      <SvgText x={midX} y={top + 1} fontSize={7.5} fontWeight="800" fill="#FFFFFF" textAnchor="middle">
        {`DAY ${dayIndex}`}
      </SvgText>
      <SvgText x={midX} y={top + 18} fontSize={7.2} fontWeight="800" fill="#1E293B" textAnchor="middle">
        {title}
      </SvgText>
      <SvgText x={midX} y={top + 29} fontSize={5.8} fontWeight="600" fill="#475569" textAnchor="middle">
        {sub}
      </SvgText>
    </G>
  );
}

/** Static scenic background layers extracted into React.memo so they never re-render per animation frame. */
const ValparaiBackdrop = memo(function ValparaiBackdrop({ subtitle }: { subtitle: string }) {
  return (
    <>
      <Defs>
        <SvgGrad id="parchment" x1="0" y1="0" x2="0" y2="1">
          <SvgStop offset="0" stopColor="#F6F0E2" />
          <SvgStop offset="0.6" stopColor="#EFE7D3" />
          <SvgStop offset="1" stopColor="#E6DCC3" />
        </SvgGrad>
        <SvgGrad id="nightSky" x1="0" y1="0" x2="1" y2="1">
          <SvgStop offset="0" stopColor="#0F172A" />
          <SvgStop offset="1" stopColor="#1E293B" />
        </SvgGrad>
        <SvgGrad id="fallsWater" x1="0" y1="0" x2="0" y2="1">
          <SvgStop offset="0" stopColor="#E0F2FE" />
          <SvgStop offset="0.6" stopColor="#7DD3FC" />
          <SvgStop offset="1" stopColor="#0284C7" />
        </SvgGrad>
        <SvgGrad id="teaHills" x1="0" y1="0" x2="0" y2="1">
          <SvgStop offset="0" stopColor="#6BA368" />
          <SvgStop offset="1" stopColor="#3B6E4C" />
        </SvgGrad>
        <SvgGrad id="forestDeep" x1="0" y1="0" x2="0" y2="1">
          <SvgStop offset="0" stopColor="#265947" />
          <SvgStop offset="1" stopColor="#123128" />
        </SvgGrad>
      </Defs>

      <Rect x={0} y={0} width={380} height={580} fill="url(#parchment)" />
      <SvgText x={190} y={19} fontSize={13.5} fontWeight="900" fill="#18222F" textAnchor="middle" letterSpacing={0.5}>
        VALPARAI – ATHIRAPPILLY LOOP
      </SvgText>
      <SvgText x={190} y={30} fontSize={6.8} fontWeight="700" fill="#475569" textAnchor="middle" letterSpacing={0.9}>
        {subtitle}
      </SvgText>

      {/* Day 1 left mountain ridges */}
      <Path d="M0,126 L42,84 L82,118 L118,94 L162,146 Q112,188 0,210 Z" fill="#6F8F63" opacity={0.86} />
      <Path d="M0,152 L38,112 L78,148 Q50,192 0,224 Z" fill="#4E6E4A" opacity={0.88} />

      {/* Organic rolling tea hills extending softly behind the valley */}
      <Path d="M0,256 C58,224 132,238 196,292 C214,308 214,368 188,396 L0,396 Z" fill="url(#teaHills)" opacity={0.9} />
      {[266, 282, 298, 314, 330].map((ty, idx) => (
        <Path key={ty} d={`M0,${ty} Q${62 + idx * 6},${ty - 16} ${176 - idx * 4},${ty + 18}`} stroke="#A3D29C" strokeWidth={1.6} fill="none" opacity={0.62} />
      ))}
      {/* Balaji temple spire clearly visible above DAY 2 badge */}
      <G transform="translate(46,222)">
        <Rect x={0} y={10} width={18} height={11} fill="#D97706" rx={1} />
        <Polygon points="2,10 9,0 16,10" fill="#B45309" />
        <Polygon points="4,10 9,2 14,10" fill="#F59E0B" />
        <Circle cx={9} cy={-1} r={2} fill="#FEF08A" />
      </G>

      {/* Aliyar reservoir & dam */}
      <Path d="M132,182 C158,166 212,168 232,184 C236,196 206,208 164,204 C138,202 126,192 132,182 Z" fill="#7FB5C9" />
      <Rect x={156} y={190} width={44} height={9} rx={2} fill="#CBD5E1" stroke="#64748B" strokeWidth={0.8} />
      {[162, 170, 178, 186, 194].map((gx) => (
        <Line key={gx} x1={gx} y1={190} x2={gx} y2={208} stroke="#E0F2FE" strokeWidth={2.2} opacity={0.88} />
      ))}

      {/* Winding valley river connecting Aliyar -> Nirar -> rainforest */}
      <Path d="M178,206 C172,240 206,268 186,308 C172,336 154,368 118,408 C88,442 104,476 92,520" stroke="#78B4C6" strokeWidth={13} fill="none" strokeLinecap="round" opacity={0.72} />
      <Path d="M178,206 C172,240 206,268 186,308 C172,336 154,368 118,408 C88,442 104,476 92,520" stroke="#BAE6FD" strokeWidth={2.8} fill="none" strokeDasharray="8 6" opacity={0.62} />
      {/* Nirar dam */}
      <Rect x={165} y={306} width={38} height={8} rx={2} fill="#CBD5E1" stroke="#64748B" strokeWidth={0.8} />
      {[171, 178, 185, 192].map((gx) => (
        <Line key={gx} x1={gx} y1={306} x2={gx} y2={322} stroke="#E0F2FE" strokeWidth={2} opacity={0.88} />
      ))}

      {/* Day 5 golden NH 44 plains sweeping organically off right edge */}
      <Path d="M236,248 C272,208 326,184 380,202 L380,308 C332,296 286,302 248,316 C228,296 220,268 236,248 Z" fill="#BAC688" opacity={0.88} />
      <Path d="M268,266 Q324,218 380,234" stroke="#475569" strokeWidth={14} fill="none" strokeLinecap="round" />
      <Path d="M268,266 Q324,218 380,234" stroke="#F8FAFC" strokeWidth={1.2} strokeDasharray="6 5" fill="none" />

      {/* Day 4 night sky sweeping softly behind the bottom-right corner */}
      <Path d="M168,548 C156,472 172,396 218,342 C256,298 318,282 380,304 L380,548 Z" fill="url(#nightSky)" />
      {[
        [246, 330], [282, 316], [312, 332], [348, 320], [362, 352], [268, 350], [326, 360], [226, 368],
      ].map(([sx, sy], i) => (
        <Circle key={i} cx={sx} cy={sy} r={i % 2 === 0 ? 1.5 : 1} fill="#FDE68A" opacity={0.85} />
      ))}
      <Path d="M336,330 A9,9 0 1,0 345,341 A7,7 0 1,1 336,330 Z" fill="#FEF08A" />
      {/* Sculpted Adiyogi bust silhouette */}
      <G transform="translate(262,340)">
        {/* Hair crest + shoulders */}
        <Path d="M4,80 C6,62 18,52 34,48 C34,40 31,32 34,24 C36,16 40,11 46,10 C52,11 56,16 58,24 C61,32 58,40 58,48 C74,52 86,62 88,80 Z" fill="#1E293B" stroke="#64748B" strokeWidth={1.1} />
        {/* Hair topknot */}
        <Ellipse cx={46} cy={9} rx={8} ry={4.5} fill="#0F172A" stroke="#64748B" strokeWidth={0.9} />
        {/* Closed eyes, vibhuti, subtle nose bridge */}
        <Line x1={38} y1={24} x2={54} y2={24} stroke="#94A3B8" strokeWidth={1.1} />
        <Line x1={39} y1={27} x2={53} y2={27} stroke="#94A3B8" strokeWidth={0.8} opacity={0.7} />
        <Path d="M39,33 Q42,36 45,33 M47,33 Q50,36 53,33" stroke="#CBD5E1" strokeWidth={1.1} fill="none" />
        <Line x1={46} y1={31} x2={46} y2={41} stroke="#94A3B8" strokeWidth={1.2} />
        <Path d="M42,44 Q46,46 50,44" stroke="#94A3B8" strokeWidth={1} fill="none" />
        {/* Base pedestal */}
        <Rect x={0} y={78} width={92} height={6} rx={2} fill="#334155" />
      </G>

      {/* Day 3 lush rainforest overlapping softly over the left edge of night sky */}
      <Path d="M0,378 C78,366 154,398 202,462 C222,488 228,518 228,548 L0,548 Z" fill="url(#forestDeep)" />
      {/* Cliff ledges framing Athirappilly waterfalls */}
      <Path d="M26,466 Q88,454 148,468 L156,522 L18,522 Z" fill="#1E3F35" />
      <Path d="M44,474 L126,474 L138,524 L32,524 Z" fill="url(#fallsWater)" opacity={0.96} />
      {[54, 65, 76, 87, 98, 109, 118].map((wx) => (
        <Line key={wx} x1={wx} y1={474} x2={wx + 2} y2={514} stroke="#FFFFFF" strokeWidth={2} opacity={0.8} />
      ))}
      {/* Misty foam base & lush bushes flanking waterfall */}
      <Ellipse cx={85} cy={524} rx={52} ry={10} fill="#E0F2FE" opacity={0.85} />
      <Circle cx={34} cy={502} r={20} fill="#14532D" />
      <Circle cx={136} cy={504} r={18} fill="#166534" />
      <Circle cx={22} cy={476} r={16} fill="#15803D" />
      {/* Great Hornbill silhouette perched cleanly */}
      <G transform="translate(22,424)">
        <Path d="M4,22 Q10,6 16,12 Q18,2 25,6 Q22,14 18,22 L12,38 L6,36 Z" fill="#0F172A" />
        <Path d="M22,7 Q32,4 36,10 Q28,12 21,11 Z" fill="#F59E0B" />
        <Circle cx={20} cy={8} r={1.2} fill="#FFFFFF" />
      </G>

      {/* Chalakudy suspension hanging bridge crossing cleanly over lower curve */}
      <Path d="M196,432 Q232,402 268,426" stroke="#CBD5E1" strokeWidth={1.6} fill="none" />
      <Line x1={206} y1={414} x2={206} y2={446} stroke="#E2E8F0" strokeWidth={2.4} />
      <Line x1={258} y1={412} x2={258} y2={444} stroke="#E2E8F0" strokeWidth={2.4} />
      <Line x1={196} y1={436} x2={268} y2={434} stroke="#F8FAFC" strokeWidth={3} />
      {[216, 226, 236, 246].map((bx) => (
        <Line key={bx} x1={bx} y1={416} x2={bx} y2={435} stroke="#94A3B8" strokeWidth={0.9} />
      ))}

      {/* Winding asphalt loop road */}
      <Path d={VALPARAI_ROAD.d} stroke="#E5DEC9" strokeWidth={17} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d={VALPARAI_ROAD.d} stroke="#334155" strokeWidth={13} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d={VALPARAI_ROAD.d} stroke="#F8FAFC" strokeWidth={1.6} strokeDasharray="6 5" fill="none" strokeLinecap="round" />

      {/* Bottom advisory ribbon */}
      <Rect x={0} y={548} width={380} height={32} fill="#C2593F" />
      <SvgText x={190} y={568} fontSize={8.1} fontWeight="900" fill="#FFF7ED" textAnchor="middle" letterSpacing={0.55}>
        TN E-PASS REQUIRED  |  ZERO PLASTIC  |  REFUEL AT POLLACHI & VALPARAI
      </SvgText>
    </>
  );
});

const StayOptionsBlock = memo(function StayOptionsBlock({ stay }: { stay: Stay }) {
  return (
    <View style={{ marginTop: space.md, gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={6}>
          <Icon name="bed" size={14} color={colors.sky} />
          <Txt v="tiny" color={colors.sky}>
            Tonight’s stay · {stay.city}
          </Txt>
        </Row>
        <StatusBadge status={stay.status} />
      </Row>
      {stay.options && stay.options.length > 0 ? (
        stay.options.map((opt) => (
          <View
            key={opt.name}
            style={{
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: colors.bg,
              borderWidth: 1,
              borderColor: colors.border,
              gap: 4,
            }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={space.sm}>
              <Txt v="h3" style={{ flex: 1, fontSize: 14 }}>
                {opt.name}
              </Txt>
              <Txt v="tiny" color={colors.gold} style={{ fontSize: 9.5 }}>
                {opt.tier}
              </Txt>
            </Row>
            <Txt v="small" color={colors.emerald} style={{ fontWeight: '700' }}>
              {opt.priceRange}
            </Txt>
            {opt.note && (
              <Txt v="small" color={colors.textDim}>
                {opt.note}
              </Txt>
            )}
            {opt.warning && (
              <Row gap={5} style={{ alignItems: 'flex-start' }}>
                <Icon name="warning-outline" size={13} color={colors.gold} />
                <Txt v="small" color={colors.gold} style={{ flex: 1, fontSize: 12 }}>
                  {opt.warning}
                </Txt>
              </Row>
            )}
            <Row style={{ flexWrap: 'wrap', marginTop: 4 }} gap={6}>
              {opt.links.map((lk) => (
                <Pill key={lk.url} small icon="open-outline" label={lk.label} color={colors.sky} onPress={() => void Linking.openURL(lk.url)} />
              ))}
              {opt.lat != null && opt.lng != null && (
                <Pill small icon="navigate" label="Maps" onPress={() => void openNavigation({ lat: opt.lat, lng: opt.lng, title: opt.name })} />
              )}
            </Row>
          </View>
        ))
      ) : (
        <Txt v="small" color={colors.textDim}>
          {stay.name}
        </Txt>
      )}
    </View>
  );
});

const STRENUOUS_RE = /\b(trek|hike|climb|cliff|boulder|trail|steep|steps|uphill|walk.*falls|hairpin)\b/i;

/** Memoized so animation ticks inside AnimatedMapStage never re-render the heavy day schedule! */
const DayDetailDeck = memo(function DayDetailDeck({
  trip,
  day,
  passes,
  gentlePace,
}: {
  trip: Trip;
  day: Day;
  passes: Pass[];
  gentlePace: boolean;
}) {
  const color = dayColor(day.index);
  const allStops = useMemo(() => stopsForDay(trip, day).filter((s) => s.ref?.type !== 'stay-out' && s.ref?.type !== 'stay-in'), [trip, day]);
  const stops = useMemo(() => {
    if (!gentlePace) return allStops;
    return allStops.filter((s) => !STRENUOUS_RE.test(`${s.title} ${s.notes ?? ''}`));
  }, [allStops, gentlePace]);
  const skippedCount = allStops.length - stops.length;
  const stay = useMemo(() => trip.stays.find((s) => s.id === day.stayId), [trip.stays, day.stayId]);
  const transfer = useMemo(() => trip.transfers.find((t) => t.when?.slice(0, 10) === day.date), [trip.transfers, day.date]);

  return (
    <Card style={{ borderColor: color, marginTop: space.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt v="tiny" color={color}>
            Day {day.index} · {shortDate(day.date)}
          </Txt>
          <Txt v="h2" style={{ marginTop: 2 }}>
            {day.title}
          </Txt>
          {day.subtitle && (
            <Txt v="small" color={colors.textDim}>
              {day.subtitle}
            </Txt>
          )}
        </View>
        <Pill small icon="map" label="Radar" color={colors.sky} onPress={() => router.push(`/trip/${trip.id}/map`)} />
      </Row>

      {gentlePace && (
        <Row gap={6} style={{ marginTop: space.sm, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.emeraldSoft }}>
          <Icon name="leaf-outline" size={14} color={colors.emerald} />
          <Txt v="small" color={colors.emerald} style={{ flex: 1, fontSize: 12 }}>
            {skippedCount > 0
              ? `Gentle pace ON — hidden ${skippedCount} trek/steep/cliff stop${skippedCount === 1 ? '' : 's'}. Rest & scenic views kept.`
              : 'Gentle pace ON — all stops today look comfortable.'}
          </Txt>
        </Row>
      )}

      <WeatherStrip day={day} compact />

      {transfer?.vehicle && (
        <Row gap={6} style={{ marginTop: space.sm, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.surface2 }}>
          <Icon name="car" size={14} color={color} />
          <Txt v="small" color={colors.text} style={{ flex: 1, fontSize: 12 }}>
            {transfer.vehicle}
          </Txt>
        </Row>
      )}

      {day.highlights && day.highlights.length > 0 && (
        <View style={{ marginTop: space.sm, gap: 4 }}>
          {day.highlights.map((h, i) => (
            <Row key={i} gap={6} style={{ alignItems: 'flex-start' }}>
              <Txt v="small" color={colors.gold}>
                ✦
              </Txt>
              <Txt v="small" color={colors.textDim} style={{ flex: 1 }}>
                {h}
              </Txt>
            </Row>
          ))}
        </View>
      )}

      <DayVideosBlock videos={day.videos} />

      <View style={{ marginTop: space.md, borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md, gap: space.sm }}>
        <Txt v="tiny" color={colors.textDim}>
          {gentlePace ? `Gentle Pace Schedule (${stops.length} stops)` : `Full Day Schedule (${stops.length} stops)`}
        </Txt>
        {stops.map((st, idx) => {
          const c = categoryStyle[st.category];
          return (
            <View
              key={st.id}
              style={{
                flexDirection: 'row',
                gap: space.sm,
                paddingBottom: idx < stops.length - 1 ? space.sm : 0,
                borderBottomWidth: idx < stops.length - 1 ? 1 : 0,
                borderColor: colors.border,
              }}>
              <View style={{ width: 46, alignItems: 'flex-end' }}>
                <Txt v="small" color={color} style={{ fontWeight: '800', fontSize: 12 }}>
                  {localTime(st.start) || '—'}
                </Txt>
                {st.end && (
                  <Txt v="small" color={colors.textMute} style={{ fontSize: 10 }}>
                    {localTime(st.end)}
                  </Txt>
                )}
              </View>
              <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={c.icon as IconName} size={13} color={c.color} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="h3" style={{ fontSize: 14 }}>
                  {st.title}
                </Txt>
                {st.notes && (
                  <Txt v="small" color={colors.textDim}>
                    {st.notes}
                  </Txt>
                )}
                {st.tips?.map((tp, ti) => (
                  <Txt key={ti} v="small" color={colors.gold} style={{ fontSize: 12 }}>
                    💡 {tp.text}
                  </Txt>
                ))}
                {st.transitToNext && (
                  <Txt v="small" color={colors.textMute} style={{ fontSize: 11 }}>
                    ↓ {st.transitToNext}
                  </Txt>
                )}
                {hasCoords(st.lat, st.lng) && (
                  <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                    <Pill small icon="navigate" label="Navigate" onPress={() => void openNavigation(st)} />
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>

      {passes.length > 0 && (
        <View style={{ marginTop: space.md, borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md, gap: space.xs }}>
          <Txt v="tiny" color={colors.gold}>
            Passes & Entry Info
          </Txt>
          {passes.map((p) => (
            <Row key={p.id} style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 4 }} gap={space.sm}>
              <View style={{ flex: 1 }}>
                <Txt v="small" style={{ fontWeight: '700' }}>
                  {p.title}
                </Txt>
                {p.note && (
                  <Txt v="small" color={colors.textDim} style={{ fontSize: 12 }}>
                    {p.note}
                  </Txt>
                )}
              </View>
              {p.bookUrl && <Pill small icon="open-outline" label="Open" color={colors.sky} onPress={() => void Linking.openURL(p.bookUrl!)} />}
            </Row>
          ))}
        </View>
      )}

      {stay && <StayOptionsBlock stay={stay} />}
    </Card>
  );
});

/** Self-contained animated map + playback card so the rAF loop (~30fps) NEVER re-renders DayDetailDeck. */
function AnimatedMapStage({
  trip,
  isValparai,
  selectedDay,
  onSelectDay,
}: {
  trip: Trip;
  isValparai: boolean;
  selectedDay: number;
  onSelectDay: (dayIndex: number) => void;
}) {
  const { width } = useWindowDimensions();
  const cardW = Math.min(440, Math.max(290, width - space.lg * 2));
  const innerW = cardW - space.sm * 2;
  const genericH = 260;

  const generic = useMemo(() => {
    if (isValparai) return null;
    const raw: { dayIndex: number; lat: number; lng: number }[] = [];
    for (const d of trip.days) {
      const stop = stopsForDay(trip, d).find((s) => hasCoords(s.lat, s.lng) && s.ref?.type !== 'stay-out');
      if (stop && stop.lat != null && stop.lng != null) raw.push({ dayIndex: d.index, lat: stop.lat, lng: stop.lng });
    }
    if (raw.length < 2) return null;
    const lats = raw.map((p) => p.lat);
    const lngs = raw.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const spanLat = Math.max(maxLat - minLat, 0.02);
    const spanLng = Math.max(maxLng - minLng, 0.02);
    const pad = 32;
    const scale = Math.min((innerW - pad * 2) / spanLng, (genericH - pad * 2) / spanLat);
    const ox = (innerW - spanLng * scale) / 2;
    const oy = (genericH - spanLat * scale) / 2;
    const pts = raw.map((p) => ({
      dayIndex: p.dayIndex,
      x: ox + (p.lng - minLng) * scale,
      y: genericH - (oy + (p.lat - minLat) * scale),
    }));
    const road = sampleSmoothPath(pts, false, 20);
    // Compute exact normalized progress t along the sampled polyline for each geocoded day
    const anchors: DayAnchor[] = pts.map((p) => {
      let bi = 0;
      let bd = Infinity;
      for (let i = 0; i < road.points.length; i++) {
        const dd = Math.hypot(road.points[i].x - p.x, road.points[i].y - p.y);
        if (dd < bd) {
          bd = dd;
          bi = i;
        }
      }
      return { dayIndex: p.dayIndex, t: road.cumLen[bi] / Math.max(1, road.total), x: p.x, y: p.y };
    });
    return { road, anchors };
  }, [isValparai, trip, innerW]);

  const anchors = useMemo<DayAnchor[]>(
    () => (isValparai ? VALPARAI_STOPS.map((s) => ({ dayIndex: s.dayIndex, t: s.t, x: s.x, y: s.y })) : generic?.anchors ?? []),
    [isValparai, generic],
  );

  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [progress, setProgress] = useState(isValparai ? VALPARAI_STOPS[0].t : 0);
  const [pulse, setPulse] = useState(0);

  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  const targetRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const lastEmitRef = useRef(0);
  const progRef = useRef(progress);
  const selectedRef = useRef(selectedDay);
  const anchorsRef = useRef(anchors);
  const onSelectRef = useRef(onSelectDay);

  useEffect(() => {
    playingRef.current = playing;
    speedRef.current = speed;
    selectedRef.current = selectedDay;
    anchorsRef.current = anchors;
    onSelectRef.current = onSelectDay;
  }, [playing, speed, selectedDay, anchors, onSelectDay]);

  // Throttle state commits to ~30fps (33ms) so Android JS thread stays silky smooth
  useEffect(() => {
    let raf = 0;
    const tick = (ts: number) => {
      if (lastFrameRef.current == null) lastFrameRef.current = ts;
      const dt = Math.min(0.06, (ts - lastFrameRef.current) / 1000);
      lastFrameRef.current = ts;

      let changed = false;
      if (targetRef.current != null) {
        const diff = targetRef.current - progRef.current;
        if (Math.abs(diff) < 0.004) {
          progRef.current = targetRef.current;
          targetRef.current = null;
        } else {
          progRef.current += diff * Math.min(1, dt * 6);
        }
        changed = true;
      } else if (playingRef.current) {
        progRef.current = (progRef.current + dt * 0.042 * speedRef.current) % 1;
        changed = true;
      }

      if (ts - lastEmitRef.current >= 33) {
        lastEmitRef.current = ts;
        if (changed) {
          setProgress(progRef.current);
          if (playingRef.current && targetRef.current == null && anchorsRef.current.length > 0) {
            let nearest = anchorsRef.current[0];
            let best = Infinity;
            for (const a of anchorsRef.current) {
              const dist = Math.abs(a.t - progRef.current);
              if (dist < best) {
                best = dist;
                nearest = a;
              }
            }
            if (nearest.dayIndex !== selectedRef.current) onSelectRef.current(nearest.dayIndex);
          }
        }
        setPulse((ts / 300) % (Math.PI * 2));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const jumpToDay = (dayIdx: number) => {
    tap();
    onSelectDay(dayIdx);
    setPlaying(false);
    const a = anchors.find((x) => x.dayIndex === dayIdx);
    if (a) targetRef.current = a.t;
  };

  const curIdx = Math.max(0, trip.days.findIndex((d) => d.index === selectedDay));
  const road = isValparai ? VALPARAI_ROAD : generic?.road;
  const car = road ? pointAt(road, progress) : null;
  const nightMode = isValparai && progress >= 0.62 && progress <= 0.84;

  return (
    <>
      {isValparai && car ? (
        <View
          style={{
            borderRadius: radius.xl,
            overflow: 'hidden',
            borderWidth: 1.5,
            borderColor: 'rgba(245,158,11,0.35)',
            backgroundColor: '#F4EDE0',
            alignSelf: 'center',
            width: cardW,
          }}>
          <Svg width={cardW} height={cardW * (580 / 380)} viewBox="0 0 380 580">
            <ValparaiBackdrop
              subtitle={`${trip.tripStatus === 'postponed' ? 'POSTPONED · ' : `${dateRange(trip.startDate, trip.endDate).toUpperCase()} · `}${trip.days.length} DAYS · EX-BENGALURU`}
            />

            {/* Subtle Adiyogi night glow synced to car position */}
            <Ellipse cx={308} cy={406} rx={44} ry={24} fill="#38BDF8" opacity={nightMode ? 0.28 : 0.11} />

            {/* Bengaluru Start / Finish Pin */}
            <G transform="translate(190,54)">
              <Circle cx={0} cy={0} r={9 + Math.sin(pulse) * 2.4} fill="#EA580C" opacity={0.25} />
              <Path d="M0,2 C-8,-6 -8,-16 0,-16 C8,-16 8,-6 0,2 Z" fill="#EA580C" stroke="#FFF7ED" strokeWidth={1.4} />
              <Circle cx={0} cy={-9} r={3} fill="#FFF7ED" />
            </G>

            {/* Waypoint dots with generous invisible touch targets */}
            {VALPARAI_STOPS.map((st) => {
              const isActive = st.dayIndex === selectedDay;
              return (
                <G key={st.dayIndex} onPress={() => jumpToDay(st.dayIndex)}>
                  <Circle cx={st.x} cy={st.y} r={16} fill="transparent" />
                  {isActive && <Circle cx={st.x} cy={st.y} r={10 + Math.sin(pulse) * 2.5} fill="#F59E0B" opacity={0.35} />}
                  <Circle cx={st.x} cy={st.y} r={isActive ? 6.5 : 5} fill={isActive ? '#F59E0B' : '#EA580C'} stroke="#FFFBEB" strokeWidth={2} />
                </G>
              );
            })}

            {/* Tappable day badges */}
            {VALPARAI_STOPS.map((st) => (
              <DayBadge
                key={`b-${st.dayIndex}`}
                cx={st.badgeX}
                cy={st.badgeY}
                dayIndex={st.dayIndex}
                title={st.title}
                sub={st.sub}
                active={st.dayIndex === selectedDay}
                onPress={() => jumpToDay(st.dayIndex)}
              />
            ))}

            <SuvSprite x={car.x} y={car.y} angle={car.angle} nightMode={nightMode} />
          </Svg>
        </View>
      ) : generic && car ? (
        <Card style={{ padding: space.sm, backgroundColor: '#0B1220', borderColor: colors.borderStrong }}>
          <Svg width={innerW} height={genericH} viewBox={`0 0 ${innerW} ${genericH}`}>
            <Rect x={0} y={0} width={innerW} height={genericH} rx={14} fill="#080E1A" />
            {[0.25, 0.5, 0.75].map((f) => (
              <Line key={`gx-${f}`} x1={innerW * f} y1={0} x2={innerW * f} y2={genericH} stroke="rgba(148,163,184,0.08)" strokeWidth={1} />
            ))}
            {[0.33, 0.66].map((f) => (
              <Line key={`gy-${f}`} x1={0} y1={genericH * f} x2={innerW} y2={genericH * f} stroke="rgba(148,163,184,0.08)" strokeWidth={1} />
            ))}
            <Path d={generic.road.d} stroke="#334155" strokeWidth={10} fill="none" strokeLinecap="round" />
            <Path d={generic.road.d} stroke="#F8FAFC" strokeWidth={1.3} strokeDasharray="5 5" fill="none" />
            {generic.anchors.map((a) => {
              const active = a.dayIndex === selectedDay;
              return (
                <G key={a.dayIndex} onPress={() => jumpToDay(a.dayIndex)}>
                  <Circle cx={a.x} cy={a.y} r={16} fill="transparent" />
                  {active && <Circle cx={a.x} cy={a.y} r={12 + Math.sin(pulse) * 2.5} fill={dayColor(a.dayIndex)} opacity={0.3} />}
                  <Circle cx={a.x} cy={a.y} r={active ? 8 : 6} fill={dayColor(a.dayIndex)} stroke="#080E1A" strokeWidth={1.8} />
                  <SvgText x={a.x} y={a.y - 12} fontSize={9.5} fontWeight="800" fill={colors.text} textAnchor="middle">
                    {`D${a.dayIndex}`}
                  </SvgText>
                </G>
              );
            })}
            <SuvSprite x={car.x} y={car.y} angle={car.angle} nightMode={false} />
          </Svg>
        </Card>
      ) : (
        <Card>
          <Txt v="small" color={colors.textDim}>
            Add GPS coordinates to stops to animate the route loop.
          </Txt>
        </Card>
      )}

      {/* Playback controls */}
      <Card style={{ marginTop: space.md, padding: space.md }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={space.sm}>
          <Row gap={space.xs}>
            <Pill
              small
              active={playing}
              icon={playing ? 'pause' : 'play'}
              label={playing ? 'Pause' : 'Play Drive'}
              onPress={() => {
                tap();
                targetRef.current = null;
                setPlaying((p) => !p);
              }}
            />
            <Pill
              small
              icon="speedometer-outline"
              label={`${speed}x`}
              color={colors.sky}
              onPress={() => {
                tap();
                setSpeed((s) => (s === 1 ? 2 : 1));
              }}
            />
          </Row>
          <Row gap={space.xs}>
            <Pill
              small
              icon="chevron-back"
              label="Prev"
              onPress={() => jumpToDay(trip.days[(curIdx - 1 + trip.days.length) % trip.days.length].index)}
            />
            <Pill small icon="chevron-forward" label="Next" onPress={() => jumpToDay(trip.days[(curIdx + 1) % trip.days.length].index)} />
          </Row>
        </Row>

        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.border, marginTop: space.md, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round(progress * 100)}%`, height: 6, borderRadius: 3, backgroundColor: colors.gold }} />
        </View>

        <Txt v="small" color={colors.textDim} style={{ marginTop: space.xs, fontSize: 11 }}>
          {playing ? `Auto-driving loop · focusing Day ${selectedDay}` : `Paused on Day ${selectedDay} — tap Play Drive or any Day badge`}
        </Txt>

        <Row style={{ justifyContent: 'space-between', marginTop: space.sm, flexWrap: 'wrap' }} gap={6}>
          {trip.days.map((d) => (
            <Pill
              key={d.index}
              small
              active={d.index === selectedDay}
              color={dayColor(d.index)}
              label={`D${d.index} · ${d.date.slice(8)}`}
              onPress={() => jumpToDay(d.index)}
            />
          ))}
        </Row>
      </Card>
    </>
  );
}

export default function TripFlow() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id)!;
  const isValparai = trip.id.startsWith('valparai-2026');
  const [selectedDay, setSelectedDay] = useState<number>(trip.days[0]?.index ?? 1);
  const [gentlePace, setGentlePace] = useState(false);

  const activeDay = useMemo(() => trip.days.find((d) => d.index === selectedDay) ?? trip.days[0], [trip.days, selectedDay]);
  const dayPasses = useMemo(() => (trip.passes ?? []).filter((p) => p.dayIndex === activeDay.index), [trip.passes, activeDay.index]);
  const totalStops = useMemo(() => trip.days.reduce((n, d) => n + d.stops.length, 0), [trip.days]);

  return (
    <Screen title="Live Trip Flow" subtitle={`${dateRange(trip.startDate, trip.endDate)} · ${trip.days.length} days · ${totalStops} stops`}>
      <AnimatedMapStage trip={trip} isValparai={isValparai} selectedDay={selectedDay} onSelectDay={setSelectedDay} />
      <Row gap={space.xs} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
        <Pill small active={!gentlePace} label="Full plan" onPress={() => setGentlePace(false)} />
        <Pill small active={gentlePace} icon="leaf-outline" color={colors.emerald} label="Gentle / Plan B pace" onPress={() => setGentlePace((v) => !v)} />
        <Pill small icon="medkit-outline" color={colors.rose} label="SOS / Medical" onPress={() => router.push(`/trip/${trip.id}/sos`)} />
      </Row>
      <DayDetailDeck trip={trip} day={activeDay} passes={dayPasses} gentlePace={gentlePace} />

      {trip.openQuestions && trip.openQuestions.length > 0 && (
        <Card style={{ marginTop: space.md, borderColor: colors.gold }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <Row gap={6}>
              <Icon name="alert-circle" size={16} color={colors.gold} />
              <Txt v="h3">Booking order & alerts</Txt>
            </Row>
            <Pill small label="All stays" onPress={() => router.push(`/trip/${trip.id}/stays`)} />
          </Row>
          {trip.openQuestions.slice(0, 3).map((q, i) => (
            <Txt key={i} v="small" color={colors.textDim} style={{ marginTop: i > 0 ? 4 : 0 }}>
              • {q}
            </Txt>
          ))}
        </Card>
      )}
    </Screen>
  );
}
