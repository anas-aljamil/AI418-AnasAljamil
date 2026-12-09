/**
 * "Tell me when they're in" (owner request 2026-12-09; DESIGN.md Section 11). On a student's
 * view of a professor who is not in: one button asks to be told the next time they are. The
 * API answers on the student's notification poll (every 20 s) with one notification, then the
 * watch ends; unanswered, it ends after 7 days. While it waits, the card says so, with Stop.
 *
 * The bell swings when the watch starts (about 600 ms, answering the tap, DESIGN.md Section
 * 5); with reduced motion it only changes from outlined to filled.
 */
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Bell from 'lucide-react-native/icons/bell';
import BellRing from 'lucide-react-native/icons/bell-ring';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useWatchToggle } from '@/api/queries';
import type { ProfessorDetail } from '@/api/types';
import { Button } from '@/components/Button';
import { Card } from '@/components/Surfaces';
import { Text } from '@/components/Text';
import { useToast } from '@/components/Toast';
import { errorKey } from '@/lib/errors';
import { dateText } from '@/lib/dates';
import { riyadhDateKey } from '@/lib/format';
import { professorShortName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { space, type Language } from '@/theme/tokens';

function SwingingBell({ on }: { on: boolean }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const swing = useSharedValue(0);
  const drawn = useRef(false);

  useEffect(() => {
    // The first draw shows the state as it is; only turning it on swings the bell.
    if (!drawn.current) {
      drawn.current = true;
      return;
    }
    if (!on || reduceMotion) return;
    swing.set(
      withSequence(
        withTiming(-18, { duration: 90 }),
        withTiming(16, { duration: 120 }),
        withTiming(-10, { duration: 110 }),
        withTiming(6, { duration: 100 }),
        withSpring(0, { damping: 9, stiffness: 240 }),
      ),
    );
  }, [on, reduceMotion, swing]);

  // The bell hangs from its top: turn it around a point above its centre.
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -8 }, { rotate: `${swing.value}deg` }, { translateY: 8 }],
  }));
  const Icon = on ? BellRing : Bell;
  return (
    <Animated.View style={style}>
      <Icon color={on ? colors.primary : colors.muted} size={24} strokeWidth={on ? 2 : 1.75} />
    </Animated.View>
  );
}

export function WatchCard({ professor }: { professor: ProfessorDetail }) {
  const { t, i18n } = useTranslation();
  const language: Language = i18n.language === 'ar' ? 'ar' : 'en';
  const toast = useToast();
  const toggle = useWatchToggle();
  const name = professorShortName(professor, language, t);
  const until = professor.watching_until;
  const watching = !!until;

  const set = (on: boolean) =>
    toggle.mutate(
      { professor, on },
      {
        onSuccess: () => toast(t(on ? 'watch.started' : 'watch.stopped', { name })),
        onError: (error) => toast(t(errorKey(error))),
      },
    );

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <SwingingBell on={watching} />
        <View style={styles.text} accessibilityLiveRegion="polite">
          <Text weight="semibold">
            {watching ? t('watch.waiting', { name }) : t('watch.offer', { name })}
          </Text>
          <Text variant="caption" color="muted">
            {watching
              ? t('watch.until', { date: dateText(riyadhDateKey(new Date(until)), t) })
              : t('watch.how')}
          </Text>
        </View>
      </View>
      {watching ? (
        <Button
          variant="quiet"
          label={t('watch.stop')}
          accessibilityLabel={t('watch.stop_label', { name })}
          disabled={toggle.isPending}
          onPress={() => set(false)}
        />
      ) : (
        <Button
          variant="secondary"
          label={t('watch.start')}
          accessibilityLabel={t('watch.start_label', { name })}
          disabled={toggle.isPending}
          onPress={() => set(true)}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  text: { flex: 1, gap: space.xxs },
});
