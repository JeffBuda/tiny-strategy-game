import { drawBuildingRoof } from './parts.ts';
import { createTileGrid } from './pixel-grid.ts';
import {
  BIT_E,
  BIT_N,
  BIT_S,
  BIT_W,
  fillGrassBase,
  fillSeaWater,
  makeBridgeVariant,
  makeForestMask,
  makeMountainMask,
  makeRiverMask,
  makeRoadMask,
  makeShoalMask,
} from './terrainBase.ts';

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

export function makePlains(variant = 0): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g, variant);
  return g.toRows();
}

function makeSea(frame: number): string[] {
  const g = createTileGrid('b');
  fillSeaWater(g, frame);
  return g.toRows();
}

function makeReef(frame: number): string[] {
  const g = createTileGrid('b');
  fillSeaWater(g, frame);
  const rocks: readonly (readonly [number, number, number])[] = [
    [17, 19, 9],
    [43, 25, 11],
    [25, 44, 10],
    [48, 48, 7],
    [32, 32, 6],
  ];
  for (const [cx, cy, r] of rocks) {
    // Underwater turquoise coral halo
    g.ellipse(cx, cy + 1, r + 3, r + 1, 'c');
    g.ellipse(cx, cy + 1, r + 1, r, 'B');
    // Dark jagged reef rock base
    g.ellipse(cx, cy, r, r - 2, 't');
    g.ellipse(cx - 1, cy - 1, Math.max(2, r - 2), Math.max(2, r - 3), 'R');
    g.ellipse(cx - 2, cy - 2, Math.max(1, r - 4), Math.max(1, r - 5), 'r');
    g.px(cx - 2, cy - 2, 'W');
    // Animated breaking foam lapping at rock base
    const foamX = cx + ((frame % 3) - 1) * 2;
    g.hline(foamX - Math.round(r * 0.5), cy + r - 2, Math.max(4, r), 'Q');
    g.hline(foamX - Math.round(r * 0.3), cy + r - 1, Math.max(3, r - 2), 'C');
  }
  return g.toRows();
}

function makeCity(frame: number): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g);

  // Paved urban courtyard & sidewalks
  g.rect(5, 36, 54, 24, 'A');
  g.hline(5, 36, 54, 'L');
  g.vline(5, 36, 24, 'L');
  g.hline(5, 59, 54, 'D');
  g.vline(58, 36, 24, 'D');
  g.rect(8, 39, 48, 18, 'a');

  // Left tall urban tower
  g.rect(9, 10, 23, 43, 'L');
  g.vline(9, 10, 43, 'W');
  g.vline(10, 10, 43, 'W');
  g.rect(28, 12, 4, 41, 'M');
  g.vline(31, 12, 41, 'D');
  // Sloped faction roof (generous faction area with top-left highlight)
  drawBuildingRoof(g, 7, 5, 27, 16);
  g.rect(9, 6, 12, 4, '1');
  g.hline(9, 6, 8, 'W');
  g.rect(7, 19, 27, 3, '3');
  g.rect(26, 14, 8, 8, '4');
  // Faction awning trim
  g.rect(9, 39, 23, 3, '2');
  g.hline(9, 39, 16, '1');
  g.rect(26, 39, 6, 3, '4');

  // Outline left tower
  g.hline(7, 4, 27, 'K');
  g.vline(7, 5, 48, 'K');
  g.vline(33, 5, 48, 'K');
  g.hline(7, 53, 27, 'K');

  // Right medium urban block
  g.rect(34, 22, 21, 31, 'M');
  g.vline(34, 22, 31, 'L');
  g.rect(50, 22, 5, 31, 'D');
  drawBuildingRoof(g, 32, 16, 25, 14);
  g.rect(34, 17, 9, 3, '1');
  g.rect(32, 27, 25, 4, '4');
  g.rect(34, 39, 21, 3, '3');
  g.rect(47, 39, 8, 3, '4');

  // Outline right tower
  g.hline(32, 15, 25, 'K');
  g.vline(56, 16, 37, 'K');
  g.hline(32, 53, 25, 'K');

  // Animated windows & grand entrances
  const winA = frame === 0 ? 'Y' : 'C';
  const winB = frame === 0 ? 'C' : 'Y';
  g.rect(13, 24, 6, 6, winA);
  g.px(13, 24, 'W');
  g.rect(22, 24, 6, 6, 'D');
  g.rect(13, 32, 6, 5, 'D');
  g.rect(22, 32, 6, 5, winB);
  g.rect(17, 44, 7, 9, 'X');
  g.hline(18, 44, 5, 'D');

  g.rect(38, 32, 6, 5, winB);
  g.rect(46, 32, 5, 5, 'D');
  g.rect(38, 44, 7, 9, 'X');
  g.rect(47, 45, 5, 5, 'X');

  return g.toRows();
}

