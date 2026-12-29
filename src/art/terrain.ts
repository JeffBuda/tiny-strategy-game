import { drawBuildingRoof } from './parts.ts';
import { PixelGrid } from './pixel-grid.ts';

export type TerrainId =
  | 'plains'
  | 'forest'
  | 'mountain'
  | 'road_h'
  | 'road_v'
  | 'bridge_h'
  | 'sea'
  | 'shoal'
  | 'city'
  | 'hq';

function fillGrassBase(g: PixelGrid): void {
  g.rect(0, 0, 32, 32, 'g');
  const highlights: readonly (readonly [number, number])[] = [
    [2, 3],
    [3, 3],
    [4, 4],
    [11, 2],
    [12, 2],
    [20, 5],
    [21, 5],
    [26, 3],
    [6, 12],
    [7, 12],
    [16, 10],
    [17, 11],
    [25, 13],
    [4, 21],
    [5, 22],
    [14, 19],
    [15, 19],
    [22, 23],
    [23, 23],
    [9, 28],
    [10, 28],
    [27, 27],
  ];
  for (const [x, y] of highlights) {
    g.px(x, y, 'G');
  }
  const blades: readonly (readonly [number, number])[] = [
    [5, 7],
    [6, 8],
    [18, 6],
    [28, 9],
    [10, 16],
    [11, 17],
    [22, 16],
    [7, 25],
    [19, 26],
    [20, 27],
    [29, 21],
  ];
  for (const [x, y] of blades) {
    g.px(x, y, 'f');
  }
}

function makePlains(): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  g.hline(3, 6, 3, 'G');
  g.hline(17, 15, 3, 'G');
  g.hline(8, 24, 3, 'G');
  g.hline(23, 28, 3, 'G');
  return g.toRows();
}

function drawTree(g: PixelGrid, cx: number, cy: number): void {
  g.rect(cx - 1, cy + 4, 3, 4, 'T');
  g.px(cx + 1, cy + 5, 't');
  g.ellipse(cx, cy + 1, 6, 5, 'f');
  g.ellipse(cx - 1, cy - 1, 5, 4, 'g');
  g.ellipse(cx - 2, cy - 2, 3, 2, 'G');
  g.px(cx - 3, cy - 3, 'G');
  g.hline(cx - 3, cy + 4, 6, 'F');
  g.px(cx + 4, cy + 2, 'F');
  g.px(cx + 3, cy + 3, 'F');
}

function makeForest(): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  drawTree(g, 9, 9);
  drawTree(g, 22, 10);
  drawTree(g, 15, 21);
  drawTree(g, 6, 22);
  drawTree(g, 25, 22);
  return g.toRows();
}

function makeMountain(): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  // Shadowed base and main peak
  g.poly(
    [
      [2, 29],
      [11, 8],
      [15, 4],
      [20, 10],
      [30, 29],
    ],
    'R'
  );
  // Left sunlit ridge
  g.poly(
    [
      [4, 28],
      [11, 9],
      [15, 5],
      [15, 28],
    ],
    'r'
  );
  // Right deep rocky shadow
  g.poly(
    [
      [16, 6],
      [20, 11],
      [29, 28],
      [18, 28],
    ],
    'T'
  );
  g.poly(
    [
      [20, 13],
      [29, 28],
      [23, 28],
    ],
    't'
  );
  // Secondary shoulder peak on right
  g.poly(
    [
      [18, 28],
      [23, 14],
      [29, 28],
    ],
    'T'
  );
  g.poly(
    [
      [19, 27],
      [23, 15],
      [23, 27],
    ],
    'R'
  );
  // Snow cap with top-left specular white
  g.poly(
    [
      [10, 12],
      [15, 4],
      [19, 11],
      [16, 13],
      [13, 11],
    ],
    'L'
  );
  g.poly(
    [
      [11, 11],
      [15, 4],
      [15, 11],
    ],
    'W'
  );
  // Crisp mountain crest outline
  for (let i = 0; i <= 11; i += 1) {
    g.px(15 - i, 4 + Math.round(i * 2.1), 'K');
    g.px(15 + i, 4 + Math.round(i * 2.1), 'K');
  }
  g.hline(3, 29, 26, 'F');
  return g.toRows();
}

