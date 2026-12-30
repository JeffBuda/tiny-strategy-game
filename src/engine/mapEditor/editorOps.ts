/**
 * Pure immutable Map Editor operations: brush, flood fill, eraser, mirror symmetry
 * (with automatic opposing-faction mirroring on owned properties), resize, undo/redo,
 * built-in map remixing, and versioned JSON export/import.
 */
import type { BattleMapId, BattlePlayerId, GridCoord } from '../battle.types';
import { getBattleMapDefinition, getTacticalConfig } from '../tacticsCatalog';
import { CARDINAL_DELTAS, type TacticalGameConfig } from '../tactics/index';
import { loadMapEditorConfig } from './configLoader';
import type {
  CustomMapDocument,
  CustomMapProperty,
  EditorPropertyOwner,
  EditorSymmetry,
  EditorTool,
  MapEditorSession,
} from './mapEditor.types';
import { deriveActivePlayers, validateCustomMap } from './validation';

const VALID_PLAYERS: Readonly<Record<string, BattlePlayerId | undefined>> = {
  p1: 'p1',
  p2: 'p2',
  p3: 'p3',
  p4: 'p4',
};

function isTerrainPropertyOrSilo(terrainId: string, config: TacticalGameConfig): boolean {
  const spec = config.terrain[terrainId];
  if (!spec) return false;
  return spec.isProperty || spec.isSilo;
}

function mirrorOwner(owner: EditorPropertyOwner, isMirroredCopy: boolean): EditorPropertyOwner {
  if (!isMirroredCopy || owner === null) return owner;
  if (owner === 'p1') return 'p2';
  if (owner === 'p2') return 'p1';
  if (owner === 'p3') return 'p4';
  return 'p3';
}

export interface MirroredPaintTarget {
  readonly coord: GridCoord;
  readonly isMirror: boolean;
}

export function computeMirroredTargets(
  coord: GridCoord,
  width: number,
  height: number,
  symmetry: EditorSymmetry
): readonly MirroredPaintTarget[] {
  const base: MirroredPaintTarget = { coord, isMirror: false };
  if (symmetry === 'none') return [base];

  const mirrorCoord: GridCoord =
    symmetry === 'horizontal'
      ? { x: width - 1 - coord.x, y: coord.y }
      : symmetry === 'vertical'
        ? { x: coord.x, y: height - 1 - coord.y }
        : { x: width - 1 - coord.x, y: height - 1 - coord.y };

  if (mirrorCoord.x === coord.x && mirrorCoord.y === coord.y) return [base];
  return [base, { coord: mirrorCoord, isMirror: true }];
}

function buildStarterTiles(
  width: number,
  height: number,
  fill: string
): readonly (readonly string[])[] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => fill));
}

function withSyncedPlayersAndFunds(doc: CustomMapDocument): CustomMapDocument {
  const cfg = loadMapEditorConfig();
  const activePlayers = deriveActivePlayers(doc);
  const startingFunds = activePlayers.reduce<Readonly<Partial<Record<BattlePlayerId, number>>>>(
    (acc, pid) => ({
      ...acc,
      [pid]: doc.startingFunds[pid] ?? cfg.defaultStartingFunds,
    }),
    {}
  );
  return { ...doc, playerOrder: activePlayers, startingFunds };
}

function stampCells(
  doc: CustomMapDocument,
  targets: readonly {
    readonly coord: GridCoord;
    readonly terrain: string;
    readonly owner: EditorPropertyOwner;
  }[],
  config: TacticalGameConfig
): CustomMapDocument {
  const targetByKey = new Map(targets.map((t) => [`${t.coord.x},${t.coord.y}`, t]));
  const nextTiles = doc.tiles.map((row, y) =>
    row.map((tile, x) => targetByKey.get(`${x},${y}`)?.terrain ?? tile)
  );

  const retainedProps = doc.properties.filter((p) => !targetByKey.has(`${p.x},${p.y}`));
  const addedProps: readonly CustomMapProperty[] = targets.reduce<readonly CustomMapProperty[]>(
    (acc, item) => {
      if (!isTerrainPropertyOrSilo(item.terrain, config)) return acc;
      const isSilo = Boolean(config.terrain[item.terrain]?.isSilo);
      return [
        ...acc,
        {
          id: `prop_${item.coord.x}_${item.coord.y}`,
          type: item.terrain,
          owner: isSilo ? null : item.owner,
          x: item.coord.x,
          y: item.coord.y,
        },
      ];
    },
    []
  );

  return withSyncedPlayersAndFunds({
    ...doc,
    tiles: nextTiles,
    properties: [...retainedProps, ...addedProps].toSorted((a, b) =>
      a.y !== b.y ? a.y - b.y : a.x - b.x
    ),
  });
}

