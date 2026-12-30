/**
 * Config-driven map & theme catalog for the live tactical battle session.
 * Pure, immutable module importing tactical config solely via `src/engine/tactics/index.ts`.
 */
import crossroadsJson from '../../config/maps/crossroads.json' with { type: 'json' };
import fourWayBasinJson from '../../config/maps/four-way-basin.json' with { type: 'json' };
import islandStraitJson from '../../config/maps/island-strait.json' with { type: 'json' };
import genericThemeJson from '../../config/themes/generic-functional.json' with { type: 'json' };
import usForcesThemeJson from '../../config/themes/us-forces.json' with { type: 'json' };
import type { BattleMapId, BattlePlayerId, BattleThemeId, GridCoord } from './battle.types';
import {
  loadDefaultConfig,
  type FactionConfig,
  type TacticalGameConfig,
  type TacticalProperty,
  type TacticalUnit,
  type ThemeChromeConfig,
  type UnitChromeEntry,
} from './tactics/index';

export interface BattleMapUnitPlacement {
  readonly id: string;
  readonly owner: BattlePlayerId;
  readonly type: string;
  readonly x: number;
  readonly y: number;
}

export interface BattleMapPropertyPlacement {
  readonly id: string;
  readonly type: string;
  readonly owner: BattlePlayerId | null;
  readonly x: number;
  readonly y: number;
}

export interface BattleMapDefinition {
  readonly id: BattleMapId;
  readonly name: string;
  readonly description: string;
  readonly playerOrder: readonly BattlePlayerId[];
  readonly startingFunds: Readonly<Partial<Record<BattlePlayerId, number>>>;
  readonly defaultPropertyWinTarget: number | null;
  readonly defaultMaxTurns: number | null;
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly string[])[];
  readonly properties: readonly BattleMapPropertyPlacement[];
  readonly units: readonly BattleMapUnitPlacement[];
}

export interface BattleMapSummary {
  readonly id: BattleMapId;
  readonly name: string;
  readonly description: string;
  readonly width: number;
  readonly height: number;
  readonly playerCount: number;
}

export interface BattleThemeSummary {
  readonly id: BattleThemeId;
  readonly label: string;
}

const VALID_PLAYERS: Readonly<Record<string, BattlePlayerId | undefined>> = {
  p1: 'p1',
  p2: 'p2',
  p3: 'p3',
  p4: 'p4',
};

function toPlayerId(raw: string): BattlePlayerId {
  return VALID_PLAYERS[raw] ?? 'p1';
}

function toNullablePlayerId(raw: string | null): BattlePlayerId | null {
  return raw === null ? null : toPlayerId(raw);
}

interface RawMapJson {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly playerOrder: readonly string[];
  readonly startingFunds: Readonly<Record<string, number | undefined>>;
  readonly defaultPropertyWinTarget: number | null;
  readonly defaultMaxTurns: number | null;
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly string[])[];
  readonly properties: readonly {
    readonly id: string;
    readonly type: string;
    readonly owner: string | null;
    readonly x: number;
    readonly y: number;
  }[];
  readonly units: readonly {
    readonly id: string;
    readonly owner: string;
    readonly type: string;
    readonly x: number;
    readonly y: number;
  }[];
}

function normalizeMap(id: BattleMapId, raw: RawMapJson): BattleMapDefinition {
  const fundsEntries = Object.entries(raw.startingFunds).reduce<
    Readonly<Partial<Record<BattlePlayerId, number>>>
  >((acc, [k, v]) => {
    const pid = VALID_PLAYERS[k];
    if (!pid || typeof v !== 'number') return acc;
    return { ...acc, [pid]: v };
  }, {});

  return {
    id,
    name: raw.name,
    description: raw.description,
    playerOrder: raw.playerOrder.map(toPlayerId),
    startingFunds: fundsEntries,
    defaultPropertyWinTarget: raw.defaultPropertyWinTarget,
    defaultMaxTurns: raw.defaultMaxTurns,
    width: raw.width,
    height: raw.height,
    tiles: raw.tiles,
    properties: raw.properties.map((p) => ({
      id: p.id,
      type: p.type,
      owner: toNullablePlayerId(p.owner),
      x: p.x,
      y: p.y,
    })),
    units: raw.units.map((u) => ({
      id: u.id,
      owner: toPlayerId(u.owner),
      type: u.type,
      x: u.x,
      y: u.y,
    })),
  };
}

const MAP_DEFINITIONS: Readonly<Record<BattleMapId, BattleMapDefinition>> = {
  'island-strait': normalizeMap('island-strait', islandStraitJson),
  crossroads: normalizeMap('crossroads', crossroadsJson),
  'four-way-basin': normalizeMap('four-way-basin', fourWayBasinJson),
};

const THEME_DEFINITIONS: Readonly<Record<BattleThemeId, ThemeChromeConfig>> = {
  'us-forces': usForcesThemeJson,
  'generic-functional': genericThemeJson,
};

