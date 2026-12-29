import { drawBuildingRoof } from './parts.ts';
import { PixelGrid } from './pixel-grid.ts';

export type TerrainId =
  | 'plains'
  | 'forest'
  | 'mountain'
  | 'road_h'
  | 'road_v'
  | 'river'
  | 'bridge_h'
  | 'sea'
  | 'shoal'
  | 'reef'
  | 'city'
  | 'factory'
  | 'airport'
  | 'port'
  | 'hq'
  | 'silo'
  | 'silo_spent';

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
  for (const [x, y] of highlights) g.px(x, y, 'G');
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
  for (const [x, y] of blades) g.px(x, y, 'f');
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
  g.poly(
    [
      [4, 28],
      [11, 9],
      [15, 5],
      [15, 28],
    ],
    'r'
  );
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
  for (let x = 2; x < 30; x += 8) g.rect(x, 15, 4, 2, 'W');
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
  for (let y = 2; y < 30; y += 8) g.rect(15, y, 2, 4, 'W');
  return g.toRows();
}

function makeRiver(frame: number): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  // River banks & animated turquoise freshwater channel
  g.rect(0, 7, 32, 18, 'c');
  g.hline(0, 6, 32, 'R');
  g.hline(0, 7, 32, 'T');
  g.hline(0, 8, 32, 'C');
  g.hline(0, 23, 32, 'b');
  g.hline(0, 24, 32, 'T');
  g.hline(0, 25, 32, 'r');
  for (let x = 0; x < 32; x += 7) {
    const rx = (x + frame * 3) % 28;
    g.hline(rx, 12, 4, 'Q');
    g.hline((rx + 4) % 28, 17, 5, 'q');
    g.hline((rx + 2) % 28, 20, 3, 'C');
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

function makeReef(frame: number): string[] {
  const g = new PixelGrid('b');
  fillSeaWater(g, frame);
  const rocks: readonly (readonly [number, number, number])[] = [
    [9, 10, 4],
    [21, 13, 5],
    [13, 22, 5],
    [24, 24, 3],
  ];
  for (const [cx, cy, r] of rocks) {
    g.ellipse(cx, cy, r, r - 1, 'B');
    g.ellipse(cx, cy, r - 1, r - 2, 't');
    g.ellipse(cx - 1, cy - 1, Math.max(1, r - 2), Math.max(1, r - 3), 'R');
    g.px(cx - 1, cy - 1, 'r');
    const foamX = cx + ((frame % 3) - 1);
    g.hline(foamX - 1, cy + r - 1, 3, 'Q');
  }
  return g.toRows();
}

function makeBridgeH(frame: number): string[] {
  const g = new PixelGrid('b');
  fillSeaWater(g, frame);
  g.rect(0, 24, 32, 3, 'B');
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
  g.rect(3, 18, 26, 12, 'A');
  g.hline(3, 18, 26, 'L');
  g.hline(3, 29, 26, 'D');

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

  g.rect(17, 11, 10, 15, 'M');
  g.vline(26, 11, 15, 'D');
  drawBuildingRoof(g, 16, 8, 12, 7);
  g.rect(16, 14, 12, 2, '4');
  g.hline(17, 20, 10, '3');
  g.hline(16, 7, 12, 'K');
  g.vline(27, 8, 18, 'K');
  g.hline(16, 26, 12, 'K');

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

function makeFactory(frame: number): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  g.rect(2, 20, 28, 10, 'A');
  g.hline(2, 20, 28, 'L');
  g.hline(2, 29, 28, 'D');

  // Smokestacks on left-rear with animated puffs
  g.rect(5, 3, 4, 10, 'M');
  g.vline(5, 3, 10, 'L');
  g.vline(8, 3, 10, 'D');
  g.hline(5, 2, 4, 'K');
  g.rect(11, 5, 4, 8, 'M');
  g.vline(11, 5, 8, 'L');
  g.vline(14, 5, 8, 'D');
  g.hline(11, 4, 4, 'K');
  g.px(7 + frame, 1, 'W');
  g.px(13 + frame, 3, 'L');

  // Main industrial plant with sawtooth faction roof
  g.rect(4, 12, 24, 15, 'L');
  g.vline(4, 12, 15, 'W');
  g.rect(21, 12, 7, 15, 'M');
  drawBuildingRoof(g, 3, 9, 14, 8);
  drawBuildingRoof(g, 16, 11, 13, 7);
  g.rect(18, 16, 10, 3, '4');

  // Armored vehicle bay door
  g.rect(8, 19, 10, 8, 'X');
  g.hline(9, 19, 8, 'D');
  g.hline(9, 21, 8, 'M');
  g.hline(9, 23, 8, 'D');
  g.rect(21, 20, 4, 3, frame === 0 ? 'Y' : 'O');
  g.hline(3, 8, 14, 'K');
  g.hline(3, 27, 26, 'K');
  g.vline(3, 9, 18, 'K');
  g.vline(28, 11, 16, 'K');
  return g.toRows();
}

function makeAirport(frame: number): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  // Tarmac runway along lower half (lit asphalt left, shaded right)
  g.rect(1, 19, 30, 11, 'A');
  g.rect(13, 19, 18, 11, 'D');
  g.hline(1, 19, 16, 'L');
  g.rect(3, 24, 3, 2, 'W');
  g.rect(9, 24, 3, 2, 'W');
  g.rect(15, 24, 3, 2, 'L');
  g.rect(21, 24, 3, 2, 'L');
  g.rect(27, 24, 3, 2, 'M');

  // Arched faction hangar on left with bright top-left roof sheen
  g.rect(3, 10, 16, 10, 'L');
  g.vline(3, 10, 10, 'W');
  drawBuildingRoof(g, 2, 6, 18, 8);
  g.rect(4, 7, 6, 2, 'W');
  g.rect(6, 14, 10, 6, 'M');
  g.hline(7, 14, 8, 'D');

  // Control tower on right with deep right-side shading & spinning radar beacon
  g.rect(21, 6, 8, 14, 'M');
  g.vline(21, 6, 14, 'L');
  drawBuildingRoof(g, 20, 4, 10, 6);
  g.rect(22, 9, 6, 3, 'c');
  g.rect(21, 14, 8, 5, '3');
  g.rect(24, 14, 5, 6, '4');
  g.rect(26, 10, 3, 10, 'X');
  g.px(24 + frame, 2, frame === 0 ? 'Y' : 'L');
  g.vline(24, 3, 2, 'K');

  g.hline(2, 5, 18, 'K');
  g.vline(2, 6, 14, 'K');
  g.vline(29, 4, 16, 'K');
  return g.toRows();
}

