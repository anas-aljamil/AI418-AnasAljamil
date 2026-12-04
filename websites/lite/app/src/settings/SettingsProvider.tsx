/**
 * Per-device settings (DESIGN.md 7.9), saved with the other preferences: text size, small,
 * medium (the default) or big, multiplying the phone's own font size; the total stays at most
 * 200% (Text divides its maxFontSizeMultiplier by this factor).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useWindowDimensions } from 'react-native';

import { preferenceKeys, readPreference, writePreference } from '@/lib/storage';
import { maxFontScale } from '@/theme/tokens';

export const TEXT_SIZES = { small: 0.9, medium: 1, big: 1.2 } as const;
export type TextSize = keyof typeof TEXT_SIZES;
// Names saved by earlier versions of the app.
const OLD_SIZES: Record<string, TextSize> = { default: 'medium', large: 'big', larger: 'big' };

interface SettingsValue {
  textSize: TextSize;
  textScale: number;
  setTextSize: (size: TextSize) => void;
}

const SettingsContext = createContext<SettingsValue>({
  textSize: 'medium',
  textScale: 1,
  setTextSize: () => undefined,
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [textSize, setTextSizeState] = useState<TextSize>('medium');

  useEffect(() => {
    readPreference(preferenceKeys.textSize).then((stored) => {
      if (stored && stored in TEXT_SIZES) setTextSizeState(stored as TextSize);
      else if (stored && stored in OLD_SIZES) setTextSizeState(OLD_SIZES[stored]!);
    });
  }, []);

  const setTextSize = useCallback((size: TextSize) => {
    setTextSizeState(size);
    writePreference(preferenceKeys.textSize, size);
  }, []);

  const value = useMemo(
    () => ({ textSize, textScale: TEXT_SIZES[textSize], setTextSize }),
    [textSize, setTextSize],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  return useContext(SettingsContext);
}

/**
 * How much larger than normal the text is drawn: the phone's own text size times the app's
 * setting, capped at 200% as in components/Text.tsx. Layouts that depend on text fitting
 * beside something (the ticket, the corridor's captions) read this.
 */
export function useTextFactor(): number {
  const { textScale } = useSettings();
  const { fontScale } = useWindowDimensions();
  return Math.min(fontScale * textScale, maxFontScale);
}
