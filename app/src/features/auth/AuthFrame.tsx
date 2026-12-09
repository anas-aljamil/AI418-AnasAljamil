/**
 * The frame of the screens before sign-in (DESIGN.md 7.1 and Section 11, "The corridor"): the
 * navy band with the app's name, one tall door and the screen's heading, then the form.
 * The door is lit on sign-in and sign-up: the app's promise in one picture. Sign-in passes a
 * `scene` instead (features/auth/SignInCorridor.tsx), a corridor of doors above its heading.
 *
 * Phones and tablets: the band on top, the form on a sheet that rises 24 over the band's lower
 * edge, so the two read as one surface (2026-12-09). Desktop: the band fills the start half of
 * the window, the form sits in the other half.
 */
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppBar } from '@/components/AppBar';
import { Band } from '@/components/Corridor';
import { TallDoor } from '@/components/TallDoor';
import { Text } from '@/components/Text';
import { useColumn, useLayout } from '@/lib/layout';
import { useTheme } from '@/theme/ThemeProvider';
import { layout, radii, space, type StatusKey } from '@/theme/tokens';

interface AuthFrameProps {
  title: string;
  subtitle?: string;
  /** The door on the band: lit by default; closed while a professor's account waits. */
  door?: StatusKey;
  /** Drawn above the heading instead of the door (the corridor on sign-in). */
  scene?: React.ReactNode;
  /** Sits at the end of the app bar (the language button on sign-in). */
  action?: React.ReactNode;
  children: React.ReactNode;
}

export function AuthFrame({
  title,
  subtitle,
  door = 'in_office',
  scene,
  action,
  children,
}: AuthFrameProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const column = useColumn('narrow');
  const desktop = useLayout() === 'desktop';

  const heading = (
    // Beside the door (phones without a scene) the text takes the rest of the row.
    <View style={desktop ? styles.heroTextSide : scene ? styles.sceneText : styles.heroText}>
      <Text variant={desktop ? 'display' : 'heading'} role="heading" color="onBand">
        {title}
      </Text>
      {subtitle ? <Text color="onBandMuted">{subtitle}</Text> : null}
    </View>
  );

  const band = (
    <Band
      style={[
        desktop ? styles.side : styles.top,
        { paddingTop: insets.top + space.sm },
        !desktop && scene ? styles.topWithScene : null,
      ]}
    >
      <View style={[styles.bandInner, desktop ? styles.fill : column]}>
        <AppBar onBand>{action}</AppBar>
        {scene ? (
          <View style={desktop ? styles.heroSide : styles.sceneHero}>
            {scene}
            {heading}
          </View>
        ) : (
          <View style={desktop ? styles.heroSide : styles.hero}>
            <TallDoor status={door} size={desktop ? 132 : 64} onBand />
            {heading}
          </View>
        )}
      </View>
    </Band>
  );

  const form = (
    <View
      style={[
        styles.form,
        desktop ? styles.formSide : column,
        { paddingBottom: insets.bottom + space.lg },
      ]}
    >
      {children}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.fill, { backgroundColor: desktop ? colors.surface : colors.band }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {desktop ? (
        <View style={styles.row}>
          {band}
          <ScrollView
            style={styles.fill}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.sideScroll}
          >
            {form}
          </ScrollView>
        </View>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
          {band}
          {/* The sheet: the page's surface with large top corners, over the band's edge. */}
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>{form}</View>
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { flexGrow: 1 },
  row: { flex: 1, flexDirection: 'row' },
  // The band's lower padding leaves room for the sheet that overlaps it.
  top: { paddingHorizontal: space.md, paddingBottom: space.lg + space.lg },
  topWithScene: { paddingBottom: space.lg + space.md },
  side: { flex: 1, paddingHorizontal: space.xl, paddingBottom: space.xl },
  bandInner: { gap: space.md },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  heroText: { flex: 1, gap: space.xxs },
  sceneHero: { gap: space.lg, paddingTop: space.sm },
  sceneText: { gap: space.xs },
  heroSide: { flex: 1, justifyContent: 'center', alignItems: 'flex-start', gap: space.lg },
  heroTextSide: { gap: space.xs, maxWidth: layout.narrowColumn },
  sheet: {
    flexGrow: 1,
    marginTop: -space.lg,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
  },
  form: { flexGrow: 1, paddingHorizontal: space.md, paddingTop: space.lg, gap: space.lg },
  // Beside the band the form is as tall as its fields and sits in the middle of its half.
  formSide: { flexGrow: 0, width: '100%', maxWidth: layout.narrowColumn, alignSelf: 'center' },
  sideScroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: space.xl },
});
