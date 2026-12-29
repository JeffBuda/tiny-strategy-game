import type { PixelGrid } from './pixel-grid.ts';

/** Shared tank/artillery armored treads with animated road wheels. */
export function drawTreads(
  g: PixelGrid,
  x: number,
  y: number,
  wheels: number,
  phase: number
): void {
  const w = wheels * 4 + 2;
  g.rect(x, y, w, 7, 'X');
  g.hline(x + 1, y, w - 2, 'D');
  g.hline(x + 1, y + 6, w - 2, 'K');
  for (let i = 0; i < wheels; i += 1) {
    const wx = x + 2 + i * 4;
    const bright = (i + phase) % 2 === 0;
    g.rect(wx, y + 2, 3, 3, 'D');
    g.px(wx + 1, y + 3, bright ? 'L' : 'M');
  }
}

/** Shared military truck/scout heavy tires with rotating hub highlights. */
export function drawWheels(g: PixelGrid, xs: readonly number[], y: number, phase: number): void {
  for (let i = 0; i < xs.length; i += 1) {
    const cx = xs.at(i) ?? 0;
    const bright = (i + phase) % 2 === 0;
    g.rect(cx - 2, y, 5, 5, 'X');
    g.hline(cx - 1, y, 3, 'D');
    g.hline(cx - 1, y + 4, 3, 'K');
    g.rect(cx - 1, y + 1, 3, 3, 'D');
    g.px(cx, y + 2, bright ? 'L' : 'M');
  }
}

/** Shared animated surface wake beneath naval vessels (drawn AFTER outline). */
export function drawWaterWake(g: PixelGrid, y: number, frame: number, moving: boolean): void {
  const shift = frame * 2;
  for (let x = 2; x <= 29; x += 1) {
    const v = (x + shift) % 5;
    if (v === 0 || v === 1) g.px(x, y, 'Q');
    else if (v === 2) g.px(x, y, 'q');
    if (moving && v === 0) g.px(x, y + 1, 'q');
  }
  if (moving) {
    g.px(29, y - 1, 'Q');
    g.px(30, y, 'Q');
    g.px(1, y, 'Q');
  }
}

/** Shared canopy glass with top-left specular gleam for air/armor units. */
export function drawCockpitGlass(g: PixelGrid, x: number, y: number, w: number, h: number): void {
  g.rect(x, y, w, h, 'c');
  g.hline(x, y, Math.max(1, w - 1), 'C');
  g.px(x, y, 'W');
  if (h >= 3) {
    g.hline(x + 1, y + h - 1, Math.max(1, w - 1), 'B');
  }
}

/** Shared muzzle flash wrapper matching PixelGrid.muzzleFlash. */
export function drawMuzzleFlash(g: PixelGrid, cx: number, cy: number, phase: number): void {
  g.muzzleFlash(cx, cy, phase);
}

/** Shared sloped faction-tinted building roof with top-left highlight and bottom-right shade. */
export function drawBuildingRoof(g: PixelGrid, x: number, y: number, w: number, h: number): void {
  g.rect(x, y, w, h, '2');
  g.hline(x, y, Math.max(1, w - 2), '1');
  if (h >= 3) {
    g.hline(x, y + 1, Math.max(1, Math.floor(w * 0.65)), '1');
  }
  g.hline(x + 1, y + h - 1, Math.max(1, w - 1), '3');
  g.vline(x + w - 1, y + 1, Math.max(1, h - 1), '4');
}

/** Shared spinning helicopter rotor blade overlay (drawn AFTER outline). */
export function drawRotorBlades(g: PixelGrid, cx: number, y: number, phase: number): void {
  const half = phase % 2 === 0 ? 11 : 7;
  g.hline(cx - half, y, half * 2 + 1, 'M');
  g.hline(cx - half + 1, y, Math.max(2, half - 1), 'L');
  g.px(cx, y, 'D');
  if (phase % 2 === 1) {
    g.px(cx - half - 2, y, 'L');
    g.px(cx + half + 2, y, 'M');
  }
}
