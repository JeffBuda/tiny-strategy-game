import paletteData from '../../palette.json' with { type: 'json' };

export type FactionId = 'crimson' | 'cobalt' | 'amber' | 'emerald' | 'neutral';
export type PlayableFactionId = Exclude<FactionId, 'neutral'>;
export type FactionRampKey = '1' | '2' | '3' | '4';

export type BasePaletteKey =
  | 'K'
  | 'W'
  | 'L'
  | 'M'
  | 'D'
  | 'X'
  | 'H'
  | 'h'
  | 'C'
  | 'c'
  | 'B'
  | 'b'
  | 'q'
  | 'Q'
  | 'G'
  | 'g'
  | 'f'
  | 'F'
  | 'T'
  | 't'
  | 'R'
  | 'r'
  | 'S'
  | 's'
  | 'A'
  | 'a'
  | 'Y'
  | 'O'
  | 'E';

export type PaletteKey = '.' | BasePaletteKey | FactionRampKey;

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export const PALETTE = paletteData;

export const FACTION_IDS: readonly FactionId[] = [
  'crimson',
  'cobalt',
  'amber',
  'emerald',
  'neutral',
];

export const PLAYABLE_FACTIONS: readonly PlayableFactionId[] = [
  'crimson',
  'cobalt',
  'amber',
  'emerald',
];

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = Number.parseInt(clean, 16);
  return {
    r: (num >> 16) & 0xff,
    g: (num >> 8) & 0xff,
    b: num & 0xff,
  };
}

/** Programmatic Wait/Exhausted desaturation & darkening pass (preserves outline ink). */
export function exhaustRgb(rgb: RgbColor): RgbColor {
  const luma = Math.round(0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b);
  const desat = (channel: number): number => {
    const mixed = channel * 0.35 + luma * 0.65;
    return Math.max(0, Math.min(255, Math.round(mixed * 0.62)));
  };
  return {
    r: desat(rgb.r),
    g: desat(rgb.g),
    b: desat(rgb.b),
  };
}

export function resolvePaletteHex(key: PaletteKey, faction: FactionId = 'crimson'): string | null {
  if (key === '.') return null;
  if (key === '1' || key === '2' || key === '3' || key === '4') {
    return PALETTE.factions[faction][key];
  }
  return PALETTE.baseColors[key];
}

export function resolvePaletteRgb(
  key: PaletteKey,
  faction: FactionId = 'crimson',
  exhausted = false
): RgbColor | null {
  const hex = resolvePaletteHex(key, faction);
  if (hex === null) return null;
  const rgb = hexToRgb(hex);
  if (!exhausted) return rgb;
  if (key === 'K') return rgb;
  return exhaustRgb(rgb);
}

/** Relative sRGB luminance in [0, 1] per WCAG 2.1. */
export function relativeLuminance(rgb: RgbColor): number {
  const linear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(rgb.r) + 0.7152 * linear(rgb.g) + 0.0722 * linear(rgb.b);
}
