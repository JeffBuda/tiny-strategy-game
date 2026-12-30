import { PixelGrid, upscalePixelArt2x } from './pixel-grid.ts';

export type FxTileId =
  | 'arrow_tail'
  | 'arrow_straight'
  | 'arrow_corner'
  | 'arrow_head'
  | 'explosion_0'
  | 'explosion_1'
  | 'explosion_2'
  | 'explosion_3'
  | 'explosion_4'
  | 'badge_capture'
  | 'badge_repair'
  | 'badge_low_supply'
  | 'badge_dive';

/** Canonical horizontal (East) movement arrow tail. Rotate by 90° increments at draw time. */
function makeArrowTail(): string[] {
  const g = new PixelGrid('.');
  g.rect(12, 11, 20, 10, 'E');
  g.hline(12, 11, 20, 'O');
  g.hline(13, 12, 19, 'Y');
  g.hline(13, 13, 19, 'Y');
  g.hline(12, 20, 20, 'K');
  g.hline(12, 10, 20, 'K');
  g.vline(11, 11, 10, 'K');
  return g.toRows();
}

/** Canonical horizontal movement arrow segment. */
function makeArrowStraight(): string[] {
  const g = new PixelGrid('.');
  g.rect(0, 11, 32, 10, 'E');
  g.hline(0, 11, 32, 'O');
  g.hline(0, 12, 32, 'Y');
  g.hline(0, 13, 32, 'Y');
  g.hline(0, 10, 32, 'K');
  g.hline(0, 21, 32, 'K');
  return g.toRows();
}

/** Canonical corner turning from West -> South (rotate by 0/90/180/270° for all 4 turns). */
function makeArrowCorner(): string[] {
  const g = new PixelGrid('.');
  g.rect(0, 11, 21, 10, 'E');
  g.rect(11, 11, 10, 21, 'E');
  g.hline(0, 11, 20, 'O');
  g.hline(0, 12, 19, 'Y');
  g.hline(0, 13, 18, 'Y');
  g.vline(12, 12, 20, 'Y');
  g.vline(13, 13, 19, 'Y');
  g.vline(11, 21, 11, 'O');
  g.outline('K');
  // Clear outer seam outline pixels so segments join seamlessly
  g.vline(0, 11, 10, 'E');
  g.px(0, 11, 'O');
  g.px(0, 12, 'Y');
  g.px(0, 13, 'Y');
  g.hline(11, 31, 10, 'E');
  g.px(11, 31, 'O');
  g.px(12, 31, 'Y');
  g.px(13, 31, 'Y');
  return g.toRows();
}

/** Canonical East-pointing arrowhead. */
function makeArrowHead(): string[] {
  const g = new PixelGrid('.');
  g.rect(0, 11, 14, 10, 'E');
  g.poly(
    [
      [12, 5],
      [29, 16],
      [12, 27],
    ],
    'E'
  );
  g.poly(
    [
      [13, 8],
      [26, 16],
      [13, 21],
    ],
    'O'
  );
  g.poly(
    [
      [14, 10],
      [23, 16],
      [14, 18],
    ],
    'Y'
  );
  g.hline(0, 12, 15, 'Y');
  g.hline(0, 13, 15, 'Y');
  g.outline('K');
  g.vline(0, 11, 10, 'E');
  g.px(0, 12, 'Y');
  g.px(0, 13, 'Y');
  return g.toRows();
}

