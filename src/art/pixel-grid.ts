import type { PaletteKey } from './palette.ts';

export type { PaletteKey };

export class PixelGrid {
  readonly size = 32;
  readonly data: PaletteKey[][];

  constructor(fill: PaletteKey = '.') {
    this.data = Array.from({ length: 32 }, () => Array<PaletteKey>(32).fill(fill));
  }

  px(x: number, y: number, ch: PaletteKey): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (iy >= 0 && iy < 32 && ix >= 0 && ix < 32) {
      const row = this.data.at(iy);
      if (row) row[ix] = ch;
    }
  }

  get(x: number, y: number): PaletteKey {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (iy < 0 || iy >= 32 || ix < 0 || ix >= 32) return '.';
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
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) {
          this.px(x, y, ch);
        }
      }
    }
  }

  poly(pts: readonly (readonly [number, number])[], ch: PaletteKey): void {
    let minY = 32;
    let maxY = 0;
    for (const [, y] of pts) {
      minY = Math.min(minY, Math.floor(y));
      maxY = Math.max(maxY, Math.ceil(y));
    }
    for (let y = Math.max(0, minY); y <= Math.min(31, maxY); y += 1) {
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
        const endX = Math.min(31, Math.floor(right + 0.5));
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
    for (let y = 0; y < 32; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        if (snap.at(y)?.at(x) !== '.') continue;
        const touches = dirs.some(([dx, dy]) => {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= 32 || ny >= 32) return false;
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
