/**
 * Booking (DESIGN.md 7.5): a bottom sheet with a calendar of this week and next (Sunday to
 * Thursday, owner request 2026-11-11; days without a booking time are dimmed), the free
 * stretches of that day, a start and an end on any 5-minute step, each on an hour wheel and a
 * minute wheel like the phone's alarm, side by side (owner choice 2026-12-12, option C of the
 * time picker designs; the start wheels since 2026-11-18, before that a menu). The day's first
 * free start is chosen to begin with, ending 15 minutes later; the end wheel lists only ends
 * before the next booking or the end of the booking time, and moving the start keeps the
 * length. (2026-11-18 to 2026-12-12 the length was folded behind "Change length": a stepper
 * and one-tap lengths.) Then optional topic and note, a summary, then
 * the one orchestrated moment: the door opens, a check appears, "Booked with Dr. X, Sunday
 * 10:30", and a success haptic.
 *
 * Times come from the professor's booking times, which may lie outside office hours; days
 * without one are dimmed. Steps from the profile: Book, (day, defaulted to the first day with
 * a booking time, weekly or dated), start, confirm. Unavailable starts stay on the wheel,
 * dimmed, and say why ("10:15 AM, booked"). An error never clears the day, topic or note; a
 * time that was just taken by someone else moves to the first free one.
 */
import { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Platform, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import Check from 'lucide-react-native/icons/check';

import { ApiError } from '@/api/client';
import { useBook, useSlots } from '@/api/queries';
import type { Appointment, ProfessorDetail, Slot, Topic } from '@/api/types';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Calendar } from '@/components/Calendar';
import { Chip } from '@/components/Chip';
import { TallDoor } from '@/components/TallDoor';
import { NextAppointmentCard } from '@/features/home/HomeParts';
import { SkeletonRow } from '@/components/Placeholders';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { EndWheel, TimeWheel, WheelGroup, WheelPair, endText } from '@/components/TimeWheel';
import { insetEnd } from '@/lib/direction';
import { errorKey } from '@/lib/errors';
import { todayKey } from '@/lib/dates';
import { bookingDays, clockText, durationText, minutesOfDay, whenText } from '@/lib/format';
import { officeText, professorName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { space, type Language } from '@/theme/tokens';
import { fitLength, freeWindows, STEP } from './times';

/** The ticket arrives once the door has swung open (TallDoor's doorOpen duration). */
const TICKET_DELAY = 420;

const TOPICS: Topic[] = ['assignment', 'exam_review', 'advising', 'other'];
/** The length offered first, as the API's default (no per-professor usual length). */
const DEFAULT_MINUTES = 15;

interface BookingSheetProps {
  professor: ProfessorDetail;
  visible: boolean;
  onClose: () => void;
  /** Open on this date (a booking time tapped on the profile); otherwise the first day. */
  initialDay?: string | null;
}

export function BookingSheet({ professor, visible, onClose, initialDay }: BookingSheetProps) {
  const { t, i18n } = useTranslation();
  const language: Language = i18n.language === 'ar' ? 'ar' : 'en';
  const name = professorName(professor, language, t);
  const days = useMemo(() => bookingDays(new Date()), []);
  // The calendar's days with a booking time (weekly or dated), from the profile.
  const bookable = new Set(professor.booking_days);
  const [day, setDay] = useState(
    initialDay && bookable.has(initialDay)
      ? initialDay
      : ((days.find((d) => bookable.has(d.date)) ?? days[0])?.date ?? null),
  );
  // The start the student turned the wheel to; until then the day's first free start.
  const [picked, setPicked] = useState<Slot | null>(null);
  // The length the end wheel gives (end minus start); until then the usual length (both fitted).
  const [length, setLength] = useState<number | null>(null);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [booked, setBooked] = useState<Appointment | null>(null);
  const slots = useSlots(professor.professor_id, visible ? day : null);
  const book = useBook();

  const close = () => {
    onClose();
    // A new booking starts fresh; an unfinished one keeps its choices while the sheet is open.
    if (booked) {
      setBooked(null);
      setPicked(null);
      setLength(null);
      setTopic(null);
      setNote('');
    }
    setMessage(null);
  };

  const chooseDay = (date: string) => {
    setDay(date);
    setPicked(null);
    setMessage(null);
  };

  const daySlots = slots.data?.slots ?? [];
  // A start that has just been taken falls back to the first free one, which the wheel shows.
  const slot =
    (picked && daySlots.find((s) => s.starts_at === picked.starts_at && s.available)) ||
    (daySlots.find((s) => s.available) ?? null);
  const windows = freeWindows(daySlots);
  const usual = slots.data?.default_minutes ?? DEFAULT_MINUTES;
  const minutes = slot ? fitLength(length ?? usual, slot.max_minutes) : 0;
  // Ends after the start, every 5 minutes up to the longest free length, in minutes of the day.
  const startMinute = slot ? minutesOfDay(slot.local_time) : 0;
  const ends: number[] = [];
  if (slot)
    for (let end = startMinute + STEP; end <= startMinute + slot.max_minutes; end += STEP)
      ends.push(end);
  const listSeparator = language === 'ar' ? '، ' : ', ';
  const chooseSlot = (startsAt: string) => {
    const option = daySlots.find((s) => s.starts_at === startsAt && s.available);
    if (!option) return;
    setPicked(option);
    setMessage(null);
  };

  const confirm = () => {
    if (!slot) return;
    setMessage(null);
    book.mutate(
      {
        professor_id: professor.professor_id,
        starts_at: slot.starts_at,
        minutes,
        topic,
        note: note.trim() || null,
      },
      {
        onSuccess: (appointment) => {
          setBooked(appointment);
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
              () => undefined,
            );
          }
        },
        onError: (error) => {
          setMessage(t(errorKey(error)));
          // The times reload with the professor's data after every booking attempt.
          if (error instanceof ApiError && error.code === 'SLOT_TAKEN') setPicked(null);
        },
      },
    );
  };

  const when = slot ? whenText(new Date(slot.starts_at), new Date(), t) : '';

  return (
    <BottomSheet visible={visible} title={t('booking.title', { name })} onClose={close}>
      {booked ? (
        <BookedMoment
          appointment={booked}
          text={t('booking.booked', {
            name,
            when: whenText(new Date(booked.starts_at), new Date(), t),
          })}
          onSeeAppointments={() => {
            close();
            router.navigate('/appointments');
          }}
        />
      ) : (
        <>
          <Text variant="label" role="heading">
            {t('booking.day')}
          </Text>
          {days.length ? (
            <Calendar
              label={t('booking.day')}
              value={day}
              onChange={chooseDay}
              from={days[0]!.date}
              to={days[days.length - 1]!.date}
              today={todayKey(new Date())}
              enabled={(date) => bookable.has(date)}
            />
          ) : null}

          <Text variant="label" role="heading">
            {t('booking.time')}
          </Text>
          {slots.data === undefined && !slots.error ? (
            <SkeletonRow />
          ) : slots.error ? (
            <Text color="danger">{t(errorKey(slots.error))}</Text>
          ) : daySlots.length ? (
            <>
              <Text color={windows.length ? 'muted' : 'danger'}>
                {windows.length
                  ? t('booking.free', {
                      windows: windows
                        .map((w) =>
                          t('booking.window', {
                            start: clockText(w.start, t),
                            end: clockText(w.end, t),
                          }),
                        )
                        .join(listSeparator),
                    })
                  : t('booking.no_free')}
              </Text>
              <WheelPair>
                <WheelGroup
                  title={t('time_picker.starts')}
                  value={slot ? clockText(slot.local_time, t) : undefined}
                >
                  <TimeWheel
                    slots={daySlots}
                    value={slot?.starts_at ?? null}
                    onChange={chooseSlot}
                    compact
                  />
                </WheelGroup>
                {slot ? (
                  <WheelGroup
                    title={t('time_picker.ends')}
                    value={endText(startMinute + minutes, t)}
                  >
                    <EndWheel
                      ends={ends}
                      value={startMinute + minutes}
                      onChange={(end) => setLength(end - startMinute)}
                    />
                  </WheelGroup>
                ) : null}
              </WheelPair>
              {slot ? (
                <Text weight="medium" color="muted" style={styles.center}>
                  {durationText(minutes, t)}
                </Text>
              ) : null}
            </>
          ) : (
            <Text color="muted">{t('booking.no_times')}</Text>
          )}

          <Text variant="label" role="heading">
            {t('booking.topic')}
          </Text>
          <View style={styles.wrap}>
            {TOPICS.map((option) => (
              <Chip
                key={option}
                label={t(`booking.topic_${option}`)}
                selected={topic === option}
                onPress={() => setTopic(topic === option ? null : option)}
              />
            ))}
          </View>
          <TextField
            label={t('booking.note')}
            helper={t('booking.note_helper')}
            value={note}
            onChangeText={setNote}
            maxLength={200}
            multiline
          />

          {slot ? (
            <Text weight="medium">
              {t('booking.summary', {
                when,
                minutes,
                office: officeText(professor.office, t),
              })}
            </Text>
          ) : null}
          <View accessibilityLiveRegion="polite" role={message ? 'alert' : undefined}>
            {message ? <Text color="danger">{message}</Text> : null}
          </View>
          <Button
            label={
              book.isPending
                ? t('booking.booking')
                : slot
                  ? t('booking.confirm', { time: clockText(slot.local_time, t), minutes })
                  : t('booking.choose_time')
            }
            onPress={confirm}
            disabled={!slot || book.isPending}
            block
          />
        </>
      )}
    </BottomSheet>
  );
}

