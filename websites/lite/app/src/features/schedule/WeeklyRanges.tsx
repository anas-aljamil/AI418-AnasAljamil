/**
 * Booking times (owner decisions 2026-11-07), edited like the timetable: a week view
 * (WeekAgenda) and a sheet to add, change or delete one. A line at the top says what holds now
 * ("Students can book now, until 12:00 PM"), and each booking time says whether it falls in
 * office hours. Students can book only inside booking times (Sunday-Thursday), whether they
 * fall in office hours or not; no booking times means nobody can book. Overlaps are refused by
 * the API. They are picked as days, a start and a length (TimeRangePicker); a new one may go
 * on several days at once.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import CalendarCheck from 'lucide-react-native/icons/calendar-check';
import Plus from 'lucide-react-native/icons/plus';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import {
  useDeleteRange,
  useMyRanges,
  useMySchedule,
  useSaveRange,
  type RangeInput,
  type WeeklyRange,
} from '@/api/queries';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { ConfirmSheet } from '@/components/ConfirmSheet';
import { SkeletonRow } from '@/components/Placeholders';
import { Text } from '@/components/Text';
import { TimeRangePicker, type TimeRange } from '@/components/TimeRangePicker';
import { useToast } from '@/components/Toast';
import { SectionError } from '@/features/home/HomeParts';
import { errorKey } from '@/lib/errors';
import { occursOn } from '@/lib/dates';
import { clockText, daysText, timeOfDay } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { WeekAgenda } from './WeekAgenda';
import {
  current,
  DAY,
  overlap,
  span,
  stretches,
  untilNext,
  weekMinute,
  type DatedRange,
} from './week';
import {
  saveWhen,
  SkipDates,
  whenError,
  whenLine,
  whenOf,
  WhenPicker,
  type WhenDraft,
} from './WhenPicker';

const WORKING_DAYS = [0, 1, 2, 3, 4];
const DEFAULTS = { start_time: '10:00', end_time: '11:00' };

/** "10:00 AM–12:00 PM". */
export function rangeLine(
  range: Pick<RangeInput, 'start_time' | 'end_time'>,
  t: TFunction,
): string {
  return t('schedule.range_line', {
    start: clockText(range.start_time, t),
    end: clockText(range.end_time, t),
  });
}
/**
 * "10:00 AM" ("today at 10:00 AM" with todayKey), "tomorrow at 8:00 AM" or "Sunday at 8:00 AM":
 * a week minute seen from `at`.
 */
export function atText(
  target: number,
  at: number,
  t: TFunction,
  todayKey = 'schedule.at_today',
): string {
  const time = clockText(timeOfDay(target % DAY), t);
  const days = Math.floor(target / DAY) - Math.floor(at / DAY);
  if (days === 0) return t(todayKey, { time });
  if (days === 1) return t('schedule.at_tomorrow', { time });
  return t('schedule.at_day', { day: t(`weekday.${Math.floor(target / DAY) % 7}`), time });
}

/**
 * What holds now for booking times, as one sentence. Looks at the actual dates from today to a
 * week ahead (dated rows and skipped dates count).
 */
export function nowLine(ranges: DatedRange[], now: Date, t: TFunction): string {
  const at = weekMinute(now);
  const stretched = stretches(ranges, now);
  const live = current(stretched, at);
  const next = untilNext(stretched, at);
  if (ranges.length === 0) return t('schedule.booking_none');
  if (live) return t('schedule.booking_open_now', { when: atText(live.to, at, t) });
  if (next === null) return t('schedule.booking_later');
  return t('schedule.booking_next', { when: atText(at + next, at, t, 'schedule.today_at') });
}

