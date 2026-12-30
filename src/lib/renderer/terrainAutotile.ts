import { BIT_E, BIT_N, BIT_S, BIT_W } from '@/art/terrainBase';
import type { CardinalDir, CornerDir } from '@/art/terrainTransitions';

export interface TerrainRenderLayers {
  readonly baseKey: string;
  readonly fallbackKey: string;
  readonly overlays: readonly string[];
}

const LAND_TERRAINS = new Set<string>([
  'plain',
  'forest',
  'mountain',
  'road',
  'river',
  'city',
  'factory',
  'airport',
  'hq',
  'silo',
]);

const WATER_TERRAINS = new Set<string>(['sea', 'reef', 'shoal', 'port']);
const MARINE_WATER = new Set<string>(['sea', 'reef', 'shoal']);

const ROAD_CONNECTORS = new Set<string>([
  'road',
  'bridge',
  'city',
  'factory',
  'airport',
  'port',
  'hq',
  'silo',
]);

const RIVER_CONNECTORS = new Set<string>(['river', 'bridge', 'sea', 'shoal', 'reef', 'port']);
const PROPERTY_APRON_TERRAINS = new Set<string>(['city', 'factory', 'airport', 'hq', 'silo']);
const ANIMATED_PROPERTIES = new Set<string>(['city', 'factory', 'airport', 'port', 'hq']);

const CARDINAL_OFFSETS: readonly {
  readonly dir: CardinalDir;
  readonly bit: number;
  readonly dx: number;
  readonly dy: number;
}[] = [
  { dir: 'n', bit: BIT_N, dx: 0, dy: -1 },
  { dir: 'e', bit: BIT_E, dx: 1, dy: 0 },
  { dir: 's', bit: BIT_S, dx: 0, dy: 1 },
  { dir: 'w', bit: BIT_W, dx: -1, dy: 0 },
];

const CORNER_CHECKS: readonly {
  readonly corner: CornerDir;
  readonly dx: number;
  readonly dy: number;
  readonly sideA: CardinalDir;
  readonly sideB: CardinalDir;
}[] = [
  { corner: 'nw', dx: -1, dy: -1, sideA: 'n', sideB: 'w' },
  { corner: 'ne', dx: 1, dy: -1, sideA: 'n', sideB: 'e' },
  { corner: 'se', dx: 1, dy: 1, sideA: 's', sideB: 'e' },
  { corner: 'sw', dx: -1, dy: 1, sideA: 's', sideB: 'w' },
];

const DIR_BIT: Readonly<Record<CardinalDir, number>> = {
  n: BIT_N,
  e: BIT_E,
  s: BIT_S,
  w: BIT_W,
};

const OPPOSITE_DELTA: Readonly<Record<CardinalDir, readonly [number, number]>> = {
  n: [0, 1],
  s: [0, -1],
  e: [-1, 0],
  w: [1, 0],
};

function tileAt(tiles: readonly (readonly string[])[], x: number, y: number): string | null {
  if (y < 0 || y >= tiles.length) return null;
  const row = tiles.at(y);
  if (!row || x < 0 || x >= row.length) return null;
  return row.at(x) ?? null;
}

function cardinalMask(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  predicate: (neighbor: string | null, dir: CardinalDir) => boolean
): number {
  let mask = 0;
  for (const { dir, bit, dx, dy } of CARDINAL_OFFSETS) {
    if (predicate(tileAt(tiles, x + dx, y + dy), dir)) {
      mask |= bit;
    }
  }
  return mask;
}

function addEdgeAndCornerOverlays(
  overlays: string[],
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  prefix: string,
  frameSuffix: string,
  matches: (neighbor: string | null) => boolean,
  skipCardinal?: (dir: CardinalDir) => boolean
): void {
  const matchedSide: Record<CardinalDir, boolean> = { n: false, e: false, s: false, w: false };
  for (const { dir, dx, dy } of CARDINAL_OFFSETS) {
    if (skipCardinal?.(dir)) continue;
    if (matches(tileAt(tiles, x + dx, y + dy))) {
      matchedSide[dir] = true;
      overlays.push(`trans:${prefix}_${dir}:${frameSuffix}`);
    }
  }
  for (const { corner, dx, dy, sideA, sideB } of CORNER_CHECKS) {
    if (skipCardinal?.(sideA) || skipCardinal?.(sideB)) continue;
    if (!matchedSide[sideA] && !matchedSide[sideB] && matches(tileAt(tiles, x + dx, y + dy))) {
      overlays.push(`trans:${prefix}_${corner}:${frameSuffix}`);
    }
  }
}

