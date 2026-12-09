import { Platform } from 'react-native';

/**
 * The on/off state of a toggle button (a chip, the pin). On the web build a button takes
 * aria-pressed: aria-selected is allowed only on tabs, options and grid cells, and Lighthouse
 * flagged it (2026-12-09, accessibility 94 on Help and Sign up). On Android and iOS
 * aria-selected becomes the "selected" state TalkBack and VoiceOver read, as before.
 * React Native's types do not list aria-pressed, which React Native Web supports.
 */
export function toggleState(on: boolean | undefined): object {
  return Platform.OS === 'web' ? { 'aria-pressed': !!on } : { 'aria-selected': !!on };
}