function makeFactory(frame: number): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g);

  // Concrete industrial yard
  g.rect(4, 39, 56, 21, 'A');
  g.hline(4, 39, 56, 'L');
  g.hline(4, 59, 56, 'D');
  g.rect(7, 42, 50, 15, 'a');

  // Twin rear smokestacks with animated rising smoke puffs
  g.rect(9, 6, 8, 22, 'M');
  g.rect(9, 6, 3, 22, 'L');
  g.rect(15, 6, 2, 22, 'D');
  g.hline(9, 5, 8, 'K');
  g.vline(8, 6, 22, 'K');
  g.vline(17, 6, 22, 'K');

  g.rect(21, 10, 8, 18, 'M');
  g.rect(21, 10, 3, 18, 'L');
  g.rect(27, 10, 2, 18, 'D');
  g.hline(21, 9, 8, 'K');
  g.vline(20, 10, 18, 'K');
  g.vline(29, 10, 18, 'K');

  // Smoke puffs (frame animated)
  const drift = frame * 3;
  g.ellipse(13 + drift, 3, 3, 2, 'W');
  g.ellipse(18 + drift, 2, 2, 1.5, 'L');
  g.ellipse(25 + drift, 6, 3, 2, 'L');

  // Main industrial plant walls
  g.rect(7, 25, 49, 29, 'L');
  g.rect(7, 25, 4, 29, 'W');
  g.rect(42, 25, 14, 29, 'M');
  g.rect(52, 25, 4, 29, 'D');

  // Sawtooth faction roofs
  drawBuildingRoof(g, 6, 18, 28, 16);
  g.rect(8, 19, 12, 4, '1');
  g.hline(8, 19, 8, 'W');
  drawBuildingRoof(g, 33, 22, 25, 14);
  g.rect(36, 32, 21, 6, '4');

  // Heavy corrugated armored vehicle bay door
  g.rect(15, 37, 21, 17, 'X');
  for (let y = 39; y <= 51; y += 4) {
    g.hline(17, y, 17, 'D');
    g.hline(17, y + 1, 17, 'M');
  }
  // Warning hazard stripe above bay
  for (let x = 15; x < 35; x += 4) {
    g.rect(x, 35, 2, 2, 'Y');
    g.rect(x + 2, 35, 2, 2, 'K');
  }
  // Industrial status beacon window
  g.rect(41, 39, 9, 6, frame === 0 ? 'Y' : 'O');
  g.rect(41, 47, 9, 6, 'X');

  // Crisp ink perimeter
  g.hline(6, 17, 28, 'K');
  g.hline(33, 21, 25, 'K');
  g.vline(6, 18, 36, 'K');
  g.vline(57, 22, 32, 'K');
  g.hline(6, 54, 52, 'K');
  return g.toRows();
}

