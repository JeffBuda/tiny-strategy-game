import type { PaletteKey } from './palette.ts';

export type { PaletteKey };

export const NATIVE_TILE_SIZE = 64;

export class PixelGrid {
  readonly size: number;
  readonly data: PaletteKey[][];

  constructor(fill: PaletteKey = '.', size = 32) {
    this.size = size;
    this.data = Array.from({ length: size }, () => Array<PaletteKey>(size).fill(fill));
  }

  px(x: number, y: number, ch: PaletteKey): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (iy >= 0 && iy < this.size && ix >= 0 && ix < this.size) {
      const row = this.data.at(iy);
      if (row) row[ix] = ch;
    }
  }

  get(x: number, y: number): PaletteKey {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (iy < 0 || iy >= this.size || ix < 0 || ix >= this.size) return '.';
    return this.data.at(iy)?.at(ix) ?? '.';
  }

  rect(x: number, y: number, w: number, h: number, ch: PaletteKey): void {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.px(x + dx, y + dy, ch);
      }
    }
  }

  hline(x: number, y: number, len: number, ch: PaletteKey): void {
    for (let i = 0; i < len; i += 1) {
      this.px(x + i, y, ch);
    }
  }

  vline(x: number, y: number, len: number, ch: PaletteKey): void {
    for (let i = 0; i < len; i += 1) {
      this.px(x, y + i, ch);
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, ch: PaletteKey): void {
    if (rx <= 0 || ry <= 0) return;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) {
          this.px(x, y, ch);
        }
      }
    }
  }

  poly(pts: readonly (readonly [number, number])[], ch: PaletteKey): void {
    let minY = this.size;
    let maxY = 0;
    for (const [, y] of pts) {
      minY = Math.min(minY, Math.floor(y));
      maxY = Math.max(maxY, Math.ceil(y));
    }
    const maxCoord = this.size - 1;
    for (let y = Math.max(0, minY); y <= Math.min(maxCoord, maxY); y += 1) {
      const nodes: number[] = [];
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
        const pi = pts.at(i);
        const pj = pts.at(j);
        if (!pi || !pj) continue;
        const [xi, yi] = pi;
        const [xj, yj] = pj;
        if ((yi < y + 0.5 && yj >= y + 0.5) || (yj < y + 0.5 && yi >= y + 0.5)) {
          nodes.push(xi + ((y + 0.5 - yi) / (yj - yi)) * (xj - xi));
        }
      }
      nodes.sort((a, b) => a - b);
      for (let k = 0; k < nodes.length - 1; k += 2) {
        const left = nodes.at(k);
        const right = nodes.at(k + 1);
        if (left === undefined || right === undefined) continue;
        const startX = Math.max(0, Math.ceil(left - 0.5));
        const endX = Math.min(maxCoord, Math.floor(right + 0.5));
        for (let x = startX; x <= endX; x += 1) {
          this.px(x, y, ch);
        }
      }
    }
  }

  outline(ink: PaletteKey = 'K', skip?: ReadonlySet<PaletteKey>): void {
    const snap = this.data.map((r) => [...r]);
    const dirs: readonly (readonly [number, number])[] = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (let y = 0; y < this.size; y += 1) {
      for (let x = 0; x < this.size; x += 1) {
        if (snap.at(y)?.at(x) !== '.') continue;
        const touches = dirs.some(([dx, dy]) => {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= this.size || ny >= this.size) return false;
          const v = snap.at(ny)?.at(nx);
          return v !== undefined && v !== '.' && !skip?.has(v);
        });
        if (touches) {
          this.px(x, y, ink);
        }
      }
    }
  }

  muzzleFlash(cx: number, cy: number, phase: number): void {
    if (phase === 0) {
      this.ellipse(cx, cy, 2.2, 2.2, 'O');
      this.rect(cx - 1, cy - 1, 2, 2, 'Y');
      this.px(cx, cy, 'W');
    } else if (phase === 1) {
      this.ellipse(cx, cy, 4.2, 3.5, 'E');
      this.ellipse(cx, cy, 3.2, 2.6, 'O');
      this.ellipse(cx, cy, 2.1, 1.8, 'Y');
      this.rect(cx - 1, cy - 1, 2, 2, 'W');
    } else {
      this.ellipse(cx + 1, cy, 2.2, 1.8, 'E');
      this.px(cx + 1, cy, 'O');
    }
  }

  toRows(): string[] {
    return this.data.map((r) => r.join(''));
  }
}

export function createTileGrid(fill: PaletteKey = '.'): PixelGrid {
  return new PixelGrid(fill, NATIVE_TILE_SIZE);
}

const OUTLINE_SAFE_KEYS = new Set<string>(['K', 'X', '4', 'F']);

function expandEpxQuad(
  p: string,
  a: string,
  b: string,
  c: string,
  d: string,
  preserveOutline: boolean
): readonly [string, string, string, string] {
  const e0 = c === a && c !== d && a !== b ? a : p;
  const e1 = a === b && a !== c && b !== d ? b : p;
  const e2 = d === c && d !== b && c !== a ? c : p;
  const e3 = b === d && b !== a && d !== c ? d : p;
  if (!preserveOutline || !OUTLINE_SAFE_KEYS.has(p)) {
    return [e0, e1, e2, e3];
  }
  return [e0 === '.' ? p : e0, e1 === '.' ? p : e1, e2 === '.' ? p : e2, e3 === '.' ? p : e3];
}

/**
 * Palette-preserving Scale2x (EPX) pixel-art upscaler (32x32 -> 64x64).
 * Smooths diagonal silhouettes while preserving hard alpha, exact palette keys,
 * and dark outline containment around non-transparent pixels.
 */
export function upscalePixelArt2x(rows: readonly string[], preserveOutline = true): string[] {
  const srcH = rows.length;
  const srcW = rows[0]?.length ?? 0;
  const dstH = srcH * 2;
  const dstW = srcW * 2;
  const out: string[][] = Array.from({ length: dstH }, () => Array<string>(dstW).fill('.'));

  const at = (x: number, y: number): string => {
    if (y < 0 || y >= srcH || x < 0 || x >= srcW) return '.';
    return rows[y]?.charAt(x) ?? '.';
  };

  for (let y = 0; y < srcH; y += 1) {
    for (let x = 0; x < srcW; x += 1) {
      const [e0, e1, e2, e3] = expandEpxQuad(
        at(x, y),
        at(x, y - 1),
        at(x + 1, y),
        at(x - 1, y),
        at(x, y + 1),
        preserveOutline
      );
      const r0 = out.at(y * 2);
      const r1 = out.at(y * 2 + 1);
      if (r0 && r1) {
        r0[x * 2] = e0;
        r0[x * 2 + 1] = e1;
        r1[x * 2] = e2;
        r1[x * 2 + 1] = e3;
      }
    }
  }

  return out.map((r) => r.join(''));
}
