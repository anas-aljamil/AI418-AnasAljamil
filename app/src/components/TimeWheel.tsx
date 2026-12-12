/**
 * The booking start as two wheels, hours and minutes, like the phone's own alarm picker
 * (owner request 2026-11-18, with a screenshot of the iPhone's "Edit Alarm"). The time in the
 * band across the middle is the chosen one: scroll a wheel and it settles on a row, or tap a
 * row. The hour carries its period ("10 AM", "10 ص"), so there is no third wheel; minutes go
 * in 5-minute steps. Booked and past starts stay on the wheel, dimmed and struck through, and
 * a wheel that stops on one moves on to the nearest free start; their names say why
 * ("10:15 AM, booked").
 *
 * Better than the alarm wheel for everyone else: each wheel is a radio group, so a screen
 * reader or the keyboard picks a row directly instead of having to spin.
 *
 * Wheel, WheelFrame and useWheelSize are shared: the schedule editor's start uses the same
 * wheels on the 5-minute grid (components/TimeRangePicker.tsx, 2026-12-09; a 15-minute grid
 * until 2026-12-12).
 *
 * Start and end wheels (owner choice 2026-12-12, option C of the time picker designs): every
 * range is picked as a start and an end, each on its own pair of wheels (EndWheel), side by
 * side under "Starts" and "Ends" (WheelPair, WheelGroup), stacked when they do not fit. The
 * end wheel lists only ends after the start, so a range can never end before it starts;
 * moving the start keeps the length.
 *
 * Snapping: Android and iOS snap natively (snapToInterval); the browser build snaps with CSS
 * scroll snapping, which react-native-web does not map from snapToInterval. Either way the row
 * is read once scrolling has stopped.
 */
import { useEffect, useMemo, useRef } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import type { Slot } from '@/api/types';
import { clockText, hourText, timeOfDay } from '@/lib/format';
import { useTextFactor } from '@/settings/SettingsProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, space, touchTarget } from '@/theme/tokens';
import { Text } from './Text';

/** How long after the last scroll event a wheel counts as stopped. */
const SETTLE_MS = 140;

export interface WheelItem {
  key: string;
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
}

interface WheelProps {
  label: string;
  items: WheelItem[];
  selected: string | null;
  onSelect: (key: string) => void;
  row: number;
  rows: number;
  /** Narrower rows and smaller text, for two pairs of wheels side by side. */
  compact?: boolean;
}

/** The nearest row from `from` that can be chosen, looking both ways; null when none. */
function nearestFree(items: WheelItem[], from: number): number | null {
  for (let step = 0; step < items.length; step += 1) {
    for (const index of [from + step, from - step]) {
      if (items[index] && !items[index].disabled) return index;
    }
  }
  return null;
}

// CSS scroll snapping for the browser build (not in React Native's style types). Scroll
// anchoring is off: when rows above the chosen one go (the end wheel after a later start), the
// browser would slide the wheel up to keep the rows in view, and the wheel would read that as a
// choice (2:00 PM became 1:45 PM, found by e2e/p5.spec.ts on 2026-12-12).
const webSnap = Platform.select({
  web: { scrollSnapType: 'y mandatory', overflowAnchor: 'none' } as unknown as ViewStyle,
});
const webSnapItem = Platform.select({ web: { scrollSnapAlign: 'center' } as unknown as ViewStyle });