export function createStarterCustomMap(
  id: string,
  options?: {
    readonly width?: number;
    readonly height?: number;
    readonly name?: string;
    readonly blank?: boolean;
    readonly nowMs?: number;
  }
): CustomMapDocument {
  const cfg = loadMapEditorConfig();
  const config = getTacticalConfig();
  const width = Math.max(cfg.minWidth, Math.min(cfg.maxWidth, options?.width ?? cfg.defaultWidth));
  const height = Math.max(
    cfg.minHeight,
    Math.min(cfg.maxHeight, options?.height ?? cfg.defaultHeight)
  );
  const trimmedName = options?.name?.trim();
  const base: CustomMapDocument = {
    id,
    name: trimmedName && trimmedName.length > 0 ? trimmedName : cfg.defaultName,
    description: cfg.defaultDescription,
    width,
    height,
    tiles: buildStarterTiles(width, height, cfg.defaultTerrain),
    properties: [],
    playerOrder: ['p1', 'p2'],
    startingFunds: { p1: cfg.defaultStartingFunds, p2: cfg.defaultStartingFunds },
    defaultPropertyWinTarget: null,
    defaultMaxTurns: null,
    updatedAtMs: options?.nowMs ?? 0,
  };
  if (options?.blank) return base;

  const midY = Math.floor(height / 2);
  return stampCells(
    base,
    [
      { coord: { x: 1, y: midY }, terrain: 'hq', owner: 'p1' },
      { coord: { x: 2, y: midY }, terrain: 'factory', owner: 'p1' },
      { coord: { x: width - 2, y: midY }, terrain: 'hq', owner: 'p2' },
      { coord: { x: width - 3, y: midY }, terrain: 'factory', owner: 'p2' },
    ],
    config
  );
}

export function cloneBuiltinMapToCustom(
  mapId: BattleMapId,
  newId: string,
  nowMs = 0
): CustomMapDocument {
  const source = getBattleMapDefinition(mapId);
  const cfg = loadMapEditorConfig();
  const doc: CustomMapDocument = {
    id: newId,
    name: `${source.name} Remix`,
    description: source.description,
    width: source.width,
    height: source.height,
    tiles: source.tiles.map((r) => [...r]),
    properties: source.properties.map((p) => ({
      id: p.id,
      type: p.type,
      owner: p.owner,
      x: p.x,
      y: p.y,
    })),
    playerOrder: source.playerOrder,
    startingFunds: source.playerOrder.reduce<Readonly<Partial<Record<BattlePlayerId, number>>>>(
      (acc, pid) => ({
        ...acc,
        [pid]: source.startingFunds[pid] ?? cfg.defaultStartingFunds,
      }),
      {}
    ),
    defaultPropertyWinTarget: source.defaultPropertyWinTarget,
    defaultMaxTurns: source.defaultMaxTurns,
    updatedAtMs: nowMs,
  };
  return withSyncedPlayersAndFunds(doc);
}

export function createMapEditorSession(draft: CustomMapDocument): MapEditorSession {
  return {
    draft,
    undoStack: [],
    redoStack: [],
    tool: 'brush',
    selectedTerrain: 'forest',
    selectedOwner: 'p1',
    symmetry: 'horizontal',
    dirty: false,
  };
}

function pushDraftHistory(
  session: MapEditorSession,
  nextDraft: CustomMapDocument
): MapEditorSession {
  const cfg = loadMapEditorConfig();
  const nextUndo = [...session.undoStack, session.draft].slice(-cfg.maxHistorySteps);
  return {
    ...session,
    draft: nextDraft,
    undoStack: nextUndo,
    redoStack: [],
    dirty: true,
  };
}

