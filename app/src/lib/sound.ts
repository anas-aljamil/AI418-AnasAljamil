/**
 * Short interface sounds made by the browser itself with the Web Audio API, so the app ships no
 * sound files and needs no new dependency (2026-12-09, owner request: a sound for the pin).
 * The Expo Go app has no audio library, so it stays silent there. Settings > Sounds turns the
 * sounds off (settings/SettingsProvider.tsx).
 */
import { Platform } from 'react-native';

type AudioContextClass = typeof AudioContext;
let context: AudioContext | null = null;

/** One shared context, created on the first sound (inside the tap, as browsers require). */
function audio(): AudioContext | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const Context: AudioContextClass | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext;
  if (!Context) return null;
  context ??= new Context();
  if (context.state === 'suspended') void context.resume();
  return context;
}

/**
 * Pinned: a pin pressed into a cork board, a short click with a soft knock that drops in pitch.
 * Unpinned: the pin pulled out, a lighter tick that rises. Both last under a fifth of a second.
 */
export function playPinSound(pinned: boolean): void {
  const ctx = audio();
  if (!ctx) return;
  try {
    const start = ctx.currentTime;
    const end = start + (pinned ? 0.18 : 0.12);

    // The knock: a sine that slides down (pinned) or up (unpinned), with a fast decay.
    const tone = ctx.createOscillator();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(pinned ? 740 : 420, start);
    tone.frequency.exponentialRampToValueAtTime(pinned ? 330 : 820, start + 0.09);
    const toneGain = ctx.createGain();
    toneGain.gain.setValueAtTime(0.0001, start);
    toneGain.gain.exponentialRampToValueAtTime(pinned ? 0.22 : 0.14, start + 0.008);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(toneGain).connect(ctx.destination);
    tone.start(start);
    tone.stop(end + 0.02);

    // The click: 20 ms of high-passed noise, the pin's point meeting the board.
    const length = Math.floor(ctx.sampleRate * 0.02);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    const click = ctx.createBufferSource();
    click.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = pinned ? 1800 : 2600;
    const clickGain = ctx.createGain();
    clickGain.gain.value = pinned ? 0.35 : 0.2;
    click.connect(filter).connect(clickGain).connect(ctx.destination);
    click.start(start);
  } catch {
    // A sound is a nicety; pinning itself never depends on it.
  }
}