function makeAirport(frame: number): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g);

  // Detailed tarmac runway along lower half
  g.rect(2, 38, 60, 22, 'A');
  g.rect(26, 38, 36, 22, 'D');
  g.hline(2, 38, 32, 'L');
  g.hline(2, 59, 60, 'X');
  // Threshold piano keys
  for (let y = 41; y <= 55; y += 4) {
    g.rect(4, y, 4, 2, 'W');
    g.rect(56, y, 4, 2, 'L');
  }
  // Runway center dashes
  for (let x = 11; x < 53; x += 10) {
    g.rect(x, 48, 5, 3, x < 28 ? 'W' : 'L');
  }

  // Arched faction aircraft hangar (left)
  g.rect(6, 20, 32, 20, 'L');
  g.rect(6, 20, 3, 20, 'W');
  drawBuildingRoof(g, 4, 11, 36, 16);
  g.rect(7, 13, 14, 4, '1');
  g.rect(8, 13, 10, 3, 'W');
  g.rect(12, 28, 20, 12, 'M');
  g.hline(13, 28, 18, 'D');
  g.rect(15, 32, 14, 8, 'X');

  // Control tower (right) with panoramic glass & rotating radar beacon
  g.rect(42, 12, 16, 28, 'M');
  g.rect(42, 12, 3, 28, 'L');
  drawBuildingRoof(g, 40, 8, 20, 12);
  g.rect(43, 18, 13, 6, 'c');
  g.hline(43, 18, 8, 'C');
  g.rect(42, 27, 16, 10, '3');
  g.rect(48, 27, 10, 12, '4');
  g.rect(52, 20, 6, 19, 'X');

  // Animated radar mast
  g.vline(49, 4, 5, 'K');
  g.rect(47 + frame * 2, 3, 4, 2, frame === 0 ? 'Y' : 'L');

  // Crisp ink outlines
  g.hline(4, 10, 36, 'K');
  g.vline(4, 11, 29, 'K');
  g.hline(40, 7, 20, 'K');
  g.vline(59, 8, 32, 'K');
  return g.toRows();
}

function makePort(frame: number): string[] {
  const g = createTileGrid('b');
  fillSeaWater(g, frame);

  // Heavy concrete pier & quay wall
  g.rect(4, 32, 56, 20, 'A');
  g.hline(4, 32, 56, 'L');
  g.hline(4, 33, 56, 'W');
  g.hline(4, 50, 56, 'D');
  g.hline(4, 51, 56, 'X');
  g.hline(4, 52, 56, 'K');
  // Mooring bollards along pier edge
  for (let x = 8; x <= 54; x += 14) {
    g.rect(x, 47, 3, 3, 'X');
    g.px(x, 47, 'L');
  }

  // Faction dockside warehouse (left)
  g.rect(8, 18, 26, 22, 'L');
  g.rect(8, 18, 3, 22, 'W');
  drawBuildingRoof(g, 6, 9, 30, 16);
  g.rect(9, 10, 12, 4, '1');
  g.hline(9, 10, 8, 'W');
  g.rect(12, 28, 12, 12, 'X');
  g.rect(26, 26, 8, 14, '3');
  g.rect(30, 28, 4, 12, '4');

  // Tall steel faction gantry crane (right)
  g.rect(40, 12, 16, 28, '2');
  g.rect(40, 12, 4, 24, '1');
  g.rect(48, 24, 8, 16, '4');
  g.rect(34, 9, 24, 5, '2');
  g.hline(34, 9, 18, '1');
  g.hline(34, 13, 24, '3');
  // Hanging crane cable & animated cargo hook
  g.vline(37, 14, 7 + frame * 2, 'D');
  g.rect(36, 21 + frame * 2, 3, 3, 'Y');
  g.rect(52, 14, 3, 12, 'D');

  // Crisp ink outlines
  g.hline(6, 8, 30, 'K');
  g.vline(6, 9, 31, 'K');
  g.vline(56, 12, 28, 'K');
  return g.toRows();
}

