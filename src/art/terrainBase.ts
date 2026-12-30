import { createTileGrid, NATIVE_TILE_SIZE, type PixelGrid } from './pixel-grid.ts';

/** Cardinal bitmask constants (N=1, E=2, S=4, W=8) covering all 16 permutations (0..15). */
export const BIT_N = 1;
export const BIT_E = 2;
export const BIT_S = 4;
export const BIT_W = 8;

const S = NATIVE_TILE_SIZE; // 64

/** Deterministic spatial hash in [0, 1) for crisp organic pixel variation. */
export function tileHash(x: number, y: number, seed = 0): number {
  const n = Math.imul(x * 374761393 + y * 668265263 + seed * 1442695041, 1274126177);
  return (((n ^ (n >>> 16)) >>> 0) % 1024) / 1024;
}

/** Seamless 64x64 meadow grass base with soft sunlight mottling & grass tufts. */
export function fillGrassBase(g: PixelGrid, variant = 0): void {
  g.rect(0, 0, S, S, 'g');
  // Subtle sunlit patches (stay 2px inside borders so tile edges join seamlessly)
  for (let y = 2; y < S - 2; y += 1) {
    for (let x = 2; x < S - 2; x += 1) {
      const h = tileHash(x, y, 17 + variant * 31);
      if (h < 0.055) {
        g.px(x, y, 'G');
        if (h < 0.025 && x + 1 < S - 2) g.px(x + 1, y, 'G');
      } else if (h > 0.962) {
        g.px(x, y, 'f');
        if (h > 0.985 && y + 1 < S - 2) g.px(x, y + 1, 'f');
      }
    }
  }
  // Structured sunlit grass tuft accents
  const tufts: readonly (readonly [number, number])[] =
    variant === 1
      ? [
          [10, 12],
          [38, 16],
          [22, 42],
          [50, 48],
          [14, 52],
        ]
      : variant === 2
        ? [
            [18, 10],
            [48, 22],
            [12, 34],
            [36, 46],
            [52, 54],
          ]
        : variant === 3
          ? [
              [8, 20],
              [30, 12],
              [46, 36],
              [20, 50],
              [42, 56],
            ]
          : [
              [8, 11],
              [34, 18],
              [50, 14],
              [16, 38],
              [44, 46],
              [26, 54],
            ];
  for (const [tx, ty] of tufts) {
    g.hline(tx, ty, 3, 'G');
    g.px(tx + 1, ty - 1, 'G');
    g.px(tx + 2, ty + 1, 'f');
  }
  // Tiny subtle wildflower flecks on meadow variants 1 & 2
  if (variant === 1) {
    g.px(26, 22, 'Y');
    g.px(48, 34, 'W');
  } else if (variant === 2) {
    g.px(16, 46, 'W');
    g.px(42, 16, 'Y');
  }
}

/** Seamless 64x64 animated ocean water with wrapping wave troughs & sunlit crests. */
export function fillSeaWater(g: PixelGrid, frame: number): void {
  g.rect(0, 0, S, S, 'b');
  const shift = (frame * 5) % S;
  // Gentle deep-water ripples wrapping cleanly modulo 64
  for (let y = 0; y < S; y += 8) {
    const rowShift = ((y / 8) % 2) * 8;
    for (let x = 0; x < S; x += 16) {
      const sx = (x + shift + rowShift) % S;
      for (let i = 0; i < 4; i += 1) {
        g.px((sx + i) % S, y, 'B');
      }
    }
  }
  // Animated sunlit wave glints wrapping cleanly modulo 64
  const crests: readonly (readonly [number, number])[] = [
    [4, 5],
    [28, 7],
    [50, 11],
    [14, 17],
    [38, 21],
    [8, 27],
    [32, 31],
    [54, 35],
    [18, 41],
    [44, 45],
    [6, 51],
    [28, 55],
    [48, 60],
  ];
  for (const [wx, wy] of crests) {
    const sx = (wx + frame * 7) % S;
    for (let i = 0; i < 8; i += 1) {
      g.px((sx + i) % S, wy, 'q');
    }
    for (let i = 2; i < 6; i += 1) {
      g.px((sx + i) % S, (wy - 1 + S) % S, 'Q');
    }
  }
}