function scoreBridgeRoadSide(t: string | null): number {
  if (t === null) return 0;
  if (t === 'road' || t === 'bridge') return 3;
  if (ROAD_CONNECTORS.has(t)) return 2;
  return LAND_TERRAINS.has(t) ? 1 : 0;
}

function scoreBridgeWaterSide(t: string | null): number {
  if (t === null) return 0;
  return t === 'river' || WATER_TERRAINS.has(t) ? 2 : 0;
}

function isBridgeLandCap(t: string | null): boolean {
  return t !== null && t !== 'bridge' && !WATER_TERRAINS.has(t);
}

function resolveBridge(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  waterFrame: number
): TerrainRenderLayers {
  const n = tileAt(tiles, x, y - 1);
  const s = tileAt(tiles, x, y + 1);
  const e = tileAt(tiles, x + 1, y);
  const w = tileAt(tiles, x - 1, y);

  const horizScore =
    scoreBridgeRoadSide(w) +
    scoreBridgeRoadSide(e) +
    scoreBridgeWaterSide(n) +
    scoreBridgeWaterSide(s);
  const vertScore =
    scoreBridgeRoadSide(n) +
    scoreBridgeRoadSide(s) +
    scoreBridgeWaterSide(w) +
    scoreBridgeWaterSide(e);
  const orientation: 'h' | 'v' = vertScore > horizScore ? 'v' : 'h';

  const perp = orientation === 'h' ? [n, s] : [w, e];
  const touchesMarine = perp.some((t) => t !== null && MARINE_WATER.has(t));
  const touchesRiver = [n, s, e, w].includes('river');
  const waterKind: 'river' | 'sea' = touchesRiver && !touchesMarine ? 'river' : 'sea';

  const overlays: string[] = [];
  if (orientation === 'h') {
    if (n === 'shoal') overlays.push('trans:shallow_n:0');
    if (s === 'shoal') overlays.push('trans:shallow_s:0');
    if (isBridgeLandCap(w)) overlays.push('trans:bridge_cap_w:0');
    if (isBridgeLandCap(e)) overlays.push('trans:bridge_cap_e:0');
  } else {
    if (w === 'shoal') overlays.push('trans:shallow_w:0');
    if (e === 'shoal') overlays.push('trans:shallow_e:0');
    if (isBridgeLandCap(n)) overlays.push('trans:bridge_cap_n:0');
    if (isBridgeLandCap(s)) overlays.push('trans:bridge_cap_s:0');
  }

  return {
    baseKey: `terrain:bridge_${orientation}_${waterKind}:${waterFrame}`,
    fallbackKey: `terrain:bridge_h:${waterFrame}`,
    overlays,
  };
}

function resolveSeaOrReef(
  terrain: 'sea' | 'reef',
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  waterFrame: number
): TerrainRenderLayers {
  const overlays: string[] = [];
  const f = String(waterFrame);

  const landSide: Record<CardinalDir, boolean> = { n: false, e: false, s: false, w: false };
  for (const { dir, dx, dy } of CARDINAL_OFFSETS) {
    const nb = tileAt(tiles, x + dx, y + dy);
    if (nb !== null && LAND_TERRAINS.has(nb)) {
      landSide[dir] = true;
      overlays.push(`trans:coast_${dir}:${f}`);
    }
  }
  for (const { corner, dx, dy, sideA, sideB } of CORNER_CHECKS) {
    if (landSide[sideA] && landSide[sideB]) {
      overlays.push(`trans:coast_in_${corner}:${f}`);
    } else if (!landSide[sideA] && !landSide[sideB]) {
      const diag = tileAt(tiles, x + dx, y + dy);
      if (diag !== null && LAND_TERRAINS.has(diag)) {
        overlays.push(`trans:coast_${corner}:${f}`);
      }
    }
  }

  addEdgeAndCornerOverlays(
    overlays,
    tiles,
    x,
    y,
    'shallow',
    '0',
    (nb) => nb === 'shoal',
    (dir) => landSide[dir]
  );

  for (const { dir, dx, dy } of CARDINAL_OFFSETS) {
    if (tileAt(tiles, x + dx, y + dy) === 'river') {
      overlays.push(`trans:estuary_${dir}:${f}`);
    }
  }

  return {
    baseKey: `terrain:${terrain}:${waterFrame}`,
    fallbackKey: `terrain:${terrain}:${waterFrame}`,
    overlays,
  };
}

