/**
 * A weekly time range on the 15-minute grid, picked as a start and a length. The start is two
 * scroll wheels, hours and minutes, like the phone's alarm (owner request 2026-12-09, with a
 * screenshot of the old start menu's grid of chips; components/TimeWheel.tsx): the hour wheel
 * carries its period ("9 AM", "9 ص") and the minute wheel has :00, :15, :30 and :45. The length
 * is a menu that lists every length that fits, each with its end ("1 hour 30 minutes, until
 * 9:30 AM"). The end follows from the two, so a range can never end before it starts.
 * (2026-11-11 to 2026-12-09 the start was a menu too; before that, rows of chips.)
 *
 * Values stay "HH:MM" on the 24-hour clock, as the API stores them.
 * - Same-day ranges (timetable, booking times) offer starts from 7 AM to 9:45 PM and end by
 *   11:45 PM.
 * - Overnight ranges (closed message hours) offer every start and may run past midnight, up to
 *   a whole day, which is stored as an end equal to the start.
 */
import { StyleSheet, View } from 'react-native';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { clockText, durationText, hourText, minutesOfDay, timeOfDay } from '@/lib/format';
import { space } from '@/theme/tokens';
import { MenuPicker } from './MenuPicker';
import { Text } from './Text';
import { Wheel, WheelFrame, useWheelSize, type WheelItem } from './TimeWheel';

const STEP = 15;
const DAY = 24 * 60;
/** The latest end of a same-day range (the API needs the end after the start, same day). */
const LAST_END = DAY - STEP;
const FIRST_WORK_START = 7 * 60;
const LAST_WORK_START = 21 * 60 + 45;

export interface TimeRange {
  start_time: string;
  end_time: string;
}

interface TimeRangePickerProps {
  value: TimeRange;
  onChange: (value: TimeRange) => void;
  /** The range may run past midnight, up to a whole day (closed message hours). */
  overnight?: boolean;
}

/** The length of a range in minutes; overnight, an end at or before the start is the next day. */
export function rangeLength({ start_time, end_time }: TimeRange, overnight: boolean): number {
  const length = minutesOfDay(end_time) - minutesOfDay(start_time);
  if (overnight) return length > 0 ? length : length + DAY;
  return Math.max(STEP, length);
}

/** "2 hours, until 12:00 PM", "12 hours, until 8:00 AM the next day" or "All day". */
export function lengthText(start: number, length: number, t: TFunction): string {
  if (length === DAY) return t('schedule.whole_day');
  return t(start + length > DAY ? 'time_picker.until_next_day' : 'time_picker.until', {
    length: durationText(length, t),
    end: clockText(timeOfDay(start + length), t),
  });
}

export function TimeRangePicker({ value, onChange, overnight = false }: TimeRangePickerProps) {
  const { t } = useTranslation();
  const { row, rows } = useWheelSize();
  const start = minutesOfDay(value.start_time);
  const length = rangeLength(value, overnight);
  const maxLength = (from: number) => (overnight ? DAY : LAST_END - from);

  const set = (nextStart: number, nextLength: number) => {
    const fitted = Math.max(STEP, Math.min(nextLength, maxLength(nextStart)));
    onChange({ start_time: timeOfDay(nextStart), end_time: timeOfDay(nextStart + fitted) });
  };

  // A start saved before outside 7 AM-9:45 PM still shows, so the current value is listed.
  const starts: number[] = [];
  for (let at = 0; at < DAY; at += STEP) {
    const inHours = overnight || (at >= FIRST_WORK_START && at <= LAST_WORK_START);
    if (inHours || at === start) starts.push(at);
  }
  const hourOf = (at: number) => Math.floor(at / 60);
  const hours: WheelItem[] = [...new Set(starts.map(hourOf))].map((hour) => {
    const text = hourText(hour, t);
    return { key: String(hour), label: text, accessibilityLabel: text, disabled: false };
  });
  const minutes: WheelItem[] = starts
    .filter((at) => hourOf(at) === hourOf(start))
    .map((at) => ({
      key: String(at),
      label: timeOfDay(at).slice(3, 5),
      accessibilityLabel: clockText(timeOfDay(at), t),
      disabled: false,
    }));
  // Another hour keeps the minutes when that start exists, else takes the hour's first start.
  const chooseHour = (key: string) => {
    const inHour = starts.filter((at) => hourOf(at) === Number(key));
    const next = inHour.find((at) => at % 60 === start % 60) ?? inHour[0];
    if (next !== undefined) set(next, length);
  };

  const lengths: number[] = [];
  for (let option = STEP; option <= maxLength(start); option += STEP) lengths.push(option);

  return (
    <View style={styles.wrap}>
      <View style={styles.start}>
        <Text variant="label" weight="semibold">
          {t('schedule.start')}
          {'  '}
          <Text variant="label" color="muted">
            {clockText(value.start_time, t)}
          </Text>
        </Text>
        <WheelFrame row={row} rows={rows}>
          <Wheel
            label={t('booking.wheel_hour')}
            items={hours}
            selected={String(hourOf(start))}
            onSelect={chooseHour}
            row={row}
            rows={rows}
          />
          <Wheel
            label={t('booking.wheel_minutes')}
            items={minutes}
            selected={String(start)}
            onSelect={(key) => set(Number(key), length)}
            row={row}
            rows={rows}
          />
        </WheelFrame>
      </View>
      <MenuPicker
        label={t('time_picker.length')}
        value={String(length)}
        onChange={(chosen) => set(start, Number(chosen))}
        placeholder={lengthText(start, length, t)}
        options={lengths.map((option) => ({
          value: String(option),
          label: lengthText(start, option, t),
        }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  start: { gap: space.xs },
});