/** Rich multi-layered 64x64 canopy tree with bark trunk, ground shadow, and sunlit crown. */
export function drawTree64(g: PixelGrid, cx: number, cy: number, radius = 11): void {
  const rx = Math.max(6, Math.round(radius));
  const ry = Math.max(5, Math.round(radius * 0.85));
  // Ground cast shadow
  g.ellipse(cx + 2, cy + ry + 3, rx - 1, Math.max(3, Math.round(ry * 0.4)), 'F');
  // Trunk
  g.rect(cx - 2, cy + ry - 2, 5, 7, 'T');
  g.vline(cx - 2, cy + ry - 1, 5, 'R');
  g.vline(cx + 2, cy + ry - 1, 6, 't');
  // Outer shaded foliage silhouette
  g.ellipse(cx, cy + 1, rx, ry, 'F');
  // Main dense canopy
  g.ellipse(cx, cy, rx - 1, ry - 1, 'f');
  // Mid sunlit foliage cluster (top-left biased)
  g.ellipse(cx - Math.round(rx * 0.18), cy - Math.round(ry * 0.2), rx - 3, ry - 3, 'g');
  // Bright sunlit leaf crowns
  g.ellipse(
    cx - Math.round(rx * 0.3),
    cy - Math.round(ry * 0.35),
    Math.max(2, rx - 6),
    Math.max(2, ry - 5),
    'G'
  );
  g.ellipse(
    cx + Math.round(rx * 0.15),
    cy - Math.round(ry * 0.25),
    Math.max(2, rx - 7),
    Math.max(2, ry - 6),
    'G'
  );
  // Crisp sunlit leaf speckles
  g.px(cx - Math.round(rx * 0.42), cy - Math.round(ry * 0.45), 'G');
  g.px(cx - Math.round(rx * 0.1), cy - Math.round(ry * 0.55), 'G');
  // Deep shadow rim along bottom-right canopy edge
  g.hline(cx - Math.round(rx * 0.45), cy + ry - 1, Math.round(rx * 0.95), 'F');
}

/** Craggy faceted 64x64 alpine peak with sunlit slope, shaded cliff, snowcap & foothills. */
export function drawMountainPeak64(
  g: PixelGrid,
  cx: number,
  baseY: number,
  halfW: number,
  height: number,
  snowCap = true
): void {
  const tipY = baseY - height;
  const leftX = cx - halfW;
  const rightX = cx + halfW;

  // Foothill shadow base
  g.ellipse(cx + 2, baseY, halfW, Math.max(4, Math.round(height * 0.16)), 'F');

  // Outer silhouette in dark outline ink
  g.poly(
    [
      [leftX - 1, baseY],
      [cx - Math.round(halfW * 0.35), tipY + Math.round(height * 0.24)],
      [cx, tipY - 1],
      [cx + Math.round(halfW * 0.38), tipY + Math.round(height * 0.28)],
      [rightX + 1, baseY],
    ],
    'K'
  );

  // Main rocky body (mid sandstone/stone)
  g.poly(
    [
      [leftX, baseY - 1],
      [cx - Math.round(halfW * 0.34), tipY + Math.round(height * 0.25)],
      [cx, tipY],
      [cx + Math.round(halfW * 0.37), tipY + Math.round(height * 0.29)],
      [rightX, baseY - 1],
    ],
    'R'
  );

  // Sunlit left ridge facet
  g.poly(
    [
      [leftX + 2, baseY - 2],
      [cx - Math.round(halfW * 0.32), tipY + Math.round(height * 0.26)],
      [cx, tipY + 1],
      [cx - Math.round(halfW * 0.04), baseY - 2],
    ],
    'r'
  );

  // Secondary rocky shadow crag on left face
  g.poly(
    [
      [cx - Math.round(halfW * 0.48), baseY - 2],
      [cx - Math.round(halfW * 0.26), tipY + Math.round(height * 0.5)],
      [cx - Math.round(halfW * 0.15), baseY - 2],
    ],
    'R'
  );

  // Shaded right cliff face
  g.poly(
    [
      [cx + 1, tipY + 2],
      [cx + Math.round(halfW * 0.35), tipY + Math.round(height * 0.3)],
      [rightX - 1, baseY - 1],
      [cx + Math.round(halfW * 0.04), baseY - 1],
    ],
    'T'
  );

  // Deep shadow facet along far right slope
  g.poly(
    [
      [cx + Math.round(halfW * 0.22), tipY + Math.round(height * 0.35)],
      [rightX - 1, baseY - 1],
      [cx + Math.round(halfW * 0.36), baseY - 1],
    ],
    't'
  );

  if (snowCap) {
    const snowDrop = Math.round(height * 0.34);
    // Shaded snowcap right side
    g.poly(
      [
        [cx - Math.round(halfW * 0.3), tipY + snowDrop],
        [cx, tipY],
        [cx + Math.round(halfW * 0.33), tipY + snowDrop],
        [cx + Math.round(halfW * 0.16), tipY + snowDrop + 4],
        [cx + 2, tipY + snowDrop - 2],
        [cx - Math.round(halfW * 0.12), tipY + snowDrop + 3],
      ],
      'L'
    );
    // Bright sunlit snow left facet
    g.poly(
      [
        [cx - Math.round(halfW * 0.28), tipY + snowDrop - 1],
        [cx, tipY],
        [cx + 1, tipY + snowDrop - 2],
        [cx - Math.round(halfW * 0.12), tipY + snowDrop + 2],
      ],
      'W'
    );
  }

  // Scattered scree rocks at mountain base
  for (let i = -3; i <= 3; i += 1) {
    const bx = cx + Math.round((i / 3.5) * halfW);
    g.rect(bx - 1, baseY - 2, 3, 2, i < 0 ? 'r' : 't');
  }
}

