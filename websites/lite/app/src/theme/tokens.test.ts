/**
 * WCAG 2.2 AA on the real theme tokens. The palettes themselves are approved and kept in sync
 * in the full project (docs/design-plan/palettes.json there).
 */
import { COLOR_VISIONS, paletteFor, palettes, type ColorScheme } from './tokens';

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

const schemes: ColorScheme[] = ['light', 'dark'];

describe.each(schemes)('%s theme contrast (WCAG 2.2 AA)', (scheme) => {
  const p = palettes[scheme];
  const backgrounds = { bg: p.bg, surface: p.surface };

  it.each(Object.entries(backgrounds))('text roles reach 4.5:1 on %s', (_, background) => {
    for (const role of ['text', 'muted', 'primary', 'danger'] as const) {
      expect({ role, ok: contrast(p[role], background) >= 4.5 }).toEqual({ role, ok: true });
    }
  });

  it.each(Object.entries(backgrounds))(
    'status colours reach 3:1 (UI components) on %s',
    (_, background) => {
      for (const [status, color] of Object.entries(p.status)) {
        expect({ status, ok: contrast(color, background) >= 3 }).toEqual({ status, ok: true });
      }
    },
  );

  it('text on filled buttons and selected chips reaches 4.5:1', () => {
    expect(contrast(p.onPrimary, p.primary)).toBeGreaterThanOrEqual(4.5);
  });

  it('toast text (background colour on text colour) reaches 4.5:1', () => {
    expect(contrast(p.bg, p.text)).toBeGreaterThanOrEqual(4.5);
  });

  it('the door marks drawn in the surface colour stay visible on every status colour (3:1)', () => {
    for (const status of ['in_class', 'busy', 'away'] as const) {
      expect({ status, ok: contrast(p.surface, p.status[status]) >= 3 }).toEqual({
        status,
        ok: true,
      });
    }
  });

  it('the current tab (primary on the tint pill) reaches 4.5:1', () => {
    expect(contrast(p.primary, p.tint)).toBeGreaterThanOrEqual(4.5);
  });

  it('text on the band and on its raised item reaches 4.5:1', () => {
    expect(contrast(p.onBand, p.band)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.onBandMuted, p.band)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.onBand, p.bandRaised)).toBeGreaterThanOrEqual(4.5);
  });
});

// Colour vision (2026-11-11): every status colour of every setting keeps the same contrast rules.
describe.each(COLOR_VISIONS)('colour vision %s', (vision) => {
  it.each(schemes)('status colours reach 3:1 and keep the door marks visible (%s)', (scheme) => {
    const p = paletteFor(scheme, vision);
    for (const [status, color] of Object.entries(p.status)) {
      for (const background of [p.bg, p.surface]) {
        expect({ status, ok: contrast(color, background) >= 3 }).toEqual({ status, ok: true });
      }
    }
    for (const status of ['in_class', 'busy', 'away'] as const) {
      expect({ status, ok: contrast(p.surface, p.status[status]) >= 3 }).toEqual({
        status,
        ok: true,
      });
    }
  });

  // On the band the door marks are drawn in the band colour, so one check covers both.
  it.each(schemes)('doors reach 3:1 and status words 4.5:1 on the band (%s)', (scheme) => {
    const p = paletteFor(scheme, vision);
    for (const [status, color] of Object.entries(p.bandStatus)) {
      expect({ status, ok: contrast(color, p.band) >= 3 }).toEqual({ status, ok: true });
    }
    for (const [status, color] of Object.entries(p.bandStatusText)) {
      expect({ status, ok: contrast(color, p.band) >= 4.5 }).toEqual({ status, ok: true });
    }
  });
});