function resolvePlain(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number
): TerrainRenderLayers {
  const variant = (x * 7 + y * 13) & 3;
  const overlays: string[] = [];
  addEdgeAndCornerOverlays(overlays, tiles, x, y, 'sand_edge', '0', (nb) => nb === 'shoal');
  addEdgeAndCornerOverlays(overlays, tiles, x, y, 'forest_edge', '0', (nb) => nb === 'forest');
  addEdgeAndCornerOverlays(overlays, tiles, x, y, 'mountain_edge', '0', (nb) => nb === 'mountain');
  return {
    baseKey: variant === 0 ? 'terrain:plains:0' : `terrain:plains_${variant}:0`,
    fallbackKey: 'terrain:plains:0',
    overlays,
  };
}

function resolveRoad(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number
): TerrainRenderLayers {
  const mask = cardinalMask(tiles, x, y, (nb) => nb !== null && ROAD_CONNECTORS.has(nb));
  const overlays: string[] = [];
  const isRoadSide = (dir: CardinalDir): boolean => (mask & DIR_BIT[dir]) !== 0;
  addEdgeAndCornerOverlays(
    overlays,
    tiles,
    x,
    y,
    'sand_edge',
    '0',
    (nb) => nb === 'shoal',
    isRoadSide
  );
  addEdgeAndCornerOverlays(
    overlays,
    tiles,
    x,
    y,
    'forest_edge',
    '0',
    (nb) => nb === 'forest',
    isRoadSide
  );
  addEdgeAndCornerOverlays(
    overlays,
    tiles,
    x,
    y,
    'mountain_edge',
    '0',
    (nb) => nb === 'mountain',
    isRoadSide
  );
  const vertCount = (mask & BIT_N ? 1 : 0) + (mask & BIT_S ? 1 : 0);
  const horizCount = (mask & BIT_E ? 1 : 0) + (mask & BIT_W ? 1 : 0);
  return {
    baseKey: `terrain:road_${mask}:0`,
    fallbackKey: vertCount > horizCount ? 'terrain:road_v:0' : 'terrain:road_h:0',
    overlays,
  };
}

function resolveRiver(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  waterFrame: number
): TerrainRenderLayers {
  const mask = cardinalMask(tiles, x, y, (nb, dir) => {
    if (nb !== null) return RIVER_CONNECTORS.has(nb);
    const [odx, ody] = OPPOSITE_DELTA[dir];
    const opp = tileAt(tiles, x + odx, y + ody);
    return opp !== null && RIVER_CONNECTORS.has(opp);
  });
  const overlays: string[] = [];
  const isRiverSide = (dir: CardinalDir): boolean => (mask & DIR_BIT[dir]) !== 0;
  addEdgeAndCornerOverlays(
    overlays,
    tiles,
    x,
    y,
    'mountain_edge',
    '0',
    (nb) => nb === 'mountain',
    isRiverSide
  );
  return {
    baseKey: `terrain:river_${mask}:${waterFrame}`,
    fallbackKey: `terrain:river:${waterFrame}`,
    overlays,
  };
}

function resolveForest(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number
): TerrainRenderLayers {
  const mask = cardinalMask(tiles, x, y, (nb) => nb === 'forest');
  const overlays: string[] = [];
  addEdgeAndCornerOverlays(overlays, tiles, x, y, 'sand_edge', '0', (nb) => nb === 'shoal');
  addEdgeAndCornerOverlays(overlays, tiles, x, y, 'mountain_edge', '0', (nb) => nb === 'mountain');
  return { baseKey: `terrain:forest_${mask}:0`, fallbackKey: 'terrain:forest:0', overlays };
}