/**
 * Signed-distance helper for a 64x64 road tile covering ALL 16 cardinal permutations (0..15).
 * Road band at tile edges is strictly [17..46] (asphalt [18..45], curb at 16-17 & 46-47, verge 14-15 & 48-49),
 * guaranteeing sub-pixel alignment across straight, curved, T, 4-way, and dead-end tiles.
 */
function distanceToRoadCenterline(x: number, y: number, mask: number): number {
  const n = (mask & BIT_N) !== 0;
  const e = (mask & BIT_E) !== 0;
  const s = (mask & BIT_S) !== 0;
  const w = (mask & BIT_W) !== 0;
  const cx = 31.5;
  const cy = 31.5;

  if (mask === 0) {
    return Math.hypot(x - cx, y - cy);
  }

  // Smooth circular 90-degree bends (N+E, E+S, S+W, W+N)
  if (mask === (BIT_N | BIT_E)) return Math.abs(Math.hypot(x - 63.5, y + 0.5) - 32);
  if (mask === (BIT_E | BIT_S)) return Math.abs(Math.hypot(x - 63.5, y - 63.5) - 32);
  if (mask === (BIT_S | BIT_W)) return Math.abs(Math.hypot(x + 0.5, y - 63.5) - 32);
  if (mask === (BIT_W | BIT_N)) return Math.abs(Math.hypot(x + 0.5, y + 0.5) - 32);

  // Union of cardinal road arms meeting at center
  let minD = 999;
  const segDist = (ax: number, ay: number, bx: number, by: number): number => {
    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / lenSq)) : 0;
    return Math.hypot(x - (ax + vx * t), y - (ay + vy * t));
  };
  if (n) minD = Math.min(minD, segDist(cx, cy, cx, -1));
  if (s) minD = Math.min(minD, segDist(cx, cy, cx, 64));
  if (e) minD = Math.min(minD, segDist(cx, cy, 64, cy));
  if (w) minD = Math.min(minD, segDist(cx, cy, -1, cy));

  // Smooth rounded inner corner fillets on T-intersections and 4-way intersections (zero corner artifacts)
  const armHalfW = 13.8;
  const filletR = 7.5;
  const applyFillet = (sx: 1 | -1, sy: 1 | -1) => {
    const fx = cx + sx * (armHalfW + filletR);
    const fy = cy + sy * (armHalfW + filletR);
    const inCornerBox =
      (sx > 0 ? x >= cx && x <= fx : x <= cx && x >= fx) &&
      (sy > 0 ? y >= cy && y <= fy : y <= cy && y >= fy);
    if (!inCornerBox) return;
    const dCorner = Math.hypot(x - fx, y - fy);
    const filletDist = armHalfW + filletR - dCorner;
    minD = Math.min(minD, Math.max(0, filletDist));
  };
  if (n && e) applyFillet(1, -1);
  if (e && s) applyFillet(1, 1);
  if (s && w) applyFillet(-1, 1);
  if (w && n) applyFillet(-1, -1);

  return minD;
}

function pickRoadAsphaltKey(
  distGrid: readonly (readonly number[])[],
  x: number,
  y: number,
  d: number,
  asphaltRadius: number,
  mask: number
): 'A' | 'D' | 'a' {
  const litSide = d > asphaltRadius - 2.0 && (distGrid[Math.max(0, y - 1)]?.[x] ?? 0) > d;
  if (litSide) return 'A';
  const shadeSide = d > asphaltRadius - 1.8 && (distGrid[Math.min(S - 1, y + 1)]?.[x] ?? 0) > d;
  if (shadeSide) return 'D';
  return tileHash(x, y, 101 + mask) < 0.86 ? 'a' : 'A';
}

