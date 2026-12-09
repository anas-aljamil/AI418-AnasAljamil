/**
 * The pin of a pin button (DESIGN.md Section 11, 2026-12-09, owner request): filled in the
 * primary colour when pinned, outlined and muted when not, and it moves when that changes.
 *   pinned    the pin tips toward the board, squashes on impact and settles with a small
 *             bounce, while a ring spreads from its point;
 *   unpinned  it lifts a little with a tilt and drops back, empty.
 * The motion answers the tap (Section 5) and lasts about 400 ms; with reduced motion only the
 * fill changes. Nothing moves on first draw or when a list scrolls a pinned row into view.
 * The sound is played by the tap handler (lib/sound.ts), not here.
 */
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Pin from 'lucide-react-native/icons/pin';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { radii } from '@/theme/tokens';

const IMPACT_MS = 90;
const RING_MS = 420;

export function PinIcon({ pinned, size = 22 }: { pinned: boolean; size?: number }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const tilt = useSharedValue(0);
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const ring = useSharedValue(0);
  const drawn = useRef(false);

  useEffect(() => {
    // The first draw shows the state as it is; only a change moves.
    if (!drawn.current) {
      drawn.current = true;
      return;
    }
    if (reduceMotion) return;
    const out = { duration: IMPACT_MS, easing: Easing.out(Easing.quad) };
    if (pinned) {
      tilt.set(withSequence(withTiming(-28, out), withSpring(0, { damping: 9, stiffness: 260 })));
      scale.set(
        withSequence(
          withTiming(1.28, out),
          withTiming(0.9, { duration: 70 }),
          withSpring(1, { damping: 10, stiffness: 300 }),
        ),
      );
      ring.set(
        withSequence(
          withTiming(0, { duration: 0 }),
          withTiming(1, { duration: RING_MS, easing: Easing.out(Easing.cubic) }),
        ),
      );
    } else {
      lift.set(
        withSequence(
          withTiming(-5, { duration: 110, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }),
        ),
      );
      tilt.set(
        withSequence(
          withTiming(22, { duration: 110 }),
          withSpring(0, { damping: 8, stiffness: 220 }),
        ),
      );
    }
  }, [pinned, reduceMotion, tilt, scale, lift, ring]);

  const pinStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.value }, { rotate: `${tilt.value}deg` }, { scale: scale.value }],
  }));
  // Invisible at rest (0) and when finished (1); a fading, growing ring in between.
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value > 0 && ring.value < 1 ? 0.55 * (1 - ring.value) : 0,
    transform: [{ scale: 0.4 + ring.value * 1.1 }],
  }));

  const ringSize = size * 1.7;
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            width: ringSize,
            height: ringSize,
            top: (size - ringSize) / 2,
            left: (size - ringSize) / 2,
            borderColor: colors.primary,
          },
          ringStyle,
        ]}
      />
      <Animated.View style={pinStyle}>
        <Pin
          color={pinned ? colors.primary : colors.muted}
          fill={pinned ? colors.primary : 'none'}
          size={size}
          strokeWidth={1.75}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2, borderRadius: radii.pill },
});