function resolveShoal(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  waterFrame: number
): TerrainRenderLayers {
  const mask = cardinalMask(tiles, x, y, (nb) => nb !== null && LAND_TERRAINS.has(nb));
  const overlays: string[] = [];
  for (const { dir, dx, dy } of CARDINAL_OFFSETS) {
    if (tileAt(tiles, x + dx, y + dy) === 'river') {
      overlays.push(`trans:estuary_${dir}:${waterFrame}`);
    }
  }
  return {
    baseKey: `terrain:shoal_${mask}:${waterFrame}`,
    fallbackKey: `terrain:shoal:${waterFrame}`,
    overlays,
  };
}

function resolvePort(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  propFrame: number
): TerrainRenderLayers {
  const overlays: string[] = [];
  for (const { dir, dx, dy } of CARDINAL_OFFSETS) {
    const nb = tileAt(tiles, x + dx, y + dy);
    if (nb !== null && LAND_TERRAINS.has(nb)) overlays.push(`trans:port_land_${dir}:0`);
    if (nb === 'road' || nb === 'bridge') overlays.push(`trans:road_apron_${dir}:0`);
  }
  return {
    baseKey: `terrain:port:${propFrame}`,
    fallbackKey: `terrain:port:${propFrame}`,
    overlays,
  };
}

function resolveLandProperty(
  terrain: string,
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  siloSpent: boolean,
  propFrame: number
): TerrainRenderLayers {
  const overlays: string[] = [];
  for (const { dir, dx, dy } of CARDINAL_OFFSETS) {
    const nb = tileAt(tiles, x + dx, y + dy);
    if (nb === 'road' || nb === 'bridge') overlays.push(`trans:road_apron_${dir}:0`);
    else if (nb === 'shoal') overlays.push(`trans:sand_edge_${dir}:0`);
  }
  if (terrain === 'silo') {
    const key = siloSpent ? 'terrain:silo_spent:0' : 'terrain:silo:0';
    return { baseKey: key, fallbackKey: key, overlays };
  }
  const f = ANIMATED_PROPERTIES.has(terrain) ? propFrame : 0;
  return { baseKey: `terrain:${terrain}:${f}`, fallbackKey: `terrain:${terrain}:0`, overlays };
}

/**
 * Resolve the exact 64x64 adjacency-permutation base tile AND ordered list of
 * smooth terrain-to-terrain transition overlays for any tile on any map.
 * Shared by both BattleCanvas and MapEditorCanvas so live maps and editor previews match 1:1.
 */
export function resolveTerrainRenderLayers(
  terrain: string,
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  siloSpent: boolean,
  baseTick: number
): TerrainRenderLayers {
  const waterFrame = ((baseTick % 3) + 3) % 3;
  const propFrame = ((baseTick % 2) + 2) % 2;

  if (terrain === 'plain') return resolvePlain(tiles, x, y);
  if (terrain === 'road') return resolveRoad(tiles, x, y);
  if (terrain === 'river') return resolveRiver(tiles, x, y, waterFrame);
  if (terrain === 'bridge') return resolveBridge(tiles, x, y, waterFrame);
  if (terrain === 'forest') return resolveForest(tiles, x, y);
  if (terrain === 'mountain') {
    const mask = cardinalMask(tiles, x, y, (nb) => nb === 'mountain');
    return {
      baseKey: `terrain:mountain_${mask}:0`,
      fallbackKey: 'terrain:mountain:0',
      overlays: [],
    };
  }
  if (terrain === 'shoal') return resolveShoal(tiles, x, y, waterFrame);
  if (terrain === 'sea' || terrain === 'reef')
    return resolveSeaOrReef(terrain, tiles, x, y, waterFrame);
  if (terrain === 'port') return resolvePort(tiles, x, y, propFrame);
  if (PROPERTY_APRON_TERRAINS.has(terrain)) {
    return resolveLandProperty(terrain, tiles, x, y, siloSpent, propFrame);
  }
  return { baseKey: `terrain:${terrain}:0`, fallbackKey: `terrain:${terrain}:0`, overlays: [] };
}
