import usForcesTheme from '../../../config/themes/us-forces.json';
import { ASSETS_MANIFEST, buildManifestRows, type ManifestRow } from '@/art/catalog';
import { resolvePaletteRgb, type FactionId } from '@/art/palette';
import type { PaletteKey } from '@/art/pixel-grid';
import type { ZoomScale } from '@/art/state-visuals.config';

export type RosterAnimMode = 'idle' | 'move' | 'attack' | 'special' | 'wait';
export type RosterDomainFilter = 'all' | 'ground' | 'air' | 'water';

export interface RosterUnitEntry {
  readonly id: string;
  readonly domain: 'ground' | 'air' | 'water';
  readonly manifestLabel: string;
  readonly chromeName: string;
  readonly shortName: string;
  readonly primaryWeapon: string | null;
  readonly specialState: 'stealth' | 'submerged' | null;
  readonly states: Readonly<Record<string, readonly string[][] | undefined>>;
}

export interface RosterTerrainEntry {
  readonly id: string;
  readonly label: string;
  readonly defense: number;
  readonly factionSwappable: boolean;
  readonly frames: readonly string[][];
}

export interface ResolvedUnitFrameSet {
  readonly frames: readonly string[][];
  readonly activeState: string;
  readonly exhausted: boolean;
}

interface ThemeUnitInfo {
  readonly name: string;
  readonly shortName: string;
  readonly primaryWeapon: string | null;
}

const THEME_UNITS: Readonly<Record<string, ThemeUnitInfo | undefined>> = usForcesTheme.units;

const VALID_KEYS: Readonly<Record<string, PaletteKey | undefined>> = {
  '.': '.',
  K: 'K',
  W: 'W',
  L: 'L',
  M: 'M',
  D: 'D',
  X: 'X',
  H: 'H',
  h: 'h',
  C: 'C',
  c: 'c',
  B: 'B',
  b: 'b',
  q: 'q',
  Q: 'Q',
  G: 'G',
  g: 'g',
  f: 'f',
  F: 'F',
  T: 'T',
  t: 't',
  R: 'R',
  r: 'r',
  S: 'S',
  s: 's',
  A: 'A',
  a: 'a',
  Y: 'Y',
  O: 'O',
  E: 'E',
  '1': '1',
  '2': '2',
  '3': '3',
  '4': '4',
};

function buildUnitStatesMap(
  rows: readonly ManifestRow[]
): ReadonlyMap<string, Record<string, readonly string[][]>> {
  const byUnit = new Map<string, Record<string, readonly string[][]>>();
  for (const row of rows) {
    if (row.kind !== 'unit' || !row.state) continue;
    const existing = byUnit.get(row.id) ?? {};
    existing[row.state] = row.frames;
    byUnit.set(row.id, existing);
  }
  return byUnit;
}

function buildTerrainFramesMap(
  rows: readonly ManifestRow[]
): ReadonlyMap<string, readonly string[][]> {
  const byTerrain = new Map<string, readonly string[][]>();
  for (const row of rows) {
    if (row.kind === 'terrain') byTerrain.set(row.id, row.frames);
  }
  return byTerrain;
}

function toDomain(raw: string): 'ground' | 'air' | 'water' {
  if (raw === 'air') return 'air';
  if (raw === 'water') return 'water';
  return 'ground';
}

function buildRosterCatalog(): {
  readonly units: readonly RosterUnitEntry[];
  readonly terrains: readonly RosterTerrainEntry[];
} {
  const rows = buildManifestRows();
  const unitStates = buildUnitStatesMap(rows);
  const terrainFrames = buildTerrainFramesMap(rows);

  const units: RosterUnitEntry[] = ASSETS_MANIFEST.units.map((u) => {
    const states = unitStates.get(u.id) ?? {};
    const theme = THEME_UNITS[u.id];
    const specialState: 'stealth' | 'submerged' | null =
      'stealth' in states ? 'stealth' : 'submerged' in states ? 'submerged' : null;
    return {
      id: u.id,
      domain: toDomain(u.domain),
      manifestLabel: u.label,
      chromeName: theme?.name ?? u.label,
      shortName: theme?.shortName ?? u.label,
      primaryWeapon: theme?.primaryWeapon ?? null,
      specialState,
      states,
    };
  });

  const terrains: RosterTerrainEntry[] = ASSETS_MANIFEST.terrain.map((t) => ({
    id: t.id,
    label: t.label,
    defense: t.defense,
    factionSwappable: Boolean('factionSwappable' in t && t.factionSwappable),
    frames: terrainFrames.get(t.id) ?? [],
  }));

  return { units, terrains };
}

const CATALOG = buildRosterCatalog();

export const ROSTER_UNITS = CATALOG.units;
export const ROSTER_TERRAINS = CATALOG.terrains;
export const ROSTER_THEME_LABEL = usForcesTheme.label;

export function resolveUnitFrames(
  unit: RosterUnitEntry,
  mode: RosterAnimMode
): ResolvedUnitFrameSet {
  const fallback = unit.states.idle ?? [];
  if (mode === 'wait') {
    return { frames: fallback, activeState: 'wait', exhausted: true };
  }
  if (mode === 'special') {
    const specialFrames = unit.specialState ? unit.states[unit.specialState] : undefined;
    if (specialFrames) {
      return { frames: specialFrames, activeState: unit.specialState ?? 'idle', exhausted: false };
    }
    return { frames: fallback, activeState: 'idle', exhausted: false };
  }
  const selected = unit.states[mode];
  return {
    frames: selected ?? fallback,
    activeState: selected ? mode : 'idle',
    exhausted: false,
  };
}

export interface PixelPaintContext {
  imageSmoothingEnabled: boolean;
  fillStyle: string | CanvasGradient | CanvasPattern;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}

/** Paint a 64x64 (or any square) indexed PixelGrid frame at integer scale with horizontal run coalescing. */
export function paintPixelGrid(
  ctx: PixelPaintContext,
  grid: readonly string[],
  faction: FactionId,
  exhausted: boolean,
  scale: ZoomScale
): void {
  const gridDim = grid.length > 0 ? grid.length : 64;
  const size = gridDim * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);
  for (let y = 0; y < grid.length; y += 1) {
    const line = grid[y] ?? '';
    let x = 0;
    while (x < line.length) {
      const ch = VALID_KEYS[line.charAt(x)];
      if (!ch || ch === '.') {
        x += 1;
        continue;
      }
      let runEnd = x + 1;
      while (runEnd < line.length && line.charAt(runEnd) === ch) {
        runEnd += 1;
      }
      const rgb = resolvePaletteRgb(ch, faction, exhausted);
      if (rgb) {
        ctx.fillStyle = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
        ctx.fillRect(x * scale, y * scale, (runEnd - x) * scale, scale);
      }
      x = runEnd;
    }
  }
}
