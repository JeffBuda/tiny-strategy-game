import type {
  BattleState,
  FactionKind,
  PlayableFactionKind,
  TerrainKind,
  TileState,
  UnitKind,
  UnitState,
} from './battle.types';
import { CAPTURE_POINTS_MAX, UNIT_SPECS } from './battleSpecs';

/**
 * Curated 12x9 Island Strait skirmish map showcasing all 10 terrain types
 * and all 9 unit types (ground, water, air) across Crimson vs Cobalt.
 */
const MAP_WIDTH = 12;
const MAP_HEIGHT = 9;

// Compact map key:
// . plains, F forest, M mountain, - road_h, | road_v, B bridge_h,
// ~ sea, S shoal, c neutral city, O crimson city, U cobalt city,
// H crimson HQ, Q cobalt HQ
const MAP_ROWS: readonly string[] = [
  'H-O.F~~c.U-Q',
  '.|.MF~~FM.|.',
  'c---BBBB---c',
  '.F..S~~S..F.',
  'O.M.~~~~.M.U',
  '.F..S~~S..F.',
  'c---BBBB---c',
  '.|.MF~~FM.|.',
  '..O.F~~F.U..',
];

interface TileDef {
  readonly terrain: TerrainKind;
  readonly owner: FactionKind | null;
}

const CHAR_TO_TILE: Readonly<Record<string, TileDef>> = {
  '.': { terrain: 'plains', owner: null },
  F: { terrain: 'forest', owner: null },
  M: { terrain: 'mountain', owner: null },
  '-': { terrain: 'road_h', owner: null },
  '|': { terrain: 'road_v', owner: null },
  B: { terrain: 'bridge_h', owner: null },
  '~': { terrain: 'sea', owner: null },
  S: { terrain: 'shoal', owner: null },
  c: { terrain: 'city', owner: 'neutral' },
  O: { terrain: 'city', owner: 'crimson' },
  U: { terrain: 'city', owner: 'cobalt' },
  H: { terrain: 'hq', owner: 'crimson' },
  Q: { terrain: 'hq', owner: 'cobalt' },
};

function buildInitialTiles(): readonly TileState[] {
  return MAP_ROWS.flatMap((row, y) =>
    row.split('').map((ch, x): TileState => {
      const def = CHAR_TO_TILE[ch] ?? { terrain: 'plains', owner: null };
      return {
        x,
        y,
        terrain: def.terrain,
        owner: def.owner,
        capturePoints: CAPTURE_POINTS_MAX,
      };
    })
  );
}

interface UnitSeed {
  readonly id: string;
  readonly type: UnitKind;
  readonly faction: PlayableFactionKind;
  readonly x: number;
  readonly y: number;
  readonly hp?: number;
}

function makeUnit(seed: UnitSeed): UnitState {
  const spec = UNIT_SPECS[seed.type];
  return {
    id: seed.id,
    type: seed.type,
    faction: seed.faction,
    x: seed.x,
    y: seed.y,
    hp: seed.hp ?? 10,
    fuel: spec.maxFuel,
    ammo: spec.maxAmmo,
    acted: false,
    facing: seed.faction === 'crimson' ? 'east' : 'west',
    submerged: false,
    capturing: false,
    repairedThisTurn: false,
  };
}

const INITIAL_UNIT_SEEDS: readonly UnitSeed[] = [
  // Crimson (West army, facing East) — all 9 unit types represented across the skirmish
  { id: 'os-inf-1', type: 'infantry', faction: 'crimson', x: 1, y: 2 },
  { id: 'os-inf-2', type: 'infantry', faction: 'crimson', x: 2, y: 6 },
  { id: 'os-tank-1', type: 'tank', faction: 'crimson', x: 3, y: 2 },
  { id: 'os-art-1', type: 'artillery', faction: 'crimson', x: 2, y: 3 },
  { id: 'os-cop-1', type: 'copter', faction: 'crimson', x: 3, y: 4 },
  { id: 'os-fig-1', type: 'fighter', faction: 'crimson', x: 1, y: 0 },
  { id: 'os-bom-1', type: 'bomber', faction: 'crimson', x: 0, y: 4 },
  { id: 'os-bship-1', type: 'battleship', faction: 'crimson', x: 5, y: 0 },
  { id: 'os-sub-1', type: 'submarine', faction: 'crimson', x: 5, y: 4 },
  { id: 'os-land-1', type: 'lander', faction: 'crimson', x: 4, y: 5 },

  // Cobalt (East army, facing West)
  { id: 'bm-inf-1', type: 'infantry', faction: 'cobalt', x: 10, y: 2 },
  { id: 'bm-inf-2', type: 'infantry', faction: 'cobalt', x: 9, y: 6 },
  { id: 'bm-tank-1', type: 'tank', faction: 'cobalt', x: 8, y: 2 },
  { id: 'bm-art-1', type: 'artillery', faction: 'cobalt', x: 9, y: 3 },
  { id: 'bm-cop-1', type: 'copter', faction: 'cobalt', x: 8, y: 4 },
  { id: 'bm-fig-1', type: 'fighter', faction: 'cobalt', x: 10, y: 0 },
  { id: 'bm-bom-1', type: 'bomber', faction: 'cobalt', x: 11, y: 4 },
  { id: 'bm-bship-1', type: 'battleship', faction: 'cobalt', x: 6, y: 8 },
  { id: 'bm-sub-1', type: 'submarine', faction: 'cobalt', x: 6, y: 4 },
  { id: 'bm-land-1', type: 'lander', faction: 'cobalt', x: 7, y: 5 },
];

export function createInitialBattleState(): BattleState {
  const defaultEconomy = { funds: 5000, coMeter: 40, coPowerActive: false };
  return {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    day: 1,
    activeFaction: 'crimson',
    winner: null,
    tiles: buildInitialTiles(),
    units: INITIAL_UNIT_SEEDS.map(makeUnit),
    cursor: { x: 3, y: 2 },
    selectedUnitId: null,
    plannedPath: [],
    pendingMove: null,
    lockedTargetId: null,
    economies: {
      crimson: defaultEconomy,
      cobalt: defaultEconomy,
      amber: defaultEconomy,
      emerald: defaultEconomy,
    },
    nextEventId: 1,
    nextUnitSeq: INITIAL_UNIT_SEEDS.length + 1,
    lastCombatEvent: null,
    statusMessage: 'Day 1 — Crimson turn. Tap a unit to deploy orders.',
  };
}