function makeRoadH(): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  g.rect(0, 7, 32, 18, 'A');
  g.hline(0, 7, 32, 'D');
  g.hline(0, 8, 32, 'L');
  g.hline(0, 23, 32, 'a');
  g.hline(0, 24, 32, 'D');
  for (let x = 2; x < 30; x += 8) {
    g.rect(x, 15, 4, 2, 'W');
  }
  return g.toRows();
}

function makeRoadV(): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  g.rect(7, 0, 18, 32, 'A');
  g.vline(7, 0, 32, 'D');
  g.vline(8, 0, 32, 'L');
  g.vline(23, 0, 32, 'a');
  g.vline(24, 0, 32, 'D');
  for (let y = 2; y < 30; y += 8) {
    g.rect(15, y, 2, 4, 'W');
  }
  return g.toRows();
}

function fillSeaWater(g: PixelGrid, frame: number): void {
  g.rect(0, 0, 32, 32, 'b');
  for (let y = 0; y < 32; y += 4) {
    for (let x = 0; x < 32; x += 8) {
      const sx = (x + frame * 3 + (y % 8)) % 32;
      g.hline(sx, y, 3, 'B');
    }
  }
  const waves: readonly (readonly [number, number])[] = [
    [3, 5],
    [18, 8],
    [9, 16],
    [24, 20],
    [5, 26],
    [20, 29],
  ];
  for (const [wx, wy] of waves) {
    const sx = (wx + frame * 4) % 28;
    g.hline(sx, wy, 4, 'q');
    g.hline(sx + 1, wy - 1, 2, 'Q');
  }
}

function makeSea(frame: number): string[] {
  const g = new PixelGrid('b');
  fillSeaWater(g, frame);
  return g.toRows();
}

function makeBridgeH(frame: number): string[] {
  const g = new PixelGrid('b');
  fillSeaWater(g, frame);
  // Bridge shadow on water
  g.rect(0, 24, 32, 3, 'B');
  // Steel railings & wooden planks
  g.rect(0, 8, 32, 16, 'R');
  g.hline(0, 8, 32, 'K');
  g.hline(0, 9, 32, 'L');
  g.hline(0, 10, 32, 'M');
  g.hline(0, 21, 32, 'M');
  g.hline(0, 22, 32, 'D');
  g.hline(0, 23, 32, 'K');
  for (let x = 0; x < 32; x += 4) {
    g.vline(x, 11, 10, 'T');
    g.vline(x + 1, 11, 10, 'r');
    g.px(x + 2, 9, 'W');
    g.px(x + 2, 22, 'X');
  }
  return g.toRows();
}

function makeShoal(frame: number): string[] {
  const g = new PixelGrid('S');
  fillSeaWater(g, frame);
  // Sandy beach diagonally covering lower-left / center
  g.poly(
    [
      [0, 12],
      [14, 14],
      [26, 20],
      [31, 24],
      [31, 31],
      [0, 31],
    ],
    'S'
  );
  // Warm sand shadow & speckles
  g.poly(
    [
      [0, 22],
      [18, 24],
      [31, 28],
      [31, 31],
      [0, 31],
    ],
    's'
  );
  g.px(5, 19, 's');
  g.px(12, 20, 's');
  g.px(21, 26, 'S');
  // Animated surf foam line along shoreline
  const offset = frame % 3;
  for (let x = 0; x < 32; x += 1) {
    const sy = Math.round(12 + (x / 31) * 12) + (offset === 1 ? -1 : 0);
    g.px(x, sy - 2, 'c');
    g.px(x, sy - 1, (x + frame) % 3 === 0 ? 'Q' : 'C');
    g.px(x, sy, 'Q');
  }
  return g.toRows();
}