const DEFAULT_CONFIG = loadDefaultConfig();

export const DEFAULT_MAP_ID: BattleMapId = 'island-strait';
export const DEFAULT_THEME_ID: BattleThemeId = 'us-forces';

export const BATTLE_MAP_SUMMARIES: readonly BattleMapSummary[] = (
  ['island-strait', 'crossroads', 'four-way-basin'] as const
).map((id) => {
  const m = MAP_DEFINITIONS[id];
  return {
    id: m.id,
    name: m.name,
    description: m.description,
    width: m.width,
    height: m.height,
    playerCount: m.playerOrder.length,
  };
});

export const BATTLE_THEME_SUMMARIES: readonly BattleThemeSummary[] = (
  ['us-forces', 'generic-functional'] as const
).map((id) => ({
  id,
  label: THEME_DEFINITIONS[id].label,
}));

export function isBattleMapId(value: string): value is BattleMapId {
  return value === 'island-strait' || value === 'crossroads' || value === 'four-way-basin';
}

export function isBattleThemeId(value: string): value is BattleThemeId {
  return value === 'us-forces' || value === 'generic-functional';
}

export function getTacticalConfig(): TacticalGameConfig {
  return DEFAULT_CONFIG;
}

export function getBattleMapDefinition(mapId: BattleMapId): BattleMapDefinition {
  return MAP_DEFINITIONS[mapId];
}

export function getFactionForPlayer(playerId: BattlePlayerId): FactionConfig | undefined {
  return DEFAULT_CONFIG.factions.find((f) => f.playerSlot === playerId);
}

export function getFactionAtlasKey(
  playerId: BattlePlayerId | null
): 'crimson' | 'cobalt' | 'amber' | 'emerald' | 'neutral' {
  if (playerId === 'p1') return 'crimson';
  if (playerId === 'p2') return 'cobalt';
  if (playerId === 'p3') return 'amber';
  if (playerId === 'p4') return 'emerald';
  return 'neutral';
}

export function getPlayerShortLabel(playerId: BattlePlayerId): string {
  return getFactionForPlayer(playerId)?.shortLabel ?? playerId.toUpperCase();
}

export function getUnitChrome(themeId: BattleThemeId, unitType: string): UnitChromeEntry {
  const entry = THEME_DEFINITIONS[themeId].units[unitType];
  if (entry) return entry;
  return {
    name: unitType,
    shortName: unitType,
    primaryWeapon: null,
    secondaryWeapon: null,
    notes: '',
  };
}

export function getTerrainLabel(themeId: BattleThemeId, terrainType: string): string {
  return THEME_DEFINITIONS[themeId].terrain[terrainType]?.label ?? terrainType;
}

export function buildMapProperties(
  map: BattleMapDefinition,
  config: TacticalGameConfig
): Readonly<Record<string, TacticalProperty | undefined>> {
  return map.properties.reduce<Readonly<Record<string, TacticalProperty | undefined>>>(
    (acc, prop) => ({
      ...acc,
      [prop.id]: {
        id: prop.id,
        owner: prop.owner,
        type: prop.type,
        position: { x: prop.x, y: prop.y },
        capturePoints: config.rules.capturePointsMax,
        ...(prop.type === 'silo' ? { siloSpent: false } : {}),
      },
    }),
    {}
  );
}

export function buildMapUnits(
  map: BattleMapDefinition,
  config: TacticalGameConfig
): Readonly<Record<string, TacticalUnit | undefined>> {
  return map.units.reduce<Readonly<Record<string, TacticalUnit | undefined>>>((acc, placement) => {
    const spec = config.units[placement.type];
    if (!spec) return acc;
    return {
      ...acc,
      [placement.id]: {
        id: placement.id,
        owner: placement.owner,
        type: placement.type,
        hp: config.rules.hpMax,
        ammo: spec.maxAmmo,
        fuel: spec.maxFuel,
        position: { x: placement.x, y: placement.y },
        hasActed: false,
        isLoaded: false,
        loadedUnitIds: [],
        isSubmerged: false,
        isStealthed: false,
      },
    };
  }, {});
}

export function buildInitialFacings(
  map: BattleMapDefinition
): Readonly<Record<string, 'east' | 'west' | undefined>> {
  const halfX = map.width / 2;
  return map.units.reduce<Readonly<Record<string, 'east' | 'west' | undefined>>>(
    (acc, u) => ({
      ...acc,
      [u.id]: u.x >= halfX ? 'west' : 'east',
    }),
    {}
  );
}

export function findDefaultCursor(map: BattleMapDefinition): GridCoord {
  const firstP1 = map.units.find((u) => u.owner === 'p1');
  if (firstP1) return { x: firstP1.x, y: firstP1.y };
  return { x: 0, y: 0 };
}