function collectFloodRegion(
  tiles: readonly (readonly string[])[],
  start: GridCoord,
  matchTerrain: string,
  width: number,
  height: number
): readonly GridCoord[] {
  const walk = (
    queue: readonly GridCoord[],
    visited: ReadonlySet<string>,
    acc: readonly GridCoord[]
  ): readonly GridCoord[] => {
    const head = queue.at(0);
    if (!head) return acc;
    const rest = queue.slice(1);
    const neighbors = CARDINAL_DELTAS.map((d) => ({ x: head.x + d.x, y: head.y + d.y })).filter(
      (c) => {
        if (c.x < 0 || c.y < 0 || c.x >= width || c.y >= height) return false;
        if (visited.has(`${c.x},${c.y}`)) return false;
        return tiles[c.y]?.[c.x] === matchTerrain;
      }
    );
    const nextVisited = new Set([...visited, ...neighbors.map((n) => `${n.x},${n.y}`)]);
    return walk([...rest, ...neighbors], nextVisited, [...acc, head]);
  };
  return walk([start], new Set([`${start.x},${start.y}`]), []);
}

function hasSameTileAndOwner(
  doc: CustomMapDocument,
  coord: GridCoord,
  terrain: string,
  owner: EditorPropertyOwner,
  config: TacticalGameConfig
): boolean {
  if (doc.tiles[coord.y]?.[coord.x] !== terrain) return false;
  const existingProp = doc.properties.find((p) => p.x === coord.x && p.y === coord.y);
  if (!isTerrainPropertyOrSilo(terrain, config)) return existingProp === undefined;
  const expectedOwner = config.terrain[terrain]?.isSilo ? null : owner;
  return existingProp?.type === terrain && existingProp.owner === expectedOwner;
}

export function applyEditorToolAt(
  session: MapEditorSession,
  coord: GridCoord,
  config: TacticalGameConfig = getTacticalConfig()
): MapEditorSession {
  const { draft, tool, selectedTerrain, selectedOwner, symmetry } = session;
  if (coord.x < 0 || coord.y < 0 || coord.x >= draft.width || coord.y >= draft.height) {
    return session;
  }
  const cfg = loadMapEditorConfig();
  const paintTerrain = tool === 'eraser' ? cfg.defaultTerrain : selectedTerrain;
  if (!config.terrain[paintTerrain]) return session;

  if (tool === 'fill') {
    const startTerrain = draft.tiles[coord.y]?.[coord.x];
    if (!startTerrain) return session;
    const region = collectFloodRegion(draft.tiles, coord, startTerrain, draft.width, draft.height);
    const expanded = region.flatMap((c) =>
      computeMirroredTargets(c, draft.width, draft.height, symmetry).map((m) => ({
        coord: m.coord,
        terrain: paintTerrain,
        owner: mirrorOwner(selectedOwner, m.isMirror),
      }))
    );
    const changed = expanded.some(
      (item) => !hasSameTileAndOwner(draft, item.coord, item.terrain, item.owner, config)
    );
    if (!changed) return session;
    return pushDraftHistory(session, stampCells(draft, expanded, config));
  }

  const targets = computeMirroredTargets(coord, draft.width, draft.height, symmetry).map((m) => ({
    coord: m.coord,
    terrain: paintTerrain,
    owner: mirrorOwner(selectedOwner, m.isMirror),
  }));
  const changed = targets.some(
    (item) => !hasSameTileAndOwner(draft, item.coord, item.terrain, item.owner, config)
  );
  if (!changed) return session;
  return pushDraftHistory(session, stampCells(draft, targets, config));
}

export function resizeEditorMap(
  session: MapEditorSession,
  nextWidth: number,
  nextHeight: number
): MapEditorSession {
  const cfg = loadMapEditorConfig();
  const width = Math.max(cfg.minWidth, Math.min(cfg.maxWidth, Math.trunc(nextWidth)));
  const height = Math.max(cfg.minHeight, Math.min(cfg.maxHeight, Math.trunc(nextHeight)));
  if (width === session.draft.width && height === session.draft.height) return session;

  const tiles = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (__, x) => session.draft.tiles[y]?.[x] ?? cfg.defaultTerrain)
  );
  const properties = session.draft.properties.filter((p) => p.x < width && p.y < height);
  const nextDraft = withSyncedPlayersAndFunds({
    ...session.draft,
    width,
    height,
    tiles,
    properties,
  });
  return pushDraftHistory(session, nextDraft);
}