function paintRoadPixel(
  g: PixelGrid,
  distGrid: readonly (readonly number[])[],
  x: number,
  y: number,
  mask: number,
  asphaltRadius: number,
  curbRadius: number,
  vergeRadius: number
): void {
  const d = distGrid[y]?.[x] ?? 999;
  if (d <= asphaltRadius) {
    g.px(x, y, pickRoadAsphaltKey(distGrid, x, y, d, asphaltRadius, mask));
    return;
  }
  if (d <= curbRadius) {
    const dNW = distGrid[Math.max(0, y - 1)]?.[Math.max(0, x - 1)] ?? d;
    g.px(x, y, d <= asphaltRadius + 1.0 ? (dNW >= d ? 'L' : 'M') : 'D');
    return;
  }
  if (d <= vergeRadius) {
    const h = tileHash(x, y, 211 + mask);
    if (d <= curbRadius + 1.1) {
      g.px(x, y, h < 0.65 ? 'r' : 'R');
    } else if (h < 0.62) {
      g.px(x, y, h < 0.42 ? 'f' : 'r');
    }
  }
}

const ROAD_CURVE_SPECS: Readonly<
  Record<
    number,
    { readonly px: number; readonly py: number; readonly startRad: number } | undefined
  >
> = {
  [BIT_N | BIT_E]: { px: 63.5, py: -0.5, startRad: Math.PI / 2 },
  [BIT_E | BIT_S]: { px: 63.5, py: 63.5, startRad: Math.PI },
  [BIT_S | BIT_W]: { px: -0.5, py: 63.5, startRad: (3 * Math.PI) / 2 },
  [BIT_W | BIT_N]: { px: -0.5, py: -0.5, startRad: 0 },
};

function drawRoadPlazaMarkings(g: PixelGrid): void {
  for (let a = 0; a < 16; a += 2) {
    const rad = (a / 16) * Math.PI * 2;
    g.rect(Math.round(31 + Math.cos(rad) * 9), Math.round(31 + Math.sin(rad) * 9), 2, 2, 'W');
  }
  g.ellipse(31.5, 31.5, 4, 4, 'L');
  g.ellipse(31.5, 31.5, 2, 2, 'a');
}

function drawRoadCurveMarkings(
  g: PixelGrid,
  spec: { readonly px: number; readonly py: number; readonly startRad: number }
): void {
  for (let step = 4; step <= 86; step += 1) {
    if (Math.floor(step / 14) % 2 !== 0) continue;
    const rad = spec.startRad + (step / 90) * (Math.PI / 2);
    const px = Math.round(spec.px + Math.cos(rad) * 32);
    const py = Math.round(spec.py + Math.sin(rad) * 32);
    g.rect(px - 1, py - 1, 2, 2, 'Y');
  }
}

function drawRoadJunctionCrosswalks(g: PixelGrid, mask: number): void {
  if ((mask & BIT_N) !== 0) for (let x = 20; x <= 42; x += 5) g.rect(x, 13, 3, 4, 'W');
  if ((mask & BIT_S) !== 0) for (let x = 20; x <= 42; x += 5) g.rect(x, 47, 3, 4, 'W');
  if ((mask & BIT_W) !== 0) for (let y = 20; y <= 42; y += 5) g.rect(13, y, 4, 3, 'W');
  if ((mask & BIT_E) !== 0) for (let y = 20; y <= 42; y += 5) g.rect(47, y, 4, 3, 'W');
  g.ellipse(31.5, 31.5, 7, 7, 'A');
  g.ellipse(31.5, 31.5, 5, 5, 'a');
}

function drawRoadStraightAndJunctionMarkings(g: PixelGrid, mask: number, degree: number): void {
  const stopNearCenter = degree >= 3 ? 16 : 28;
  if ((mask & BIT_N) !== 0) {
    for (let y = 3; y < stopNearCenter; y += 12) g.rect(31, y, 2, 6, 'Y');
  }
  if ((mask & BIT_S) !== 0) {
    for (let y = S - 9; y >= S - stopNearCenter; y -= 12) g.rect(31, y, 2, 6, 'Y');
  }
  if ((mask & BIT_W) !== 0) {
    for (let x = 3; x < stopNearCenter; x += 12) g.rect(x, 31, 6, 2, 'Y');
  }
  if ((mask & BIT_E) !== 0) {
    for (let x = S - 9; x >= S - stopNearCenter; x -= 12) g.rect(x, 31, 6, 2, 'Y');
  }

  if (mask === (BIT_N | BIT_S)) g.rect(31, 29, 2, 6, 'Y');
  if (mask === (BIT_E | BIT_W)) g.rect(29, 31, 6, 2, 'Y');

  if (degree >= 3) {
    drawRoadJunctionCrosswalks(g, mask);
  } else if (degree === 1) {
    g.ellipse(31.5, 31.5, 5, 5, 'A');
    g.ellipse(31.5, 31.5, 3, 3, 'L');
    g.ellipse(31.5, 31.5, 1.5, 1.5, 'a');
  }
}

