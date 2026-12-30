import { describe, expect, it } from 'vitest';
import { hexToRgb, PALETTE } from '@/art/palette';
import { transformAtlasPixels } from './useAtlasBitmaps';

describe('transformAtlasPixels', () => {
  it('swaps faction ramp pixels, applies exhausted Wait darkening while preserving ink, and handles solid hit flash', () => {
    const c1 = hexToRgb(PALETTE.factions.crimson['1']);
    const c2 = hexToRgb(PALETTE.factions.crimson['2']);
    const c3 = hexToRgb(PALETTE.factions.crimson['3']);
    const c4 = hexToRgb(PALETTE.factions.crimson['4']);
    const ink = hexToRgb(PALETTE.baseColors.K);
    const grass = hexToRgb(PALETTE.baseColors.g);

    const ready = new Uint8ClampedArray([
      0,
      0,
      0,
      0,
      c1.r,
      c1.g,
      c1.b,
      255,
      c2.r,
      c2.g,
      c2.b,
      255,
      c3.r,
      c3.g,
      c3.b,
      255,
      c4.r,
      c4.g,
      c4.b,
      255,
      ink.r,
      ink.g,
      ink.b,
      255,
      grass.r,
      grass.g,
      grass.b,
      255,
    ]);
    transformAtlasPixels(ready, 'cobalt', false, false);
    const cob1 = hexToRgb(PALETTE.factions.cobalt['1']);
    expect([ready[4], ready[5], ready[6]]).toEqual([cob1.r, cob1.g, cob1.b]);
    expect([ready[24], ready[25], ready[26]]).toEqual([grass.r, grass.g, grass.b]);

    const wait = new Uint8ClampedArray([
      0,
      0,
      0,
      0,
      c2.r,
      c2.g,
      c2.b,
      255,
      ink.r,
      ink.g,
      ink.b,
      255,
      grass.r,
      grass.g,
      grass.b,
      255,
    ]);
    transformAtlasPixels(wait, 'emerald', true, false);
    expect([wait[8], wait[9], wait[10]]).toEqual([ink.r, ink.g, ink.b]);
    expect(wait[12]).toBeLessThan(grass.r);

    const flash = new Uint8ClampedArray([0, 0, 0, 0, c1.r, c1.g, c1.b, 255]);
    transformAtlasPixels(flash, 'crimson', false, true);
    const white = hexToRgb(PALETTE.baseColors.W);
    expect([flash[0], flash[3]]).toEqual([0, 0]);
    expect([flash[4], flash[5], flash[6]]).toEqual([white.r, white.g, white.b]);
  });
});
