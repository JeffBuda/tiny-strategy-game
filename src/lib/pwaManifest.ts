import { APP_CONFIG } from './appConfig.ts';

export const PWA_BASE_PATH = `/${APP_CONFIG.slug}/`;
export const BACKGROUND_HSL_TOKEN = APP_CONFIG.backgroundHsl;
export const PWA_BACKGROUND_COLOR = hslTokenToHex(BACKGROUND_HSL_TOKEN);

export interface PwaManifestIcon {
  readonly src: string;
  readonly sizes: string;
  readonly type: string;
  readonly purpose?: 'any' | 'maskable';
}

export interface PwaManifest {
  readonly name: string;
  readonly short_name: string;
  readonly description: string;
  readonly display: 'standalone';
  readonly orientation: 'portrait' | 'landscape' | 'any';
  readonly start_url: string;
  readonly scope: string;
  readonly theme_color: string;
  readonly background_color: string;
  readonly icons: readonly PwaManifestIcon[];
}

export function hslTokenToHex(token: string): string {
  const match = /^\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\s*$/.exec(token);
  if (!match) throw new Error(`Invalid HSL token: "${token}"`);
  const hue = Number(match[1]) % 360;
  const saturation = Number(match[2]) / 100;
  const lightness = Number(match[3]) / 100;
  const chroma = saturation * Math.min(lightness, 1 - lightness);
  const channel = (offset: number): string => {
    const k = (offset + hue / 30) % 12;
    const value = lightness - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export const PWA_ICONS: readonly PwaManifestIcon[] = [
  { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
];

export function buildPwaManifest(base: string): PwaManifest {
  return {
    name: APP_CONFIG.name,
    short_name: APP_CONFIG.shortName,
    description: APP_CONFIG.description,
    display: 'standalone',
    orientation: APP_CONFIG.orientation,
    start_url: base,
    scope: base,
    theme_color: PWA_BACKGROUND_COLOR,
    background_color: PWA_BACKGROUND_COLOR,
    icons: PWA_ICONS,
  };
}

const BUNDLE_PART_SUBPATHS: readonly string[] = ['storybook'];
export const SITE_SUBPATHS: readonly string[] = ['dev', 'prod', 'versions'];

export function navigateFallbackDenylist(base: string): RegExp[] {
  const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...BUNDLE_PART_SUBPATHS, ...SITE_SUBPATHS].map(
    (subpath) => new RegExp(`^${escapedBase}${subpath}(/|$)`)
  );
}