/** 5-frame pixel explosion (W -> Y -> O -> E -> D). */
function makeExplosion(frame: number): string[] {
  const g = new PixelGrid('.');
  if (frame === 0) {
    g.ellipse(16, 16, 6, 6, 'O');
    g.ellipse(16, 16, 4, 4, 'Y');
    g.ellipse(15, 15, 2.5, 2.5, 'W');
  } else if (frame === 1) {
    g.ellipse(16, 16, 11, 11, 'E');
    g.ellipse(15, 15, 8.5, 8.5, 'O');
    g.ellipse(15, 15, 6, 6, 'Y');
    g.ellipse(14, 14, 3.5, 3.5, 'W');
  } else if (frame === 2) {
    g.ellipse(16, 16, 13, 12, 'D');
    g.ellipse(16, 15, 11, 10, 'E');
    g.ellipse(14, 14, 8, 7, 'O');
    g.ellipse(13, 13, 4.5, 4.5, 'Y');
    g.ellipse(12, 12, 2, 2, 'W');
  } else if (frame === 3) {
    g.ellipse(11, 13, 6, 6, 'D');
    g.ellipse(21, 18, 6, 6, 'D');
    g.ellipse(17, 11, 5, 5, 'E');
    g.ellipse(14, 20, 5, 5, 'E');
    g.ellipse(16, 16, 4, 4, 'O');
    g.px(15, 15, 'Y');
  } else {
    g.ellipse(9, 10, 4, 4, 'D');
    g.ellipse(22, 12, 3.5, 3.5, 'D');
    g.ellipse(12, 22, 4, 4, 'D');
    g.ellipse(21, 22, 3, 3, 'M');
    g.px(10, 9, 'M');
    g.px(21, 11, 'M');
  }
  return g.toRows();
}

/** 6×6 micro-badges anchored at top-left (1,1..6,6) of a 32×32 tile for O(1) atlas blitting. */
function makeMicroBadge(kind: 'capture' | 'repair' | 'low_supply' | 'dive'): string[] {
  const g = new PixelGrid('.');
  g.rect(0, 0, 8, 8, 'K');
  if (kind === 'capture') {
    g.vline(2, 1, 6, 'W');
    g.rect(3, 1, 4, 3, 'E');
    g.hline(3, 1, 3, 'Y');
  } else if (kind === 'repair') {
    g.rect(2, 2, 4, 4, 'L');
    g.px(2, 2, 'W');
    g.px(5, 5, 'M');
    g.px(1, 5, 'C');
    g.px(5, 1, 'C');
  } else if (kind === 'low_supply') {
    g.rect(1, 1, 6, 6, 'Y');
    g.vline(3, 2, 3, 'E');
    g.vline(4, 2, 3, 'E');
    g.px(3, 6, 'E');
    g.px(4, 6, 'E');
  } else {
    g.rect(1, 1, 6, 6, 'B');
    g.hline(2, 2, 4, 'C');
    g.hline(2, 4, 4, 'Q');
    g.px(3, 5, 'W');
    g.px(4, 5, 'W');
  }
  return g.toRows();
}

export const FX_TILE_IDS: readonly FxTileId[] = [
  'arrow_tail',
  'arrow_straight',
  'arrow_corner',
  'arrow_head',
  'explosion_0',
  'explosion_1',
  'explosion_2',
  'explosion_3',
  'explosion_4',
  'badge_capture',
  'badge_repair',
  'badge_low_supply',
  'badge_dive',
];

export function buildFxTile(id: FxTileId): string[] {
  let raw32: string[];
  switch (id) {
    case 'arrow_tail':
      raw32 = makeArrowTail();
      break;
    case 'arrow_straight':
      raw32 = makeArrowStraight();
      break;
    case 'arrow_corner':
      raw32 = makeArrowCorner();
      break;
    case 'arrow_head':
      raw32 = makeArrowHead();
      break;
    case 'explosion_0':
      raw32 = makeExplosion(0);
      break;
    case 'explosion_1':
      raw32 = makeExplosion(1);
      break;
    case 'explosion_2':
      raw32 = makeExplosion(2);
      break;
    case 'explosion_3':
      raw32 = makeExplosion(3);
      break;
    case 'explosion_4':
      raw32 = makeExplosion(4);
      break;
    case 'badge_capture':
      raw32 = makeMicroBadge('capture');
      break;
    case 'badge_repair':
      raw32 = makeMicroBadge('repair');
      break;
    case 'badge_low_supply':
      raw32 = makeMicroBadge('low_supply');
      break;
    case 'badge_dive':
      raw32 = makeMicroBadge('dive');
      break;
  }
  return upscalePixelArt2x(raw32, true);
}