export function Wheel({ label, items, selected, onSelect, row, rows, compact }: WheelProps) {
  const scroller = useRef<ScrollViewInstance>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Where the wheel was last put or left, so a scroll the code made is not read as a choice.
  const shown = useRef<number | null>(null);
  const index = Math.max(
    0,
    items.findIndex((item) => item.key === selected),
  );

  // Keep the chosen row in the band: after a tap, another hour, or a new day's times.
  useEffect(() => {
    const y = index * row;
    if (shown.current !== y) {
      scroller.current?.scrollTo({ y, animated: shown.current !== null });
      shown.current = y;
    }
  }, [index, row, items]);
  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current);
    },
    [],
  );

  const land = (y: number) => {
    const target = nearestFree(items, Math.min(items.length - 1, Math.max(0, Math.round(y / row))));
    if (target === null) return;
    shown.current = y;
    if (target * row !== y) {
      scroller.current?.scrollTo({ y: target * row, animated: true });
      shown.current = target * row;
    }
    if (items[target]!.key !== selected) onSelect(items[target]!.key);
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => land(y), SETTLE_MS);
  };

  const padding = row * Math.floor(rows / 2);
  return (
    <View role="radiogroup" aria-label={label} style={compact ? styles.compactWheel : styles.wheel}>
      <ScrollView
        ref={scroller}
        style={[{ height: row * rows }, webSnap]}
        contentContainerStyle={{ paddingVertical: padding }}
        showsVerticalScrollIndicator={false}
        snapToInterval={row}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
        nestedScrollEnabled
      >
        {items.map((item, i) => {
          const chosen = i === index;
          return (
            <Pressable
              key={item.key}
              role="radio"
              aria-checked={chosen}
              aria-disabled={item.disabled}
              accessibilityLabel={item.accessibilityLabel}
              onPress={() => {
                if (!item.disabled) onSelect(item.key);
              }}
              style={[
                styles.item,
                compact ? styles.compactItem : null,
                { height: row },
                webSnapItem,
              ]}
            >
              <Text
                variant={compact ? 'body' : 'title'}
                weight={chosen ? 'semibold' : 'regular'}
                color={chosen && !item.disabled ? 'text' : 'muted'}
                style={item.disabled ? styles.unavailable : null}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

interface TimeWheelProps {
  /** The day's starts, every 5 minutes, as the API lists them. */
  slots: Slot[];
  /** The chosen start (starts_at), or null. */
  value: string | null;
  onChange: (startsAt: string) => void;
  compact?: boolean;
}

/** A wheel row's height and how many rows show: rows grow with the text, 3 at very large text. */
export function useWheelSize(): { row: number; rows: number } {
  const factor = useTextFactor();
  return { row: Math.round(touchTarget * Math.max(1, factor * 0.9)), rows: factor > 1.5 ? 3 : 5 };
}

/** Wheels side by side behind one band; the rows inside the band are the chosen value. */
export function WheelFrame({
  row,
  rows,
  compact,
  children,
}: {
  row: number;
  rows: number;
  compact?: boolean;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.frame}>
      <View
        pointerEvents="none"
        style={[
          styles.band,
          {
            top: row * Math.floor(rows / 2),
            height: row,
            backgroundColor: colors.tint,
            borderColor: colors.line,
          },
        ]}
      />
      <View style={[styles.wheels, compact ? styles.compactWheels : null]}>{children}</View>
    </View>
  );
}

export function TimeWheel({ slots, value, onChange, compact }: TimeWheelProps) {
  const { t } = useTranslation();
  const { row, rows } = useWheelSize();

  const chosen = slots.find((slot) => slot.starts_at === value) ?? null;
  const hourOf = (slot: Slot) => slot.local_time.slice(0, 2);
  const currentHour = chosen ? hourOf(chosen) : slots[0] ? hourOf(slots[0]) : null;

  const hours = useMemo<WheelItem[]>(() => {
    const seen = new Map<string, boolean>();
    for (const slot of slots)
      seen.set(hourOf(slot), (seen.get(hourOf(slot)) ?? false) || slot.available);
    return [...seen].map(([hour, free]) => {
      const text = hourText(Number(hour), t);
      return {
        key: hour,
        label: text,
        accessibilityLabel: free ? text : t('booking.hour_full', { hour: text }),
        disabled: !free,
      };
    });
  }, [slots, t]);

  const minutes = useMemo<WheelItem[]>(
    () =>
      slots
        .filter((slot) => hourOf(slot) === currentHour)
        .map((slot) => {
          const time = clockText(slot.local_time, t);
          return {
            key: slot.starts_at,
            label: slot.local_time.slice(3, 5),
            accessibilityLabel: slot.available
              ? time
              : t(
                  slot.reason === 'past'
                    ? 'booking.option_past'
                    : slot.reason === 'short'
                      ? 'booking.option_short'
                      : 'booking.option_taken',
                  { time },
                ),
            disabled: !slot.available,
          };
        }),
    [slots, currentHour, t],
  );

  // A new hour keeps the minutes if that start is free, else takes the hour's first free one.
  const chooseHour = (hour: string) => {
    const inHour = slots.filter((slot) => hourOf(slot) === hour);
    const sameMinute =
      chosen &&
      inHour.find((slot) => slot.local_time.slice(3, 5) === chosen.local_time.slice(3, 5));
    const next = sameMinute?.available ? sameMinute : inHour.find((slot) => slot.available);
    if (next) onChange(next.starts_at);
  };

  return (
    <WheelFrame row={row} rows={rows} compact={compact}>
      <Wheel
        label={t(compact ? 'time_picker.start_hour' : 'booking.wheel_hour')}
        items={hours}
        selected={currentHour}
        onSelect={chooseHour}
        row={row}
        rows={rows}
        compact={compact}
      />
      <Wheel
        label={t(compact ? 'time_picker.start_minutes' : 'booking.wheel_minutes')}
        items={minutes}
        selected={chosen?.starts_at ?? null}
        onSelect={onChange}
        row={row}
        rows={rows}
        compact={compact}
      />
    </WheelFrame>
  );
}

const DAY = 24 * 60;
/** An end's hour, counting on past midnight (25 is 1 AM the next day): one row per hour. */
const endHour = (end: number) => Math.floor(end / 60);

/** "10:30 AM", or "2:00 AM the next day" for an end past midnight (minutes from the start's day). */
export function endText(end: number, t: TFunction): string {
  const time = clockText(timeOfDay(end), t);
  return end >= DAY ? t('time_picker.next_day', { time }) : time;
}

interface EndWheelProps {
  /** Every end that may be chosen, in minutes from the start day's midnight, ascending. */
  ends: number[];
  /** The chosen end, one of `ends`. */
  value: number;
  onChange: (end: number) => void;
}

/**
 * The end of a range on an hour wheel and a minute wheel, compact, beside the start's wheels.
 * Only ends after the start are listed; past midnight (closed message hours) the rows are the
 * next day's, which their names say.
 */
export function EndWheel({ ends, value, onChange }: EndWheelProps) {
  const { t } = useTranslation();
  const { row, rows } = useWheelSize();
  const current = endHour(value);

  const hours = useMemo<WheelItem[]>(
    () =>
      [...new Set(ends.map(endHour))].map((hour) => {
        const text = hourText(hour % 24, t);
        return {
          key: String(hour),
          label: text,
          accessibilityLabel: hour >= 24 ? t('time_picker.next_day', { time: text }) : text,
          disabled: false,
        };
      }),
    [ends, t],
  );
  const minutes = useMemo<WheelItem[]>(
    () =>
      ends
        .filter((end) => endHour(end) === current)
        .map((end) => ({
          key: String(end),
          label: String(end % 60).padStart(2, '0'),
          accessibilityLabel: endText(end, t),
          disabled: false,
        })),
    [ends, current, t],
  );

  // Another hour keeps the minutes when that end exists, else takes the nearest one in it.
  const chooseHour = (key: string) => {
    const inHour = ends.filter((end) => endHour(end) === Number(key));
    const next = inHour.find((end) => end % 60 === value % 60) ?? inHour[inHour.length - 1];
    if (next !== undefined) onChange(next);
  };

  return (
    <WheelFrame row={row} rows={rows} compact>
      <Wheel
        label={t('time_picker.end_hour')}
        items={hours}
        selected={String(current)}
        onSelect={chooseHour}
        row={row}
        rows={rows}
        compact
      />
      <Wheel
        label={t('time_picker.end_minutes')}
        items={minutes}
        selected={String(value)}
        onSelect={(key) => onChange(Number(key))}
        row={row}
        rows={rows}
        compact
      />
    </WheelFrame>
  );
}

/** One side of a range: its name and chosen time over its wheels ("Starts" / "10:00 AM"). */
export function WheelGroup({
  title,
  value,
  children,
}: {
  title: string;
  /** The chosen time; left out while there is none. */
  value?: string;
  children: React.ReactNode;
}) {
  const factor = useTextFactor();
  return (
    // Wide enough for two compact wheels; narrower than that, the two groups stack.
    <View style={[styles.group, { minWidth: Math.round(COMPACT_WHEEL * 2 * factor) }]}>
      <View>
        <Text variant="caption" color="muted">
          {title}
        </Text>
        {value ? (
          <Text variant="title" accessibilityLiveRegion="polite">
            {value}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** The start and end groups side by side, wrapping onto two rows when they do not fit. */
export function WheelPair({ children }: { children: React.ReactNode }) {
  return <View style={styles.pair}>{children}</View>;
}

/** A compact wheel's width at the normal text size: "10 AM" and some room. */
const COMPACT_WHEEL = 64;

const styles = StyleSheet.create({
  frame: { justifyContent: 'center' },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderRadius: radii.input,
    borderWidth: StyleSheet.hairlineWidth,
  },
  wheels: { flexDirection: 'row', justifyContent: 'center', gap: space.xl },
  compactWheels: { gap: space.xxs },
  wheel: { flexGrow: 0, minWidth: touchTarget * 2 },
  compactWheel: { flex: 1 },
  item: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  compactItem: { paddingHorizontal: space.xxs },
  // Bottom-aligned, so the wheels line up when one side's time takes two lines.
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: space.md },
  group: { flexGrow: 1, flexBasis: 0, gap: space.xs },
  unavailable: { textDecorationLine: 'line-through' },
});