export function clearEditorMap(session: MapEditorSession): MapEditorSession {
  const cfg = loadMapEditorConfig();
  const nextDraft: CustomMapDocument = {
    ...session.draft,
    tiles: buildStarterTiles(session.draft.width, session.draft.height, cfg.defaultTerrain),
    properties: [],
    playerOrder: ['p1', 'p2'],
  };
  return pushDraftHistory(session, nextDraft);
}

export function updateEditorMeta(
  session: MapEditorSession,
  patch: {
    readonly name?: string;
    readonly description?: string;
    readonly startingFunds?: number;
  }
): MapEditorSession {
  const cfg = loadMapEditorConfig();
  const clampedFunds =
    patch.startingFunds !== undefined && Number.isFinite(patch.startingFunds)
      ? Math.max(
          cfg.minStartingFunds,
          Math.min(cfg.maxStartingFunds, Math.trunc(patch.startingFunds))
        )
      : null;

  const nextFunds =
    clampedFunds !== null
      ? session.draft.playerOrder.reduce<Readonly<Partial<Record<BattlePlayerId, number>>>>(
          (acc, pid) => ({ ...acc, [pid]: clampedFunds }),
          {}
        )
      : session.draft.startingFunds;

  return {
    ...session,
    draft: {
      ...session.draft,
      name: patch.name ?? session.draft.name,
      description: patch.description ?? session.draft.description,
      startingFunds: nextFunds,
    },
    dirty: true,
  };
}

export function setEditorTool(session: MapEditorSession, tool: EditorTool): MapEditorSession {
  return { ...session, tool };
}

export function setEditorTerrain(session: MapEditorSession, terrain: string): MapEditorSession {
  return {
    ...session,
    selectedTerrain: terrain,
    tool: session.tool === 'eraser' ? 'brush' : session.tool,
  };
}

export function setEditorOwner(
  session: MapEditorSession,
  owner: EditorPropertyOwner
): MapEditorSession {
  return { ...session, selectedOwner: owner };
}

export function setEditorSymmetry(
  session: MapEditorSession,
  symmetry: EditorSymmetry
): MapEditorSession {
  return { ...session, symmetry };
}

export function undoEditor(session: MapEditorSession): MapEditorSession {
  const previous = session.undoStack.at(-1);
  if (!previous) return session;
  return {
    ...session,
    draft: previous,
    undoStack: session.undoStack.slice(0, -1),
    redoStack: [...session.redoStack, session.draft],
    dirty: true,
  };
}

export function redoEditor(session: MapEditorSession): MapEditorSession {
  const next = session.redoStack.at(-1);
  if (!next) return session;
  return {
    ...session,
    draft: next,
    undoStack: [...session.undoStack, session.draft],
    redoStack: session.redoStack.slice(0, -1),
    dirty: true,
  };
}

export function serializeCustomMapJson(doc: CustomMapDocument): string {
  const cfg = loadMapEditorConfig();
  return JSON.stringify(
    {
      format: cfg.formatTag,
      version: cfg.formatVersion,
      map: doc,
    },
    null,
    2
  );
}

function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePropertiesArray(raw: unknown): readonly CustomMapProperty[] | null {
  if (!Array.isArray(raw)) return null;
  const result = raw.reduce<readonly CustomMapProperty[] | null>((acc, item) => {
    if (acc === null || !isPlainRecord(item)) return null;
    if (
      typeof item.id !== 'string' ||
      typeof item.type !== 'string' ||
      typeof item.x !== 'number' ||
      typeof item.y !== 'number'
    ) {
      return null;
    }
    const owner: EditorPropertyOwner =
      item.owner === null
        ? null
        : typeof item.owner === 'string' && VALID_PLAYERS[item.owner]
          ? (VALID_PLAYERS[item.owner] ?? null)
          : null;
    if (item.owner !== null && owner === null) return null;
    return [
      ...acc,
      { id: item.id, type: item.type, owner, x: Math.trunc(item.x), y: Math.trunc(item.y) },
    ];
  }, []);
  return result;
}