/** Build any of the 16 cardinal road permutations (0..15) natively at 64x64. */
export function makeRoadMask(mask: number): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g);

  const degree =
    ((mask & BIT_N) !== 0 ? 1 : 0) +
    ((mask & BIT_E) !== 0 ? 1 : 0) +
    ((mask & BIT_S) !== 0 ? 1 : 0) +
    ((mask & BIT_W) !== 0 ? 1 : 0);

  const asphaltRadius = mask === 0 ? 17.5 : 13.8;
  const curbRadius = asphaltRadius + 2.0;
  const vergeRadius = curbRadius + 2.5;

  const distGrid: number[][] = Array.from({ length: S }, (_, y) =>
    Array.from({ length: S }, (_, x) => distanceToRoadCenterline(x, y, mask))
  );

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      paintRoadPixel(g, distGrid, x, y, mask, asphaltRadius, curbRadius, vergeRadius);
    }
  }

  const curveSpec = ROAD_CURVE_SPECS[mask];
  if (mask === 0) {
    drawRoadPlazaMarkings(g);
  } else if (curveSpec) {
    drawRoadCurveMarkings(g, curveSpec);
  } else {
    drawRoadStraightAndJunctionMarkings(g, mask, degree);
  }

  return g.toRows();
}

/** Signed-distance helper for a 64x64 meandering river tile covering ALL 16 cardinal permutations. */
function distanceToRiverCenterline(x: number, y: number, mask: number): number {
  const n = (mask & BIT_N) !== 0;
  const e = (mask & BIT_E) !== 0;
  const s = (mask & BIT_S) !== 0;
  const w = (mask & BIT_W) !== 0;
  const cx = 31.5;
  const cy = 31.5;

  // Organic wobble tapers to 0 at tile edges (x/y near 0 or 63) so adjacent edges match cleanly!
  const edgeFade =
    Math.sin((Math.max(0, Math.min(63, x)) / 63) * Math.PI) *
    Math.sin((Math.max(0, Math.min(63, y)) / 63) * Math.PI);
  const wobble = Math.sin(x * 0.24 + y * 0.19) * 1.9 * edgeFade;

  if (mask === 0) {
    return Math.hypot(x - cx, y - cy) + wobble * 0.9;
  }
  if (mask === (BIT_N | BIT_E)) return Math.abs(Math.hypot(x - 63.5, y + 0.5) - 32) + wobble;
  if (mask === (BIT_E | BIT_S)) return Math.abs(Math.hypot(x - 63.5, y - 63.5) - 32) + wobble;
  if (mask === (BIT_S | BIT_W)) return Math.abs(Math.hypot(x + 0.5, y - 63.5) - 32) + wobble;
  if (mask === (BIT_W | BIT_N)) return Math.abs(Math.hypot(x + 0.5, y + 0.5) - 32) + wobble;

  let minD = 999;
  const segDist = (ax: number, ay: number, bx: number, by: number): number => {
    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / lenSq)) : 0;
    return Math.hypot(x - (ax + vx * t), y - (ay + vy * t));
  };
  if (n) minD = Math.min(minD, segDist(cx, cy, cx, -1));
  if (s) minD = Math.min(minD, segDist(cx, cy, cx, 64));
  if (e) minD = Math.min(minD, segDist(cx, cy, 64, cy));
  if (w) minD = Math.min(minD, segDist(cx, cy, -1, cy));

  return minD + wobble;
}

function paintRiverWaterPixel(
  g: PixelGrid,
  x: number,
  y: number,
  d: number,
  shallowRadius: number,
  frame: number,
  flowShift: number,
  isVerticalPrimary: boolean
): void {
  const flowCoord = isVerticalPrimary ? y - flowShift : x + flowShift;
  const ripple = ((flowCoord % 14) + 14) % 14;
  const crossCoord = isVerticalPrimary ? x : y;
  if (d > shallowRadius) {
    g.px(x, y, (x + y + frame) % 5 === 0 ? 'Q' : 'C');
    return;
  }
  if (d < 4.8 && ripple >= 2 && ripple <= 6 && (crossCoord % 5 === 1 || crossCoord % 5 === 2)) {
    g.px(x, y, 'q');
    return;
  }
  if (ripple >= 8 && ripple <= 11 && crossCoord % 7 === 3) {
    g.px(x, y, 'Q');
    return;
  }
  if (ripple === 0 && crossCoord % 6 === 2) {
    g.px(x, y, 'C');
    return;
  }
  g.px(x, y, d < 6.0 ? 'b' : 'c');
}

