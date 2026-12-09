/** The pieces of the student home screen (DESIGN.md 7.2 and Section 11, "The corridor"). */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import CloudOff from 'lucide-react-native/icons/cloud-off';

import type { Appointment, ProfessorSummary } from '@/api/types';
import { Button } from '@/components/Button';
import { TallDoor } from '@/components/TallDoor';
import { Pill } from '@/components/Surfaces';
import { Text } from '@/components/Text';
import { Ticket } from '@/components/Ticket';
import { appointmentDay, clockText, countdownKey, pluralCategory, riyadhTime } from '@/lib/format';
import { officeText, professorName, spokenList } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, space, type Language } from '@/theme/tokens';

function useLanguage(): Language {
  const { i18n } = useTranslation();
  return i18n.language === 'ar' ? 'ar' : 'en';
}

/** The time a professor who is not in is back, as a Date, or null when unknown or past. */
function backAt(professor: ProfessorSummary, now: Date): Date | null {
  const next = professor.status.next_in_office;
  if (!next || professor.status.status === 'in_office') return null;
  const at = new Date(next);
  return at > now ? at : null;
}

/**
 * The department list in the order a student can use: in the office first, then whoever is
 * back soonest, then the rest in the API's order (by name). Search results keep the API order.
 */
export function byAvailability(professors: ProfessorSummary[], now: Date): ProfessorSummary[] {
  const rank = (p: ProfessorSummary) =>
    p.status.status === 'in_office' ? -1 : (backAt(p, now)?.getTime() ?? Number.MAX_SAFE_INTEGER);
  return [...professors].sort((a, b) => rank(a) - rank(b));
}

/** When nobody is in: the professor who is back first and when, or null when nobody is due. */
export function backFirst(
  professors: ProfessorSummary[],
  now: Date,
): { professor: ProfessorSummary; at: Date } | null {
  let first: { professor: ProfessorSummary; at: Date } | null = null;
  for (const professor of professors) {
    const at = backAt(professor, now);
    if (at && (!first || at < first.at)) first = { professor, at };
  }
  return first;
}

/**
 * The answer in words, above the corridor: how many of the student's professors are in their
 * offices now, as an i18n key and its count. Only confirmed "in office" counts, the same doors
 * that are lit.
 */
export function inOfficeNow(
  pins: ProfessorSummary[],
  language: Language,
): { key: string; count: number } {
  const count = pins.filter((p) => p.status.status === 'in_office' && p.status.confirmed).length;
  const key = count === 0 ? 'home.in_now_none' : `home.in_now_${pluralCategory(language, count)}`;
  return { key, count };
}

/**
 * The soonest pending or approved appointment as a ticket: the time large at the start edge,
 * a dashed fold, then the professor, the room and whether it is approved. The booking sheet
 * shows the new appointment with it too (caption "Your appointment", the state stamped on).
 */
export function NextAppointmentCard({
  appointment,
  now,
  caption,
  stampDelay,
}: {
  appointment: Appointment;
  now: Date;
  caption?: string;
  /** Stamp the state onto the ticket after this many milliseconds (the booked moment). */
  stampDelay?: number;
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  const start = new Date(appointment.starts_at);
  const day = appointmentDay(start, now);
  const time = clockText(day.time, t);
  const when = t(day.key, { time, day: t(`weekday.${day.weekday}`) });
  const countdown = countdownKey(language, start, now);
  const countdownText = t(countdown.key, { count: countdown.count });
  const approved = appointment.status === 'approved';
  const state = t(approved ? 'home.appointment_approved' : 'home.appointment_pending');
  const name = professorName(appointment.professor, language, t);
  const office = officeText(appointment.professor.office, t);
  return (
    <Ticket
      accessible
      accessibilityLabel={`${caption ?? t('home.next_appointment')}: ${spokenList(
        [name, t('home.when_countdown', { when, countdown: countdownText }), office, state],
        t,
      )}`}
      stub={
        <>
          <Text variant="title" weight="bold">
            {time}
          </Text>
          <Text variant="caption" color="muted">
            {t(`weekday.${day.weekday}`)}
          </Text>
          <Text variant="caption" color="muted">
            {countdownText}
          </Text>
        </>
      }
    >
      <Text variant="caption" color="muted">
        {caption ?? t('home.next_appointment')}
      </Text>
      <Text variant="body" weight="semibold">
        {name}
      </Text>
      <Text variant="label" color="muted">
        {office}
      </Text>
      {stampDelay === undefined ? (
        <Pill label={state} tone={approved ? 'primary' : 'muted'} />
      ) : (
        <Stamp delay={stampDelay}>
          <Pill label={state} tone={approved ? 'primary' : 'muted'} />
        </Stamp>
      )}
    </Ticket>
  );
}

/** Presses its child onto the page like a rubber stamp: large and faint, then in place. */
function Stamp({ delay, children }: { delay: number; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!reduceMotion) progress.set(withDelay(delay, withTiming(1, { duration: 220 })));
  }, [delay, reduceMotion, progress]);
  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 1.6 - 0.6 * progress.value }, { rotate: `${-6 * progress.value}deg` }],
  }));
  return <Animated.View style={[styles.stamp, style]}>{children}</Animated.View>;
}

/** The corridor while the pinned professors load: three dim outlines. */
export function CorridorSkeleton({ doorSize }: { doorSize: number }) {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityLabel={t('common.loading')} aria-busy style={styles.skeleton}>
      {[0, 1, 2].map((i) => (
        <TallDoor key={i} status="unknown" size={doorSize} onBand floor={false} />
      ))}
    </View>
  );
}

/** Shown while offline or when the server cannot be reached, with the time of the shown data. */
export function ConnectionNotice({ offline, since }: { offline: boolean; since: Date }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const message = t(offline ? 'home.offline' : 'home.unreachable', {
    time: clockText(riyadhTime(since), t),
  });
  return (
    <View
      style={[styles.notice, { borderColor: colors.line, backgroundColor: colors.surface }]}
      accessibilityLiveRegion="polite"
      role="status"
    >
      <CloudOff color={colors.muted} size={20} strokeWidth={1.75} />
      <Text variant="label" style={styles.grow}>
        {message}
      </Text>
    </View>
  );
}

interface SectionErrorProps {
  message: string;
  onRetry: () => void;
  /** On the corridor band: band colours. */
  onBand?: boolean;
}

/** A section that could not load and has nothing to show yet: what happened, and a retry. */
export function SectionError({ message, onRetry, onBand = false }: SectionErrorProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.sectionError} accessibilityLiveRegion="polite">
      <Text color={onBand ? 'onBandMuted' : 'muted'}>{message}</Text>
      <Button
        variant={onBand ? 'onBand' : 'secondary'}
        label={t('home.try_again')}
        onPress={onRetry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stamp: { alignSelf: 'flex-start' },
  skeleton: { flexDirection: 'row', gap: space.xl, opacity: 0.45 },
  grow: { flex: 1 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.input,
    padding: space.sm,
  },
  sectionError: { gap: space.xs, alignItems: 'flex-start' },
});