function makePort(frame: number): string[] {
  const g = new PixelGrid('b');
  fillSeaWater(g, frame);
  // Concrete pier & warehouse
  g.rect(2, 16, 28, 10, 'A');
  g.hline(2, 16, 28, 'L');
  g.hline(2, 25, 28, 'D');
  g.hline(2, 26, 28, 'K');

  // Faction dockside warehouse (left)
  g.rect(4, 9, 13, 11, 'L');
  g.vline(4, 9, 11, 'W');
  drawBuildingRoof(g, 3, 5, 15, 8);
  g.rect(6, 14, 6, 6, 'X');
  g.rect(13, 13, 4, 7, '3');

  // Faction gantry crane (right)
  g.rect(20, 6, 8, 14, '2');
  g.vline(20, 6, 12, '1');
  g.rect(24, 12, 4, 8, '4');
  g.hline(17, 5, 12, '1');
  g.hline(17, 6, 12, '2');
  g.vline(26, 7, 5, 'D');
  g.px(18, 8 + frame, 'Y');

  g.hline(3, 4, 15, 'K');
  g.vline(3, 5, 15, 'K');
  g.vline(28, 6, 14, 'K');
  return g.toRows();
}

function makeHq(frame: number): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  g.rect(3, 20, 26, 10, 'A');
  g.hline(3, 20, 26, 'L');
  g.hline(3, 29, 26, 'D');

  g.rect(8, 8, 16, 20, 'L');
  g.vline(8, 8, 20, 'W');
  g.rect(20, 8, 4, 20, 'M');
  g.vline(23, 8, 20, 'D');

  drawBuildingRoof(g, 7, 6, 18, 5);
  drawBuildingRoof(g, 4, 15, 6, 11);
  drawBuildingRoof(g, 22, 16, 6, 10);
  g.rect(22, 22, 6, 5, '4');
  g.rect(16, 22, 6, 6, '3');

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

  g.rect(10, 12, 4, 3, 'C');
  g.px(10, 12, 'W');
  g.rect(17, 12, 4, 3, 'c');
  g.rect(13, 21, 5, 7, 'X');
  g.hline(14, 21, 3, 'D');

  g.hline(7, 5, 18, 'K');
  g.vline(3, 15, 12, 'K');
  g.vline(28, 16, 11, 'K');
  g.hline(3, 27, 26, 'K');
  return g.toRows();
}

function makeSilo(spent: boolean): string[] {
  const g = new PixelGrid('g');
  fillGrassBase(g);
  // Concrete octagonal bunker pad
  g.rect(4, 10, 24, 18, 'A');
  g.hline(5, 9, 22, 'L');
  g.hline(4, 10, 24, 'W');
  g.hline(4, 27, 24, 'D');
  g.hline(5, 28, 22, 'K');
  g.vline(3, 11, 16, 'K');
  g.vline(28, 11, 16, 'K');

  // Hazard yellow/black blast perimeter stripes
  for (let x = 6; x < 26; x += 4) {
    g.rect(x, 24, 2, 2, 'Y');
    g.rect(x + 2, 24, 2, 2, 'K');
  }

  // Launch shaft interior
  g.ellipse(16, 16, 7, 6, 'X');
  g.ellipse(16, 16, 6, 5, 'K');

  if (!spent) {
    // Ready ballistic missile warhead peeking out of silo hatch
    g.poly(
      [
        [13, 17],
        [14, 6],
        [16, 2],
        [18, 6],
        [19, 17],
      ],
      'L'
    );
    g.vline(14, 6, 11, 'W');
    g.vline(18, 6, 11, 'M');
    g.rect(14, 5, 4, 3, 'E');
    g.px(15, 5, 'O');
    g.hline(13, 12, 6, 'D');
  } else {
    // Charred spent shaft with scorch marks & open doors
    g.ellipse(16, 16, 5, 4, 'D');
    g.ellipse(16, 16, 3, 2, 'K');
    g.px(11, 12, 't');
    g.px(21, 13, 't');
    g.px(13, 20, 'D');
    g.px(19, 19, 'D');
  }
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
    case 'river':
      return makeRiver(frame);
    case 'bridge_h':
      return makeBridgeH(frame);
    case 'sea':
      return makeSea(frame);
    case 'shoal':
      return makeShoal(frame);
    case 'reef':
      return makeReef(frame);
    case 'city':
      return makeCity(frame);
    case 'factory':
      return makeFactory(frame);
    case 'airport':
      return makeAirport(frame);
    case 'port':
      return makePort(frame);
    case 'hq':
      return makeHq(frame);
    case 'silo':
      return makeSilo(false);
    case 'silo_spent':
      return makeSilo(true);
  }
}