function paintRiverBankPixel(
  g: PixelGrid,
  x: number,
  y: number,
  d: number,
  innerBankRadius: number,
  mask: number
): void {
  if (d <= innerBankRadius) {
    const dTop = distanceToRiverCenterline(x, Math.max(0, y - 2), mask);
    const h = tileHash(x, y, 307 + mask);
    g.px(x, y, dTop > d ? (h < 0.6 ? 'T' : 't') : h < 0.55 ? 'R' : 'r');
    return;
  }
  const h = tileHash(x, y, 401 + mask);
  if (d <= innerBankRadius + 1.1) {
    g.px(x, y, h < 0.5 ? 'R' : 'f');
  } else if (h < 0.55) {
    g.px(x, y, 'f');
  } else if (h < 0.72) {
    g.px(x, y, 'G');
  }
}

function paintRiverIntoGrid(g: PixelGrid, mask: number, frame: number): void {
  fillGrassBase(g);
  const waterRadius = mask === 0 ? 17.5 : 13.5;
  const shallowRadius = waterRadius - 2.6;
  const innerBankRadius = waterRadius + 2.4;
  const outerBankRadius = innerBankRadius + 2.8;
  const flowShift = frame * 5;
  const isVerticalPrimary = (mask & (BIT_N | BIT_S)) !== 0 && (mask & (BIT_E | BIT_W)) === 0;

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const d = distanceToRiverCenterline(x, y, mask);
      if (d <= waterRadius) {
        paintRiverWaterPixel(g, x, y, d, shallowRadius, frame, flowShift, isVerticalPrimary);
      } else if (d <= outerBankRadius) {
        paintRiverBankPixel(g, x, y, d, innerBankRadius, mask);
      }
    }
  }
}

/** Build any of the 16 cardinal river permutations (0..15) x 3 animated frames at 64x64. */
export function makeRiverMask(mask: number, frame: number): string[] {
  const g = createTileGrid('g');
  paintRiverIntoGrid(g, mask, frame);
  return g.toRows();
}

function shoalDistanceToLand(x: number, y: number, mask: number): number {
  if (mask === 0) return Math.hypot(x - 31.5, y - 31.5) * 1.15;
  const n = (mask & BIT_N) !== 0;
  const e = (mask & BIT_E) !== 0;
  const s = (mask & BIT_S) !== 0;
  const w = (mask & BIT_W) !== 0;
  let dist = 999;
  if (n) dist = Math.min(dist, y);
  if (s) dist = Math.min(dist, 63 - y);
  if (w) dist = Math.min(dist, x);
  if (e) dist = Math.min(dist, 63 - x);
  if (n && w) dist = Math.min(dist, Math.max(0, 63 - Math.hypot(63 - x, 63 - y)));
  if (n && e) dist = Math.min(dist, Math.max(0, 63 - Math.hypot(x, 63 - y)));
  if (s && w) dist = Math.min(dist, Math.max(0, 63 - Math.hypot(63 - x, y)));
  if (s && e) dist = Math.min(dist, Math.max(0, 63 - Math.hypot(x, y)));
  return dist;
}

function paintShoalShallows(
  g: PixelGrid,
  x: number,
  y: number,
  dither: number,
  frame: number,
  h: number
): void {
  if (dither < 0.35) {
    g.px(x, y, (x + y + frame) % 6 === 0 ? 'C' : 'c');
  } else if (dither < 0.72) {
    g.px(x, y, h < 0.7 ? 'c' : 'q');
  } else if (h < 0.75) {
    g.px(x, y, h < 0.45 ? 'c' : 'q');
  }
}

function paintShoalPixel(
  g: PixelGrid,
  x: number,
  y: number,
  effDist: number,
  mask: number,
  frame: number,
  surfWave: number
): void {
  const grassLimit = mask === 0 ? -99 : 4.5;
  const drySandLimit = mask === 0 ? 15.5 : 27.5;
  const wetSandLimit = drySandLimit + 6.5;
  const foamLimit = wetSandLimit + 3.2 + surfWave;
  const shallowLimit = foamLimit + 10.5;
  const h = tileHash(x, y, 509 + mask);

  if (effDist <= grassLimit) {
    g.px(x, y, effDist <= 2.2 || h < 0.65 ? (h < 0.25 ? 'G' : 'g') : 'S');
    return;
  }
  if (effDist <= drySandLimit) {
    g.px(x, y, h < 0.05 ? 'W' : h < 0.14 ? 'r' : h > 0.92 ? 's' : 'S');
    return;
  }
  if (effDist <= wetSandLimit) {
    g.px(x, y, h < 0.22 ? 'S' : 's');
    return;
  }
  if (effDist <= foamLimit) {
    const foamBreak = (Math.floor(x / 3) + Math.floor(y / 3) + frame) % 3;
    g.px(x, y, foamBreak === 0 ? 'C' : 'Q');
    return;
  }
  if (effDist <= shallowLimit) {
    paintShoalShallows(g, x, y, (effDist - foamLimit) / (shallowLimit - foamLimit), frame, h);
  }
}

