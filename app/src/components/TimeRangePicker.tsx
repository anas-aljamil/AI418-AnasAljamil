/**
 * A weekly time range on the 5-minute grid, picked as a start and an end, each on an hour
 * wheel and a minute wheel, side by side under "Starts" and "Ends" (owner choice 2026-12-12,
 * option C of the time picker designs, components/TimeWheel.tsx). The end wheel lists only
 * ends after the start, so a range can never end before it starts; moving the start keeps the
 * length. The length is shown under the wheels. (2026-12-09 to 2026-12-12 the end was a menu
 * of lengths, "1 hour 30 minutes, until 9:30 AM"; before that, menus and rows of chips.)
 *
 * Values stay "HH:MM" on the 24-hour clock, as the API stores them, on the 5-minute grid
 * (owner decision 2026-12-12; a 15-minute grid before, so the minute wheels went 00, 15, 30, 45).
 * - Same-day ranges (timetable, booking times) offer starts from 7 AM to 9:55 PM and end by
 *   11:55 PM.
 * - Overnight ranges (closed message hours) offer every start and may run past midnight, up to
 *   a whole day, which is stored as an end equal to the start.
 */
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { clockText, durationText, hourText, minutesOfDay, timeOfDay } from '@/lib/format';
import { space } from '@/theme/tokens';
import { Text } from './Text';
import {
  EndWheel,
  Wheel,
  WheelFrame,
  WheelGroup,
  WheelPair,
  endText,
  useWheelSize,
  type WheelItem,
} from './TimeWheel';

const STEP = 5;
const DAY = 24 * 60;
/** The latest end of a same-day range (the API needs the end after the start, same day). */
const LAST_END = DAY - STEP;
const FIRST_WORK_START = 7 * 60;
const LAST_WORK_START = 21 * 60 + 55;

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

  // A start saved before outside 7 AM-9:55 PM still shows, so the current value is listed.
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

  const ends: number[] = [];
  for (let end = start + STEP; end <= start + maxLength(start); end += STEP) ends.push(end);

  return (
    <View style={styles.wrap}>
      <WheelPair>
        <WheelGroup title={t('time_picker.starts')} value={clockText(value.start_time, t)}>
          <WheelFrame row={row} rows={rows} compact>
            <Wheel
              label={t('time_picker.start_hour')}
              items={hours}
              selected={String(hourOf(start))}
              onSelect={chooseHour}
              row={row}
              rows={rows}
              compact
            />
            <Wheel
              label={t('time_picker.start_minutes')}
              items={minutes}
              selected={String(start)}
              onSelect={(key) => set(Number(key), length)}
              row={row}
              rows={rows}
              compact
            />
          </WheelFrame>
        </WheelGroup>
        <WheelGroup title={t('time_picker.ends')} value={endText(start + length, t)}>
          <EndWheel
            ends={ends}
            value={start + length}
            onChange={(end) => set(start, end - start)}
          />
        </WheelGroup>
      </WheelPair>
      <Text weight="medium" color="muted" style={styles.length}>
        {length === DAY ? t('schedule.whole_day') : durationText(length, t)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  length: { textAlign: 'center' },
});