/**
 * The signature moment (owner request 2026-12-09, "the booking done moment"): the door swings
 * open with a check, then the new appointment arrives as its ticket, the same one Home shows,
 * and "Waiting for approval" is stamped onto it. With reduced motion everything is in place at
 * once. Then: see it among the appointments, or close the sheet.
 */
function BookedMoment({
  appointment,
  text,
  onSeeAppointments,
}: {
  appointment: Appointment;
  text: string;
  onSeeAppointments: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const arrive = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    // Mount closed, then open, so the door animation plays; the ticket follows the door.
    const frame = requestAnimationFrame(() => setOpen(true));
    if (!reduceMotion) arrive.set(withDelay(TICKET_DELAY, withTiming(1, { duration: 320 })));
    return () => cancelAnimationFrame(frame);
  }, [reduceMotion, arrive]);
  const ticketStyle = useAnimatedStyle(() => ({
    opacity: arrive.value,
    transform: [{ translateY: (1 - arrive.value) * space.lg }],
  }));
  return (
    <View style={styles.moment}>
      <View style={styles.doorWithCheck}>
        <TallDoor status={open ? 'in_office' : 'away'} size={80} />
        {open ? (
          <View
            style={[
              styles.check,
              insetEnd(-4, i18n.language === 'ar' ? 'ar' : 'en'),
              { backgroundColor: colors.status.in_office },
            ]}
          >
            <Check color={colors.surface} size={20} strokeWidth={3} />
          </View>
        ) : null}
      </View>
      <Text variant="title" style={styles.center} accessibilityLiveRegion="polite">
        {text}
      </Text>
      <Animated.View style={[styles.ticket, ticketStyle]}>
        <NextAppointmentCard
          appointment={appointment}
          now={new Date()}
          caption={t('booking.your_appointment')}
          stampDelay={reduceMotion ? undefined : TICKET_DELAY + 380}
        />
      </Animated.View>
      <Text color="muted" style={styles.center}>
        {t('booking.awaiting')}
      </Text>
      {/* The sheet's own Close button sits under this one. */}
      <View style={styles.momentActions}>
        <Button label={t('booking.see_appointments')} onPress={onSeeAppointments} block />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  moment: { alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  ticket: { alignSelf: 'stretch' },
  momentActions: { alignSelf: 'stretch', gap: space.xs },
  doorWithCheck: { alignItems: 'center', justifyContent: 'center' },
  check: {
    position: 'absolute',
    // Level with the door's floor line, above the pool of light.
    bottom: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
});
