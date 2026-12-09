/**
 * The corridor on sign-in (DESIGN.md Section 11, 2026-12-09): four office doors on one floor line
 * that show, before a word is read, what Mawjood is about. It is the screen's one orchestrated
 * moment: the doors start closed and dark, then take their states one after another (in class,
 * open and lit, away, busy), each status word fading in under its door, and the lit door's light
 * spreads over the floor. It plays once, in about two seconds; with reduced motion the corridor
 * is shown as it ends.
 *
 * The doors carry no names or times, so nobody takes the example for a real professor's status.
 * Screen readers hear the scene as one image with one sentence.
 */
import { useEffect, useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import { TallDoor } from '@/components/TallDoor';
import { Text } from '@/components/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { durations, space, type StatusKey } from '@/theme/tokens';

/** Each door's state once the corridor is awake, in reading order; the second one is lit. */
const SCENE: StatusKey[] = ['in_class', 'in_office', 'away', 'busy'];
const LIT = SCENE.indexOf('in_office');
// The first door wakes after the page has settled, then one every STEP ms.
const FIRST = 450;
const STEP = 380;
const GLOW_MS = 900;
// The floor sits at 80 of the door's 96 grid rows; the door is one and a half times its width.
const FLOOR = (80 / 96) * 1.5;

export function SignInCorridor({ doorSize }: { doorSize: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  // How many doors have taken their state so far; with reduced motion, all of them at once.
  const [woken, setWoken] = useState(0);
  const awake = reduceMotion ? SCENE.length : woken;

  useEffect(() => {
    if (reduceMotion) return;
    const timers = SCENE.map((_, i) => setTimeout(() => setWoken(i + 1), FIRST + i * STEP));
    return () => timers.forEach(clearTimeout);
  }, [reduceMotion]);

  const column = doorSize + space.lg;
  const floorTop = doorSize * FLOOR;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('signin.scene')}
      style={styles.scene}
    >
      {/* The light of the open door, on the floor behind the doors. */}
      <View style={[styles.layer, { top: floorTop - doorSize * 0.6 }]} pointerEvents="none">
        {SCENE.map((_, i) => (
          <View key={i} style={[styles.cell, { width: column }]}>
            {i === LIT ? (
              <FloorGlow size={doorSize} lit={awake > LIT} instant={reduceMotion} />
            ) : null}
          </View>
        ))}
      </View>
      <View
        style={[styles.floor, { top: floorTop - 1, backgroundColor: colors.bandLine }]}
        pointerEvents="none"
      />
      <View style={styles.row} importantForAccessibility="no-hide-descendants">
        {SCENE.map((status, i) => (
          <View key={i} style={[styles.cell, { width: column }]}>
            <TallDoor status={i < awake ? status : 'away'} size={doorSize} onBand floor={false} />
            <Caption status={status} shown={i < awake} instant={reduceMotion} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** The status word under a door; it fades in when the door takes that state. */
function Caption({
  status,
  shown,
  instant,
}: {
  status: StatusKey;
  shown: boolean;
  instant: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const opacity = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    opacity.set(withTiming(shown ? 1 : 0, { duration: instant ? 0 : durations.doorOpen }));
  }, [shown, instant, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={style}>
      <Text
        variant="caption"
        weight="medium"
        numberOfLines={2}
        style={[styles.center, { color: colors.bandStatusText[status] }]}
      >
        {t(`status.${status}`)}
      </Text>
    </Animated.View>
  );
}

/** A wide, soft pool of lamp light, centred under the lit door. */
function FloorGlow({ size, lit, instant }: { size: number; lit: boolean; instant: boolean }) {
  const { colors } = useTheme();
  const gradientId = useId();
  const opacity = useSharedValue(lit ? 1 : 0);
  useEffect(() => {
    opacity.set(
      withTiming(lit ? 1 : 0, {
        duration: instant ? 0 : GLOW_MS,
        easing: Easing.out(Easing.quad),
      }),
    );
  }, [lit, instant, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const width = size * 3.4;
  const height = size * 1.2;
  return (
    <Animated.View style={[{ width, height }, style]}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={gradientId} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={colors.lamp} stopOpacity={0.34} />
            <Stop offset="0.55" stopColor={colors.lamp} stopOpacity={0.1} />
            <Stop offset="1" stopColor={colors.lamp} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse
          cx={width / 2}
          cy={height / 2}
          rx={width / 2}
          ry={height / 2}
          fill={`url(#${gradientId})`}
        />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scene: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  layer: { position: 'absolute', left: 0, flexDirection: 'row', alignItems: 'flex-start' },
  cell: { alignItems: 'center', gap: space.xxs },
  floor: { position: 'absolute', left: 0, right: 0, height: 2, borderRadius: 1 },
  center: { textAlign: 'center' },
});
