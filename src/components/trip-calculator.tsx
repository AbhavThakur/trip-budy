import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Pill, Row, Txt } from '@/components/ui';
import { tap } from '@/lib/haptics';
import { inr } from '@/lib/money';
import { defaultRoadDistanceKm, estimateRoadTripCost } from '@/lib/trip-calc';
import { colors, font, radius, space } from '@/theme';
import type { Trip } from '@/types/trip';

interface Props {
  trip: Trip;
  staysAndOtherInr: number;
  onApplyBudget: (v: {
    transportInr: number;
    foodInr: number;
    transportNote: string;
    foodNote: string;
  }) => void;
}

const MILEAGE_PRESETS = [12, 14, 15, 16, 18, 20];
const FUEL_PRESETS = [95, 102, 108];
const FOOD_PRESETS = [400, 600, 900];
const BUFFER_PRESETS = [0, 10, 20];

const num = (s: string) => {
  const n = Number.parseFloat(s.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

function NumInput({
  label,
  value,
  onChangeText,
  unit,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  unit?: string;
}) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Txt v="tiny" color={colors.textDim}>
        {label}
      </Txt>
      <View style={styles.inputWrap}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={colors.textMute}
          style={[font.mono, styles.input]}
          selectTextOnFocus
        />
        {unit ? (
          <Txt v="small" color={colors.textDim}>
            {unit}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

/** Pre-trip petrol, FASTag toll & food estimator for road trips. */
export function RoadTripCalculator({ trip, staysAndOtherInr, onApplyBudget }: Props) {
  const baseKm = defaultRoadDistanceKm(trip);
  const travelers = Math.max(1, trip.travelers.length);
  const days = Math.max(1, trip.days.length);

  const [distance, setDistance] = useState(String(baseKm));
  const [bufferPct, setBufferPct] = useState(10);
  const [mileage, setMileage] = useState('15');
  const [fuelPrice, setFuelPrice] = useState('102');
  const [tolls, setTolls] = useState(trip.id.startsWith('valparai-2026') ? '1400' : '0');
  const [foodPerDay, setFoodPerDay] = useState('600');

  const mileageVal = Math.max(1, num(mileage) || 15);
  const fuelPriceVal = num(fuelPrice);
  const tollsVal = num(tolls);
  const foodPerDayVal = num(foodPerDay);

  const res = estimateRoadTripCost({
    distanceKm: num(distance),
    bufferPct,
    mileageKmPerL: mileageVal,
    fuelPriceInr: fuelPriceVal,
    tollsInr: tollsVal,
    foodPerPersonDayInr: foodPerDayVal,
    travelers,
    days,
  });

  const grandTotal = staysAndOtherInr + res.transportTotalInr + res.foodTotalInr;
  const perPerson = Math.round(grandTotal / travelers);

  const handleApply = () => {
    tap();
    onApplyBudget({
      transportInr: res.transportTotalInr,
      foodInr: res.foodTotalInr,
      transportNote: `${res.effectiveKm} km @ ${mileageVal} km/L (${res.litres} L × ₹${Math.round(fuelPriceVal)}/L) + ${inr(Math.round(tollsVal))} tolls`,
      foodNote: `${travelers} travelers × ${days} days @ ${inr(Math.round(foodPerDayVal))}/person/day`,
    });
  };

  return (
    <View style={{ gap: space.md }}>
      <Row gap={space.sm}>
        <NumInput label="Trip distance" value={distance} onChangeText={setDistance} unit="km" />
        <NumInput label="Car average" value={mileage} onChangeText={setMileage} unit="km/L" />
      </Row>

      <View style={{ gap: 6 }}>
        <Txt v="tiny" color={colors.textDim}>
          Ghat & local detour buffer
        </Txt>
        <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
          {BUFFER_PRESETS.map((b) => (
            <Pill
              key={b}
              small
              label={b === 0 ? 'Exact km' : `+${b}%`}
              active={bufferPct === b}
              onPress={() => setBufferPct(b)}
            />
          ))}
        </Row>
      </View>

      <View style={{ gap: 6 }}>
        <Txt v="tiny" color={colors.textDim}>
          Mileage presets (km/L)
        </Txt>
        <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
          {MILEAGE_PRESETS.map((m) => (
            <Pill
              key={m}
              small
              label={`${m}`}
              active={Math.round(num(mileage)) === m}
              onPress={() => setMileage(String(m))}
            />
          ))}
        </Row>
      </View>

      <Row gap={space.sm}>
        <NumInput label="Petrol price" value={fuelPrice} onChangeText={setFuelPrice} unit="₹/L" />
        <NumInput label="FASTag tolls" value={tolls} onChangeText={setTolls} unit="₹" />
      </Row>

      <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
        {FUEL_PRESETS.map((p) => (
          <Pill
            key={p}
            small
            label={`₹${p}/L`}
            active={Math.round(num(fuelPrice)) === p}
            onPress={() => setFuelPrice(String(p))}
          />
        ))}
      </Row>

      <View style={{ gap: 6 }}>
        <NumInput
          label={`Food & tea (${travelers}p × ${days}d)`}
          value={foodPerDay}
          onChangeText={setFoodPerDay}
          unit="₹/p/d"
        />
        <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
          {FOOD_PRESETS.map((f) => (
            <Pill
              key={f}
              small
              label={`₹${f}/day`}
              active={Math.round(num(foodPerDay)) === f}
              onPress={() => setFoodPerDay(String(f))}
            />
          ))}
        </Row>
      </View>

      <Card style={{ backgroundColor: colors.surface, gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt v="small" color={colors.textDim}>
            Petrol ({res.litres} L for {res.effectiveKm} km)
          </Txt>
          <Txt v="h3" style={font.mono}>
            {inr(res.fuelCostInr)}
          </Txt>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt v="small" color={colors.textDim}>
            Fuel + FASTag tolls
          </Txt>
          <Txt v="h3" color={colors.gold} style={font.mono}>
            {inr(res.transportTotalInr)}
          </Txt>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt v="small" color={colors.textDim}>
            Food & snacks ({travelers}p × {days}d)
          </Txt>
          <Txt v="h3" color={colors.emerald} style={font.mono}>
            {inr(res.foodTotalInr)}
          </Txt>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt v="small" color={colors.textDim}>
            Stays, passes & entries
          </Txt>
          <Txt v="small" style={font.mono}>
            {inr(staysAndOtherInr)}
          </Txt>
        </Row>
        <View style={styles.divider} />
        <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <View>
            <Txt v="tiny" color={colors.textDim}>
              Estimated trip total
            </Txt>
            <Txt v="small" color={colors.textDim}>
              {inr(perPerson)} per person
            </Txt>
          </View>
          <Txt v="h1" color={colors.gold} style={font.mono}>
            {inr(grandTotal)}
          </Txt>
        </Row>
      </Card>

      <Button label="Apply to Budget Plan" icon="checkmark-circle" onPress={handleApply} />
    </View>
  );
}

const styles = StyleSheet.create({
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.xs,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    padding: 0,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 2,
  },
});