function makeCity(frame: number): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  // Concrete plaza
  g.rect(3, 18, 26, 12, 'A');
  g.hline(3, 18, 26, 'L');
  g.hline(3, 29, 26, 'D');

  // Left tall tower (bright top-left faction roof + colored upper facade)
  g.rect(5, 5, 11, 21, 'L');
  g.vline(5, 5, 21, 'W');
  g.vline(15, 6, 20, 'M');
  drawBuildingRoof(g, 4, 3, 13, 8);
  g.rect(4, 10, 13, 2, '3');
  g.hline(5, 20, 11, '2');
  g.hline(4, 2, 13, 'K');
  g.vline(4, 3, 23, 'K');
  g.vline(16, 3, 23, 'K');
  g.hline(4, 26, 13, 'K');

  // Right office block (shaded faction roof + awning)
  g.rect(17, 11, 10, 15, 'M');
  g.vline(26, 11, 15, 'D');
  drawBuildingRoof(g, 16, 8, 12, 7);
  g.rect(16, 14, 12, 2, '4');
  g.hline(17, 20, 10, '3');
  g.hline(16, 7, 12, 'K');
  g.vline(27, 8, 18, 'K');
  g.hline(16, 26, 12, 'K');

  // Twinkling windows (frame 0 vs frame 1)
  const winA = frame === 0 ? 'Y' : 'C';
  const winB = frame === 0 ? 'C' : 'Y';
  g.rect(7, 12, 3, 3, winA);
  g.rect(11, 12, 3, 3, 'D');
  g.rect(7, 17, 3, 3, 'D');
  g.rect(11, 17, 3, 3, winB);
  g.rect(9, 22, 3, 4, 'X');

  g.rect(19, 17, 3, 3, winB);
  g.rect(23, 17, 2, 3, 'D');
  g.rect(19, 22, 3, 4, 'X');
  return g.toRows();
}

function makeHq(frame: number): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  // Heavy fortress base
  g.rect(3, 20, 26, 10, 'A');
  g.hline(3, 20, 26, 'L');
  g.hline(3, 29, 26, 'D');

  // Central HQ spire
  g.rect(8, 8, 16, 20, 'L');
  g.vline(8, 8, 20, 'W');
  g.rect(20, 8, 4, 20, 'M');
  g.vline(23, 8, 20, 'D');

  // Stepped faction armor crown & wings
  drawBuildingRoof(g, 7, 6, 18, 5);
  drawBuildingRoof(g, 4, 15, 6, 11);
  drawBuildingRoof(g, 22, 16, 6, 10);

  // Dark fortress shading on lower-right
  g.rect(22, 22, 6, 5, '4');
  g.rect(16, 22, 6, 6, '3');

  // Flagpole & animated faction banner at peak
  g.vline(15, 1, 6, 'K');
  g.vline(14, 1, 5, 'L');
  if (frame === 0) {
    g.rect(16, 1, 7, 3, '2');
    g.hline(16, 1, 5, '1');
    g.hline(17, 3, 6, '3');
    g.px(22, 2, '4');
  } else {
    g.rect(16, 1, 4, 3, '2');
    g.rect(20, 2, 4, 3, '2');
    g.hline(16, 1, 4, '1');
    g.hline(20, 4, 4, '3');
    g.px(23, 3, '4');
  }

  // Command windows & gate
  g.rect(10, 12, 4, 3, 'C');
  g.px(10, 12, 'W');
  g.rect(17, 12, 4, 3, 'c');
  g.rect(13, 21, 5, 7, 'X');
  g.hline(14, 21, 3, 'D');

  // Crisp silhouette border
  g.hline(7, 5, 18, 'K');
  g.vline(3, 15, 12, 'K');
  g.vline(28, 16, 11, 'K');
  g.hline(3, 27, 26, 'K');
  return g.toRows();
}

export function buildTerrainFrame(id: TerrainId, frame: number): string[] {
  switch (id) {
    case 'plains':
      return makePlains();
    case 'forest':
      return makeForest();
    case 'mountain':
      return makeMountain();
    case 'road_h':
      return makeRoadH();
    case 'road_v':
      return makeRoadV();
    case 'bridge_h':
      return makeBridgeH(frame);
    case 'sea':
      return makeSea(frame);
    case 'shoal':
      return makeShoal(frame);
    case 'city':
      return makeCity(frame);
    case 'hq':
      return makeHq(frame);
  }
}