function makeHq(frame: number): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g);

  // Fortified concrete command plaza
  g.rect(5, 40, 54, 20, 'A');
  g.hline(5, 40, 54, 'L');
  g.hline(5, 59, 54, 'D');
  g.rect(9, 43, 46, 14, 'a');

  // Central fortified citadel tower
  g.rect(16, 16, 32, 40, 'L');
  g.rect(16, 16, 4, 40, 'W');
  g.rect(40, 16, 8, 40, 'M');
  g.rect(45, 16, 3, 40, 'D');

  // Multi-tiered faction command roofs & flanking bunkers
  drawBuildingRoof(g, 14, 11, 36, 11);
  g.rect(16, 12, 14, 3, '1');
  g.hline(16, 12, 10, 'W');

  drawBuildingRoof(g, 7, 30, 13, 22);
  g.rect(8, 31, 5, 4, '1');
  drawBuildingRoof(g, 44, 32, 13, 20);
  g.rect(44, 43, 13, 11, '4');
  g.rect(33, 44, 12, 11, '3');

  // Tall flagpole & animated rippling faction banner
  g.vline(30, 2, 11, 'K');
  g.vline(29, 2, 10, 'L');
  if (frame === 0) {
    g.rect(31, 2, 14, 6, '2');
    g.hline(31, 2, 10, '1');
    g.hline(32, 7, 13, '3');
    g.rect(43, 3, 2, 4, '4');
  } else {
    g.rect(31, 2, 8, 6, '2');
    g.rect(39, 4, 8, 6, '2');
    g.hline(31, 2, 8, '1');
    g.hline(39, 9, 8, '3');
    g.rect(45, 5, 2, 4, '4');
  }

  // Command deck panoramic windows & armored doors
  g.rect(20, 24, 9, 6, 'C');
  g.rect(20, 24, 3, 2, 'W');
  g.rect(34, 24, 9, 6, 'c');
  g.rect(26, 42, 11, 14, 'X');
  g.hline(28, 42, 7, 'D');
  g.rect(28, 45, 7, 10, 'D');
  g.rect(30, 47, 3, 8, 'X');

  // Crisp ink outlines
  g.hline(14, 10, 36, 'K');
  g.vline(6, 30, 25, 'K');
  g.vline(57, 32, 23, 'K');
  g.hline(6, 55, 52, 'K');
  return g.toRows();
}

function makeSilo(spent: boolean): string[] {
  const g = createTileGrid('g');
  fillGrassBase(g);

  // Heavy octagonal reinforced concrete blast pad
  g.poly(
    [
      [11, 18],
      [52, 18],
      [58, 24],
      [58, 51],
      [52, 57],
      [11, 57],
      [5, 51],
      [5, 24],
    ],
    'K'
  );
  g.poly(
    [
      [12, 19],
      [51, 19],
      [56, 25],
      [56, 50],
      [51, 55],
      [12, 55],
      [7, 50],
      [7, 25],
    ],
    'A'
  );
  g.hline(12, 20, 39, 'W');
  g.hline(12, 21, 39, 'L');
  g.hline(12, 54, 39, 'D');

  // Hazard yellow/black blast perimeter stripes
  for (let x = 12; x < 51; x += 8) {
    g.rect(x, 48, 4, 4, 'Y');
    g.rect(x + 4, 48, 4, 4, 'K');
  }

  // Deep armored launch shaft
  g.ellipse(32, 33, 15, 12, 'D');
  g.ellipse(32, 33, 13, 10, 'X');
  g.ellipse(32, 33, 11, 8, 'K');

  if (!spent) {
    // Ballistic missile nosecone poised in launch tube
    g.poly(
      [
        [25, 35],
        [27, 13],
        [32, 4],
        [37, 13],
        [39, 35],
      ],
      'L'
    );
    g.rect(27, 14, 3, 21, 'W');
    g.rect(35, 14, 3, 21, 'M');
    g.poly(
      [
        [28, 12],
        [32, 4],
        [36, 12],
        [36, 17],
        [28, 17],
      ],
      'E'
    );
    g.rect(30, 8, 2, 5, 'O');
    g.hline(26, 25, 12, 'D');
    g.hline(25, 33, 14, 'X');
  } else {
    // Charred open spent launch shaft with scorch marks
    g.ellipse(32, 33, 9, 7, 'D');
    g.ellipse(32, 33, 6, 4, 'K');
    g.ellipse(21, 25, 3, 2, 't');
    g.ellipse(43, 27, 3, 2, 't');
    g.rect(25, 41, 4, 2, 'D');
    g.rect(37, 39, 4, 2, 'D');
  }
  return g.toRows();
}

export function buildTerrainFrame(id: TerrainId, frame: number): string[] {
  switch (id) {
    case 'plains':
      return makePlains(0);
    case 'forest':
      return makeForestMask(0);
    case 'mountain':
      return makeMountainMask(0);
    case 'road_h':
      return makeRoadMask(BIT_E | BIT_W);
    case 'road_v':
      return makeRoadMask(BIT_N | BIT_S);
    case 'river':
      return makeRiverMask(BIT_E | BIT_W, frame);
    case 'bridge_h':
      return makeBridgeVariant('h', 'sea', frame);
    case 'sea':
      return makeSea(frame);
    case 'shoal':
      return makeShoalMask(BIT_W, frame);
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
