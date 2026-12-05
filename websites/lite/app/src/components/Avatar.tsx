/**
 * The round mark at the start of a row: a person's photo or initials (accounts, admin lists).
 * It is decorative: the row's own text names the person.
 */
import type { ComponentType } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { usePhoto } from '@/api/queries';
import { useTheme } from '@/theme/ThemeProvider';
import { radii } from '@/theme/tokens';
import { Text } from './Text';

const SIZE = 40;

/** A lucide icon component (imported one by one, as lint requires). */
export type IconComponent = ComponentType<{ color?: string; size?: number; strokeWidth?: number }>;

/** "Noura Al-Harbi" -> "NH", "نورة الحربي" -> "نح": the article before a family name is skipped. */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/^(al-|ال)/i, ''))
    .filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

interface MarkProps {
  /** Outlined and grey: an account that is not active. */
  muted?: boolean;
  /** 40 by default; 56 beside a screen's heading. */
  size?: number;
}

function Mark({ muted, size = SIZE, children }: MarkProps & { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.mark,
        { width: size, height: size },
        muted
          ? { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }
          : { backgroundColor: colors.tint },
      ]}
    >
      {children}
    </View>
  );
}

/** A person's initials on the brand tint. Pass the plain name, without "Dr." in front. */
export function Initials({ name, muted, size }: MarkProps & { name: string }) {
  return (
    <Mark muted={muted} size={size}>
      <Text
        variant={size && size > SIZE ? 'body' : 'label'}
        weight="semibold"
        color={muted ? 'muted' : 'primary'}
      >
        {initialsOf(name)}
      </Text>
    </Mark>
  );
}

/**
 * A person's profile photo in the same circle (2026-11-18), or their initials while it loads,
 * if it fails, and when they have none. Decorative like the initials.
 */
export function PersonMark({
  userId,
  photoVersion,
  name,
  muted,
  size = SIZE,
  initials = true,
}: MarkProps & {
  userId: number;
  photoVersion?: string | null;
  name: string;
  /** False: nothing at all without a photo (the profile band, where the door is the mark). */
  initials?: boolean;
}) {
  const photo = usePhoto(userId, photoVersion);
  if (!photo.data) return initials ? <Initials name={name} muted={muted} size={size} /> : null;
  return (
    <Image
      source={{ uri: photo.data }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[styles.mark, { width: size, height: size }]}
    />
  );
}

const styles = StyleSheet.create({
  mark: { borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
});