/**
 * Build any of the 16 cardinal land-adjacency shoal/beach permutations (0..15) x 3 frames at 64x64.
 * Bit = 1 means LAND borders that cardinal edge (N=1, E=2, S=4, W=8).
 */
export function makeShoalMask(mask: number, frame: number): string[] {
  const g = createTileGrid('b');
  fillSeaWater(g, frame);
  const surfWave = frame === 0 ? 0 : frame === 1 ? 1.8 : -1.2;

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const edgeRipple =
        Math.sin((x / S) * Math.PI * 2) * 1.4 + Math.cos((y / S) * Math.PI * 2) * 1.4;
      const effDist = shoalDistanceToLand(x, y, mask) + edgeRipple;
      paintShoalPixel(g, x, y, effDist, mask, frame, surfWave);
    }
  }

  return g.toRows();
}

/** Build any of the 16 cardinal forest-adjacency permutations (0..15) at 64x64. */
export function makeForestMask(mask: number): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g);

  const n = (mask & BIT_N) !== 0;
  const e = (mask & BIT_E) !== 0;
  const s = (mask & BIT_S) !== 0;
  const w = (mask & BIT_W) !== 0;

  // Shaded woodland floor & mossy undergrowth extending toward every connected forest neighbor
  g.ellipse(32, 34, 24, 22, 'f');
  g.ellipse(32, 35, 19, 17, 'F');
  if (n) g.rect(10, 0, 44, 28, 'f');
  if (s) g.rect(10, 36, 44, 28, 'f');
  if (w) g.rect(0, 10, 28, 44, 'f');
  if (e) g.rect(36, 10, 28, 44, 'f');
  if (n && w) g.rect(0, 0, 28, 28, 'f');
  if (n && e) g.rect(36, 0, 28, 28, 'f');
  if (s && w) g.rect(0, 36, 28, 28, 'f');
  if (s && e) g.rect(36, 36, 28, 28, 'f');

  // Edge-bridging canopy trees on connected sides (placed in back-to-front Y order)
  if (n) {
    drawTree64(g, 18, 4, 11);
    drawTree64(g, 44, 5, 11);
    drawTree64(g, 31, 8, 12);
  }
  if (w) {
    drawTree64(g, 5, 22, 11);
    drawTree64(g, 6, 42, 11);
  }
  if (e) {
    drawTree64(g, 58, 22, 11);
    drawTree64(g, 57, 42, 11);
  }

  // Core interior grove trees (always present)
  drawTree64(g, 20, 19, 11);
  drawTree64(g, 44, 20, 11);
  drawTree64(g, 32, 29, 12);
  drawTree64(g, 16, 41, 11);
  drawTree64(g, 47, 41, 11);
  drawTree64(g, 31, 46, 11);

  // Foreground bridging trees on southern connected edge
  if (s) {
    drawTree64(g, 18, 56, 11);
    drawTree64(g, 44, 56, 11);
    drawTree64(g, 31, 58, 11);
  }

  return g.toRows();
}