export function WeeklyRanges() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const ranges = useMyRanges();
  // Booking times say whether they fall in office hours.
  const schedule = useMySchedule();
  const now = useNow(60_000);
  const [editing, setEditing] = useState<{ id: number | null; range: RangeInput } | null>(null);

  // A weekly booking time is compared with the weekly office hours of its day, a dated one with
  // the office hours that happen on its date.
  const officeNote = (range: WeeklyRange): string | null => {
    if (!schedule.data) return null;
    const mine = span(range);
    const part = { from: mine.start, to: mine.start + mine.length };
    const inside = schedule.data
      .filter(
        (b) =>
          b.kind === 'office_hours' &&
          (range.on_date !== null
            ? occursOn(b, range.on_date)
            : b.on_date === null && b.day_of_week === range.day_of_week),
      )
      .reduce((sum, b) => {
        const theirs = span(b);
        return sum + overlap(part, { from: theirs.start, to: theirs.start + theirs.length });
      }, 0);
    if (inside === 0) return t('schedule.outside_office');
    return inside >= part.to - part.from
      ? t('schedule.inside_office')
      : t('schedule.partly_office');
  };

  return (
    <>
      <Text color="muted">{t('schedule.booking_intro')}</Text>
      {ranges.data ? (
        <Text weight="medium" accessibilityLiveRegion="polite">
          {nowLine(ranges.data, now, t)}
        </Text>
      ) : null}
      <View style={styles.start}>
        <Button
          label={t('schedule.add_period')}
          icon={<Plus color={colors.onPrimary} size={20} strokeWidth={2} />}
          onPress={() =>
            setEditing({
              id: null,
              range: { day_of_week: 0, on_date: null, ends_on: null, ...DEFAULTS },
            })
          }
        />
      </View>

      {ranges.data === undefined && !ranges.error ? (
        <SkeletonRow />
      ) : ranges.error ? (
        <SectionError message={t(errorKey(ranges.error))} onRetry={() => ranges.refetch()} />
      ) : (
        <WeekAgenda
          days={WORKING_DAYS}
          overview
          items={(ranges.data ?? []).map((range) => ({
            key: String(range.id),
            range,
            title: t('schedule.booking_time'),
            note: officeNote(range),
            color: colors.primary,
            pattern: 'solid',
            icon: <CalendarCheck color={colors.primary} size={20} strokeWidth={1.75} />,
            onPress: () => setEditing({ id: range.id, range }),
          }))}
        />
      )}

      {editing ? (
        <RangeSheet
          key={editing.id ?? 'new'}
          id={editing.id}
          initial={editing.range}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

interface RangeSheetProps {
  id: number | null;
  initial: RangeInput;
  onClose: () => void;
}

function RangeSheet({ id, initial, onClose }: RangeSheetProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const save = useSaveRange();
  const remove = useDeleteRange();
  const [when, setWhen] = useState<WhenDraft>(whenOf(initial));
  // The saved item as the list has it now, for its skipped dates.
  const live = useMyRanges().data?.find((r) => r.id === id);
  const [times, setTimes] = useState<TimeRange>({
    start_time: initial.start_time,
    end_time: initial.end_time,
  });
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const missing = whenError(when);
  const line = (draft: WhenDraft, range: TimeRange) => whenLine(draft, rangeLine(range, t), t);

  const submit = async () => {
    setShowErrors(true);
    if (missing) return;
    setServerError(null);
    setSaving(true);
    const result = await saveWhen(
      when,
      (fields) => save.mutateAsync({ id, range: { ...fields, ...times } }),
      t,
    );
    setSaving(false);
    if (result.failed.length === 0) {
      toast(t('schedule.period_saved'));
      onClose();
      return;
    }
    // Keep only the days that still need saving, so trying again does not add duplicates.
    if (result.saved.length > 0)
      toast(t('schedule.saved_for', { days: daysText(result.saved, t) }));
    setWhen({ ...when, days: result.failed });
    setServerError(result.message);
  };

  const confirmDelete = () => {
    if (id === null) return;
    remove.mutate(id, {
      onSuccess: () => {
        toast(t('schedule.period_deleted'));
        onClose();
      },
      onError: (error) => {
        setConfirming(false);
        setServerError(t(errorKey(error)));
      },
    });
  };

  return (
    <>
      <BottomSheet
        visible={!confirming}
        title={t(id === null ? 'schedule.new_period_title' : 'schedule.edit_period_title')}
        onClose={onClose}
      >
        <WhenPicker
          value={when}
          onChange={setWhen}
          multiple={id === null}
          showErrors={showErrors}
        />
        <TimeRangePicker value={times} onChange={setTimes} />
        {!missing ? (
          <Text weight="medium" accessibilityLiveRegion="polite">
            {line(when, times)}
          </Text>
        ) : null}
        <View accessibilityLiveRegion="polite" role={serverError ? 'alert' : undefined}>
          {serverError ? <Text color="danger">{serverError}</Text> : null}
        </View>
        <Button label={t('schedule.save_period')} onPress={submit} disabled={saving} block />
        {id !== null && live && live.day_of_week !== null && when.repeat !== 'once' ? (
          <SkipDates path="booking-periods" id={id} row={live} />
        ) : null}
        {id !== null ? (
          <Button
            variant="danger"
            label={t('schedule.delete_period')}
            onPress={() => setConfirming(true)}
            block
          />
        ) : null}
      </BottomSheet>
      <ConfirmSheet
        visible={confirming}
        title={t('schedule.confirm_delete_period_title')}
        body={t('schedule.confirm_delete_period_body', { line: line(whenOf(initial), initial) })}
        confirmLabel={t('schedule.delete_period')}
        cancelLabel={t('common.cancel')}
        onConfirm={confirmDelete}
        onCancel={() => setConfirming(false)}
        busy={remove.isPending}
      />
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.xs },
  start: { alignItems: 'flex-start' },
});
