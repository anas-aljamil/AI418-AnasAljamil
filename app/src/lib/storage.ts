import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Per-device values that are not secret: preferences (language, theme) and the signed-in
 * user's public profile (name, role), so the app can open offline. Tokens never go here
 * (see src/auth/tokenStore.ts). Failures fall back to defaults instead of crashing.
 */
export const preferenceKeys = {
  language: 'mawjood.language',
  theme: 'mawjood.theme',
  user: 'mawjood.user',
  textSize: 'mawjood.textSize',
  colorVision: 'mawjood.colorVision',
  notifications: 'mawjood.notifications',
  /** Voice commands, reading answers aloud and smart tips (the M3 AI layers). */
  assist: 'mawjood.assist',
  /** Interface sounds (the pin), 'on' or 'off' (lib/sound.ts). */
  sounds: 'mawjood.sounds',
  /** What the student does from a professor's profile, counted (features/adaptive/habits.ts). */
  habits: 'mawjood.habits',
  /** The language a direction reload was last tried for (stops a reload loop). */
  directionReload: 'mawjood.directionReload',
} as const;

export async function readPreference(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function writePreference(key: string, value: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key, value);
  } catch {
    // Not saved: the choice still applies for this session.
  }
}

export async function removePreference(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // Nothing saved.
  }
}