function parseTilesGrid(raw: unknown): readonly (readonly string[])[] | null {
  if (!Array.isArray(raw)) return null;
  const rows = raw.reduce<readonly (readonly string[])[] | null>((acc, row) => {
    if (acc === null || !Array.isArray(row)) return null;
    if (!row.every((cell): cell is string => typeof cell === 'string')) return null;
    return [...acc, row];
  }, []);
  return rows;
}

const STRUCTURAL_ERROR_CODES = new Set([
  'INVALID_WIDTH',
  'INVALID_HEIGHT',
  'GRID_MISMATCH',
  'UNKNOWN_TERRAIN',
  'PROPERTY_OUT_OF_BOUNDS',
  'PROPERTY_TILE_MISMATCH',
]);

function parseFundsRecord(
  rawFunds: unknown,
  minFunds: number,
  maxFunds: number
): Readonly<Partial<Record<BattlePlayerId, number>>> {
  if (!isPlainRecord(rawFunds)) return {};
  return Object.entries(rawFunds).reduce<Readonly<Partial<Record<BattlePlayerId, number>>>>(
    (acc, [k, v]) => {
      const pid = VALID_PLAYERS[k];
      if (!pid || typeof v !== 'number' || !Number.isFinite(v)) return acc;
      return {
        ...acc,
        [pid]: Math.max(minFunds, Math.min(maxFunds, Math.trunc(v))),
      };
    },
    {}
  );
}

function buildImportedDocument(
  rawMap: Readonly<Record<string, unknown>>,
  tiles: readonly (readonly string[])[],
  properties: readonly CustomMapProperty[],
  fallbackId: string
): CustomMapDocument {
  const cfg = loadMapEditorConfig();
  const rawId = typeof rawMap.id === 'string' ? rawMap.id.trim() : '';
  const rawName = typeof rawMap.name === 'string' ? rawMap.name.trim() : '';
  return withSyncedPlayersAndFunds({
    id: rawId.length > 0 ? rawId : fallbackId,
    name: rawName.length > 0 ? rawName : cfg.defaultName,
    description:
      typeof rawMap.description === 'string' ? rawMap.description : cfg.defaultDescription,
    width: typeof rawMap.width === 'number' ? Math.trunc(rawMap.width) : 0,
    height: typeof rawMap.height === 'number' ? Math.trunc(rawMap.height) : 0,
    tiles,
    properties,
    playerOrder: ['p1', 'p2'],
    startingFunds: parseFundsRecord(
      rawMap.startingFunds,
      cfg.minStartingFunds,
      cfg.maxStartingFunds
    ),
    defaultPropertyWinTarget:
      typeof rawMap.defaultPropertyWinTarget === 'number'
        ? Math.trunc(rawMap.defaultPropertyWinTarget)
        : null,
    defaultMaxTurns:
      typeof rawMap.defaultMaxTurns === 'number' ? Math.trunc(rawMap.defaultMaxTurns) : null,
    updatedAtMs: typeof rawMap.updatedAtMs === 'number' ? rawMap.updatedAtMs : 0,
  });
}

export function parseCustomMapJson(
  json: string,
  config: TacticalGameConfig = getTacticalConfig(),
  fallbackId = 'imported-map'
):
  | { readonly ok: true; readonly map: CustomMapDocument }
  | { readonly ok: false; readonly error: string } {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!isPlainRecord(parsed)) return { ok: false, error: 'JSON root must be an object.' };
    const cfg = loadMapEditorConfig();
    const rawMap =
      parsed.format === cfg.formatTag && isPlainRecord(parsed.map) ? parsed.map : parsed;

    const tiles = parseTilesGrid(rawMap.tiles);
    const properties = parsePropertiesArray(rawMap.properties);
    if (
      typeof rawMap.name !== 'string' ||
      typeof rawMap.width !== 'number' ||
      typeof rawMap.height !== 'number' ||
      !tiles ||
      !properties
    ) {
      return {
        ok: false,
        error: 'Missing required map fields (name, width, height, tiles, properties).',
      };
    }

    const candidate = buildImportedDocument(rawMap, tiles, properties, fallbackId);
    const check = validateCustomMap(candidate, config);
    const structuralErr = check.errors.find((e) => STRUCTURAL_ERROR_CODES.has(e.code));
    if (structuralErr) {
      return { ok: false, error: structuralErr.message };
    }
    return { ok: true, map: candidate };
  } catch {
    return { ok: false, error: 'Malformed JSON.' };
  }
}