/** Build any of the 16 cardinal mountain-adjacency permutations (0..15) at 64x64. */
export function makeMountainMask(mask: number): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g);

  const n = (mask & BIT_N) !== 0;
  const e = (mask & BIT_E) !== 0;
  const s = (mask & BIT_S) !== 0;
  const w = (mask & BIT_W) !== 0;

  // Rocky alpine highland apron connecting adjacent mountain tiles
  if (n)
    g.poly(
      [
        [8, 0],
        [56, 0],
        [50, 32],
        [14, 32],
      ],
      'R'
    );
  if (s)
    g.poly(
      [
        [10, 36],
        [54, 36],
        [58, 63],
        [6, 63],
      ],
      'T'
    );
  if (w)
    g.poly(
      [
        [0, 18],
        [32, 22],
        [32, 56],
        [0, 56],
      ],
      'r'
    );
  if (e)
    g.poly(
      [
        [32, 22],
        [63, 18],
        [63, 56],
        [32, 56],
      ],
      't'
    );

  // Connecting background ridge spurs for connected neighbors
  if (n) {
    drawMountainPeak64(g, 20, 26, 16, 22, false);
    drawMountainPeak64(g, 44, 26, 16, 22, false);
  }
  if (w) {
    drawMountainPeak64(g, 6, 52, 18, 30, false);
  }
  if (e) {
    drawMountainPeak64(g, 58, 52, 18, 30, false);
  }

  // Secondary flanking peaks
  drawMountainPeak64(g, 16, 56, 14, 28, false);
  drawMountainPeak64(g, 49, 56, 14, 26, false);

  // Hero central snow-capped alpine peak
  drawMountainPeak64(g, 32, 58, 24, 48, true);

  // Connecting southern ridge spurs in foreground
  if (s) {
    drawMountainPeak64(g, 16, 63, 15, 16, false);
    drawMountainPeak64(g, 48, 63, 15, 16, false);
    drawMountainPeak64(g, 32, 63, 16, 18, false);
  }

  return g.toRows();
}

/** Build horizontal or vertical bridge over deep sea or turquoise river at 64x64 (3 frames). */
export function makeBridgeVariant(
  orientation: 'h' | 'v',
  water: 'sea' | 'river',
  frame: number
): string[] {
  const g = createTileGrid('b');

  // Paint underlying water matching the waterway it crosses!
  if (water === 'river') {
    paintRiverIntoGrid(g, orientation === 'h' ? BIT_N | BIT_S : BIT_E | BIT_W, frame);
  } else {
    fillSeaWater(g, frame);
  }

  if (orientation === 'h') {
    // Drop shadow cast on water below bridge
    g.rect(0, 48, S, 5, water === 'river' ? 'b' : 'B');
    // Main bridge deck aligned with road edges [17..46]
    g.rect(0, 17, S, 30, 'R');
    // Top steel/concrete guardrail (sunlit)
    g.hline(0, 15, S, 'K');
    g.hline(0, 16, S, 'W');
    g.hline(0, 17, S, 'L');
    g.hline(0, 18, S, 'M');
    g.hline(0, 19, S, 'D');
    // Bottom guardrail (shaded)
    g.hline(0, 44, S, 'M');
    g.hline(0, 45, S, 'D');
    g.hline(0, 46, S, 'X');
    g.hline(0, 47, S, 'K');
    // Deck planks & steel guardrail posts
    for (let x = 0; x < S; x += 6) {
      g.vline(x, 20, 24, 'T');
      g.vline(x + 1, 20, 24, 'r');
      g.rect(x + 2, 15, 2, 4, 'L');
      g.px(x + 2, 15, 'W');
      g.rect(x + 2, 44, 2, 4, 'D');
      g.px(x + 2, 44, 'M');
    }
    // Roadway asphalt runner strips & center dashed line (matches sleek dark asphalt roads)
    g.rect(0, 23, S, 18, 'a');
    g.hline(0, 23, S, 'A');
    g.hline(0, 40, S, 'D');
    for (let x = 3; x < S - 2; x += 12) {
      g.rect(x, 31, 6, 2, 'Y');
    }
  } else {
    // Drop shadow cast on water right of vertical bridge
    g.rect(48, 0, 5, S, water === 'river' ? 'b' : 'B');
    g.rect(17, 0, 30, S, 'R');
    // Left guardrail (sunlit)
    g.vline(15, 0, S, 'K');
    g.vline(16, 0, S, 'W');
    g.vline(17, 0, S, 'L');
    g.vline(18, 0, S, 'M');
    g.vline(19, 0, S, 'D');
    // Right guardrail (shaded)
    g.vline(44, 0, S, 'M');
    g.vline(45, 0, S, 'D');
    g.vline(46, 0, S, 'X');
    g.vline(47, 0, S, 'K');
    // Horizontal planks & posts
    for (let y = 0; y < S; y += 6) {
      g.hline(20, y, 24, 'T');
      g.hline(20, y + 1, 24, 'r');
      g.rect(15, y + 2, 4, 2, 'L');
      g.px(15, y + 2, 'W');
      g.rect(44, y + 2, 4, 2, 'D');
      g.px(44, y + 2, 'M');
    }
    g.rect(23, 0, 18, S, 'a');
    g.vline(23, 0, S, 'A');
    g.vline(40, 0, S, 'D');
    for (let y = 3; y < S - 2; y += 12) {
      g.rect(31, y, 2, 6, 'Y');
    }
  }

  return g.toRows();
}
