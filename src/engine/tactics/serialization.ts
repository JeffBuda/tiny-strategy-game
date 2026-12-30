import { canonicalJson } from './sha256';
import { hashState } from './trace';
import { replay } from './turn';
import type {
  Coordinates,
  CoPowerTier,
  InterruptedCaptureSnapshot,
  PendingUnitAction,
  PlayerId,
  ReplayResult,
  TacticalCommand,
  TacticalGameConfig,
  TacticalGameState,
  TacticalMap,
  TacticalProperty,
  TacticalUnit,
  TurnPhase,
} from './types';

export const SERIALIZATION_SCHEMA_VERSION = 1;

export interface SerializedStateEnvelope {
  readonly schemaVersion: number;
  readonly configHash: string;
  readonly stateHash: string;
  readonly state: TacticalGameState;
}

export interface SerializedReplayEnvelope {
  readonly schemaVersion: number;
  readonly configHash: string;
  readonly initialStateHash: string;
  readonly finalStateHash: string;
  readonly initialState: TacticalGameState;
  readonly commands: readonly TacticalCommand[];
}

export type DeserializeStateResult =
  | { readonly ok: true; readonly state: TacticalGameState }
  | { readonly ok: false; readonly errors: readonly string[] };

export type DeserializeReplayResult =
  | {
      readonly ok: true;
      readonly initialState: TacticalGameState;
      readonly commands: readonly TacticalCommand[];
      readonly replayResult: ReplayResult;
    }
  | { readonly ok: false; readonly errors: readonly string[] };

const VALID_PLAYERS: readonly PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
const VALID_PHASES: readonly TurnPhase[] = ['TURN_START', 'ORDERS', 'RESOLVING', 'GAME_OVER'];
const VALID_CO_TIERS: readonly CoPowerTier[] = ['none', 'power', 'super'];

function isObj(v: unknown): v is Readonly<Record<string, unknown>> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isPlayerId(v: unknown): v is PlayerId {
  return typeof v === 'string' && VALID_PLAYERS.some((p) => p === v);
}

function isTurnPhase(v: unknown): v is TurnPhase {
  return typeof v === 'string' && VALID_PHASES.some((p) => p === v);
}

function isCoTier(v: unknown): v is CoPowerTier {
  return typeof v === 'string' && VALID_CO_TIERS.some((t) => t === v);
}

function isCoord(v: unknown): v is Coordinates {
  return (
    isObj(v) &&
    typeof v.x === 'number' &&
    typeof v.y === 'number' &&
    Number.isInteger(v.x) &&
    Number.isInteger(v.y)
  );
}

function isCoordInBounds(c: Coordinates, width: number, height: number): boolean {
  return c.x >= 0 && c.y >= 0 && c.x < width && c.y < height;
}

function isCoordArray(v: unknown): v is readonly Coordinates[] {
  return Array.isArray(v) && v.every(isCoord);
}

function parseMap(
  rawMap: unknown,
  config: TacticalGameConfig
): { readonly map: TacticalMap | null; readonly errors: readonly string[] } {
  if (!isObj(rawMap)) return { map: null, errors: ['state.map must be an object'] };
  const w = rawMap.width;
  const h = rawMap.height;
  if (
    typeof w !== 'number' ||
    typeof h !== 'number' ||
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w <= 0 ||
    h <= 0 ||
    !Array.isArray(rawMap.tiles) ||
    rawMap.tiles.length !== h
  ) {
    return { map: null, errors: ['state.map dimensions or tiles rows invalid'] };
  }
  const rowsRes = rawMap.tiles.reduce<{
    readonly tiles: readonly (readonly string[])[];
    readonly errors: readonly string[];
  }>(
    (acc, row, y) => {
      if (!Array.isArray(row) || row.length !== w) {
        return { ...acc, errors: [...acc.errors, `state.map.tiles[${y}] must have length ${w}`] };
      }
      const strings = row.filter((t): t is string => typeof t === 'string');
      if (strings.length !== w || strings.some((t) => config.terrain[t] === undefined)) {
        return {
          ...acc,
          errors: [...acc.errors, `state.map.tiles[${y}] contains unknown terrain`],
        };
      }
      return { tiles: [...acc.tiles, strings], errors: acc.errors };
    },
    { tiles: [], errors: [] }
  );
  if (rowsRes.errors.length > 0) return { map: null, errors: rowsRes.errors };
  return { map: { width: w, height: h, tiles: rowsRes.tiles }, errors: [] };
}

function parseSingleUnit(
  id: string,
  u: unknown,
  rawUnits: Readonly<Record<string, unknown>>,
  width: number,
  height: number,
  config: TacticalGameConfig
): { readonly unit: TacticalUnit | null; readonly errors: readonly string[] } {
  if (!isObj(u) || u.id !== id || !isPlayerId(u.owner) || typeof u.type !== 'string') {
    return { unit: null, errors: [`unit "${id}" has invalid identity`] };
  }
  const spec = config.units[u.type];
  if (!spec) return { unit: null, errors: [`unit "${id}" unknown type "${u.type}"`] };
  if (
    typeof u.hp !== 'number' ||
    u.hp < 1 ||
    u.hp > config.rules.hpMax ||
    typeof u.ammo !== 'number' ||
    !Number.isFinite(u.ammo) ||
    typeof u.fuel !== 'number' ||
    u.fuel < 0 ||
    u.fuel > spec.maxFuel ||
    !isCoord(u.position) ||
    !isCoordInBounds(u.position, width, height) ||
    !Array.isArray(u.loadedUnitIds)
  ) {
    return { unit: null, errors: [`unit "${id}" has out-of-range stats or position`] };
  }
  const loadedIds = u.loadedUnitIds.filter((c): c is string => typeof c === 'string');
  if (
    loadedIds.length !== u.loadedUnitIds.length ||
    loadedIds.some((cId) => rawUnits[cId] === undefined)
  ) {
    return { unit: null, errors: [`unit "${id}" references missing loadedUnitIds`] };
  }
  return {
    unit: {
      id,
      owner: u.owner,
      type: u.type,
      hp: u.hp,
      ammo: u.ammo,
      fuel: u.fuel,
      position: { x: u.position.x, y: u.position.y },
      hasActed: Boolean(u.hasActed),
      isLoaded: Boolean(u.isLoaded),
      loadedUnitIds: loadedIds,
      isSubmerged: Boolean(u.isSubmerged),
      isStealthed: Boolean(u.isStealthed),
    },
    errors: [],
  };
}

function parseUnitsRecord(
  rawUnits: unknown,
  width: number,
  height: number,
  config: TacticalGameConfig
): {
  readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
  readonly errors: readonly string[];
} {
  if (!isObj(rawUnits)) return { units: {}, errors: ['state.units must be an object'] };
  const parsed = Object.entries(rawUnits).reduce<{
    readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
    readonly seenCoords: readonly string[];
    readonly errors: readonly string[];
  }>(
    (acc, [id, rawU]) => {
      if (rawU === undefined) return acc;
      const res = parseSingleUnit(id, rawU, rawUnits, width, height, config);
      if (!res.unit) return { ...acc, errors: [...acc.errors, ...res.errors] };
      if (res.unit.isLoaded) {
        return { ...acc, units: { ...acc.units, [id]: res.unit } };
      }
      const key = `${res.unit.position.x},${res.unit.position.y}`;
      const dupErr = acc.seenCoords.includes(key)
        ? [`duplicate on-map unit coordinate (${key})`]
        : [];
      return {
        units: { ...acc.units, [id]: res.unit },
        seenCoords: [...acc.seenCoords, key],
        errors: [...acc.errors, ...dupErr],
      };
    },
    { units: {}, seenCoords: [], errors: [] }
  );
  return { units: parsed.units, errors: parsed.errors };
}

function parsePropertiesRecord(
  rawProps: unknown,
  width: number,
  height: number,
  config: TacticalGameConfig
): {
  readonly properties: Readonly<Record<string, TacticalProperty | undefined>>;
  readonly errors: readonly string[];
} {
  if (!isObj(rawProps)) return { properties: {}, errors: ['state.properties must be an object'] };
  return Object.entries(rawProps).reduce<{
    readonly properties: Readonly<Record<string, TacticalProperty | undefined>>;
    readonly errors: readonly string[];
  }>(
    (acc, [id, p]) => {
      if (p === undefined) return acc;
      if (
        !isObj(p) ||
        p.id !== id ||
        (p.owner !== null && !isPlayerId(p.owner)) ||
        typeof p.type !== 'string' ||
        config.terrain[p.type] === undefined ||
        !isCoord(p.position) ||
        !isCoordInBounds(p.position, width, height) ||
        typeof p.capturePoints !== 'number' ||
        p.capturePoints <= 0 ||
        p.capturePoints > config.rules.capturePointsMax
      ) {
        return {
          ...acc,
          errors: [...acc.errors, `property "${id}" failed schema/invariant check`],
        };
      }
      const prop: TacticalProperty = {
        id,
        owner: p.owner,
        type: p.type,
        position: { x: p.position.x, y: p.position.y },
        capturePoints: p.capturePoints,
        ...(typeof p.siloSpent === 'boolean' ? { siloSpent: p.siloSpent } : {}),
      };
      return { properties: { ...acc.properties, [id]: prop }, errors: acc.errors };
    },
    { properties: {}, errors: [] }
  );
}

function parseNonNegPlayerMap(
  raw: unknown,
  label: string
): {
  readonly value: Readonly<Record<PlayerId, number>> | null;
  readonly errors: readonly string[];
} {
  if (!isObj(raw)) return { value: null, errors: [`state.${label} must be an object`] };
  const p1 = raw.p1;
  const p2 = raw.p2;
  const p3 = raw.p3;
  const p4 = raw.p4;
  const valid = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (!valid(p1) || !valid(p2) || !valid(p3) || !valid(p4)) {
    return { value: null, errors: [`state.${label} contains negative or invalid value`] };
  }
  return { value: { p1, p2, p3, p4 }, errors: [] };
}

function parseCoTierMap(raw: unknown): {
  readonly value: Readonly<Record<PlayerId, CoPowerTier>> | null;
  readonly errors: readonly string[];
} {
  if (!isObj(raw)) return { value: null, errors: ['state.activeCoTier must be an object'] };
  const p1 = raw.p1;
  const p2 = raw.p2;
  const p3 = raw.p3;
  const p4 = raw.p4;
  if (!isCoTier(p1) || !isCoTier(p2) || !isCoTier(p3) || !isCoTier(p4)) {
    return { value: null, errors: ['state.activeCoTier contains invalid tier'] };
  }
  return { value: { p1, p2, p3, p4 }, errors: [] };
}

function parsePendingAction(raw: unknown): PendingUnitAction | null {
  if (!isObj(raw)) return null;
  if (
    typeof raw.unitId !== 'string' ||
    !isCoord(raw.from) ||
    !isCoordArray(raw.path) ||
    typeof raw.fuelSpent !== 'number'
  ) {
    return null;
  }
  const ic = raw.interruptedCapture;
  const interruptedCapture: InterruptedCaptureSnapshot | null =
    isObj(ic) && typeof ic.propertyId === 'string' && typeof ic.priorCapturePoints === 'number'
      ? { propertyId: ic.propertyId, priorCapturePoints: ic.priorCapturePoints }
      : null;
  return {
    unitId: raw.unitId,
    from: { x: raw.from.x, y: raw.from.y },
    path: raw.path.map((c) => ({ x: c.x, y: c.y })),
    fuelSpent: raw.fuelSpent,
    moved: Boolean(raw.moved),
    canUndo: Boolean(raw.canUndo),
    ...(raw.interruptedCapture !== undefined ? { interruptedCapture } : {}),
  };
}

function collectCoreStateErrors(
  rawState: Readonly<Record<string, unknown>>,
  playerOrder: readonly PlayerId[],
  config: TacticalGameConfig
): readonly string[] {
  const weatherOk =
    typeof rawState.weather === 'string' && config.weather[rawState.weather] !== undefined;
  return [
    ...(typeof rawState.turn !== 'number' || rawState.turn < 1 ? ['state.turn must be >= 1'] : []),
    ...(!isTurnPhase(rawState.phase) ? ['state.phase invalid'] : []),
    ...(!isPlayerId(rawState.activePlayerId) ? ['state.activePlayerId invalid'] : []),
    ...(playerOrder.length < 2 ? ['state.playerOrder invalid'] : []),
    ...(!weatherOk ? ['state.weather unknown'] : []),
    ...(rawState.configHash !== config.configHash ? ['state.configHash mismatch'] : []),
  ];
}

function parseWinState(raw: unknown): TacticalGameState['winState'] {
  if (!isObj(raw)) return { isGameOver: false, winner: null };
  return {
    isGameOver: Boolean(raw.isGameOver),
    winner: isPlayerId(raw.winner) ? raw.winner : null,
  };
}

function parseRngState(raw: unknown): TacticalGameState['rngState'] {
  if (!isObj(raw)) return { seed: 0, callCount: 0 };
  return {
    seed: Number(raw.seed) >>> 0,
    callCount: Math.max(0, Math.trunc(Number(raw.callCount))),
  };
}

function validateStateInvariants(
  rawState: unknown,
  config: TacticalGameConfig
): { readonly state: TacticalGameState | null; readonly errors: readonly string[] } {
  if (!isObj(rawState)) return { state: null, errors: ['envelope.state must be an object'] };
  const mapRes = parseMap(rawState.map, config);
  const width = mapRes.map?.width ?? 0;
  const height = mapRes.map?.height ?? 0;
  const unitsRes = parseUnitsRecord(rawState.units, width, height, config);
  const propsRes = parsePropertiesRecord(rawState.properties, width, height, config);
  const fundsRes = parseNonNegPlayerMap(rawState.funds, 'funds');
  const coRes = parseNonNegPlayerMap(rawState.coEnergy, 'coEnergy');
  const tierRes = parseCoTierMap(rawState.activeCoTier);
  const playerOrder = Array.isArray(rawState.playerOrder)
    ? rawState.playerOrder.filter(isPlayerId)
    : [];

  const errors = [
    ...collectCoreStateErrors(rawState, playerOrder, config),
    ...mapRes.errors,
    ...unitsRes.errors,
    ...propsRes.errors,
    ...fundsRes.errors,
    ...coRes.errors,
    ...tierRes.errors,
  ];
  if (
    errors.length > 0 ||
    !mapRes.map ||
    !fundsRes.value ||
    !coRes.value ||
    !tierRes.value ||
    !isTurnPhase(rawState.phase) ||
    !isPlayerId(rawState.activePlayerId) ||
    typeof rawState.weather !== 'string'
  ) {
    return { state: null, errors };
  }

  const state: TacticalGameState = {
    turn: Number(rawState.turn),
    playerOrder,
    eliminatedPlayers: Array.isArray(rawState.eliminatedPlayers)
      ? rawState.eliminatedPlayers.filter(isPlayerId)
      : [],
    activePlayerId: rawState.activePlayerId,
    phase: rawState.phase,
    fogOfWar: Boolean(rawState.fogOfWar),
    luckEnabled: typeof rawState.luckEnabled === 'boolean' ? rawState.luckEnabled : true,
    weather: rawState.weather,
    propertyWinTarget:
      typeof rawState.propertyWinTarget === 'number' ? rawState.propertyWinTarget : null,
    maxTurns: typeof rawState.maxTurns === 'number' ? rawState.maxTurns : null,
    pendingAction: parsePendingAction(rawState.pendingAction),
    rngState: parseRngState(rawState.rngState),
    configHash: config.configHash,
    map: mapRes.map,
    units: unitsRes.units,
    properties: propsRes.properties,
    funds: fundsRes.value,
    coEnergy: coRes.value,
    activeCoTier: tierRes.value,
    winState: parseWinState(rawState.winState),
    traceSequence: Math.max(0, Math.trunc(Number(rawState.traceSequence))),
    nextUnitSeq: Math.max(1, Math.trunc(Number(rawState.nextUnitSeq))),
  };

  return { state, errors: [] };
}

function safeParseJson(
  json: string
): { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string } {
  try {
    const value: unknown = JSON.parse(json);
    return { ok: true, value };
  } catch (err) {
    return {
      ok: false,
      error: `invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

const COMMAND_PARSERS: Readonly<
  Record<string, ((raw: Readonly<Record<string, unknown>>) => TacticalCommand | null) | undefined>
> = {
  BEGIN_TURN: () => ({ type: 'BEGIN_TURN' }),
  END_TURN: () => ({ type: 'END_TURN' }),
  UNDO_MOVE: () => ({ type: 'UNDO_MOVE' }),
  WAIT_UNIT: (r) => (typeof r.unitId === 'string' ? { type: 'WAIT_UNIT', unitId: r.unitId } : null),
  SUPPLY_ADJACENT: (r) =>
    typeof r.unitId === 'string' ? { type: 'SUPPLY_ADJACENT', unitId: r.unitId } : null,
  SUBMERGE_UNIT: (r) =>
    typeof r.unitId === 'string' ? { type: 'SUBMERGE_UNIT', unitId: r.unitId } : null,
  SURFACE_UNIT: (r) =>
    typeof r.unitId === 'string' ? { type: 'SURFACE_UNIT', unitId: r.unitId } : null,
  ENABLE_STEALTH: (r) =>
    typeof r.unitId === 'string' ? { type: 'ENABLE_STEALTH', unitId: r.unitId } : null,
  DISABLE_STEALTH: (r) =>
    typeof r.unitId === 'string' ? { type: 'DISABLE_STEALTH', unitId: r.unitId } : null,
  PRODUCE_UNIT: (r) =>
    typeof r.factoryId === 'string' && typeof r.unitType === 'string'
      ? { type: 'PRODUCE_UNIT', factoryId: r.factoryId, unitType: r.unitType }
      : null,
  MOVE_UNIT: (r) =>
    typeof r.unitId === 'string' && isCoordArray(r.path)
      ? { type: 'MOVE_UNIT', unitId: r.unitId, path: r.path }
      : null,
  ATTACK_UNIT: (r) =>
    typeof r.attackerId === 'string' && typeof r.defenderId === 'string'
      ? { type: 'ATTACK_UNIT', attackerId: r.attackerId, defenderId: r.defenderId }
      : null,
  CAPTURE_PROPERTY: (r) =>
    typeof r.unitId === 'string' && typeof r.propertyId === 'string'
      ? { type: 'CAPTURE_PROPERTY', unitId: r.unitId, propertyId: r.propertyId }
      : null,
  LOAD_UNIT: (r) =>
    typeof r.cargoUnitId === 'string' && typeof r.transportId === 'string'
      ? {
          type: 'LOAD_UNIT',
          cargoUnitId: r.cargoUnitId,
          transportId: r.transportId,
          ...(isCoordArray(r.path) ? { path: r.path } : {}),
        }
      : null,
  UNLOAD_UNIT: (r) =>
    typeof r.transportId === 'string' && typeof r.cargoUnitId === 'string' && isCoord(r.destination)
      ? {
          type: 'UNLOAD_UNIT',
          transportId: r.transportId,
          cargoUnitId: r.cargoUnitId,
          destination: r.destination,
        }
      : null,
  JOIN_UNITS: (r) =>
    typeof r.sourceUnitId === 'string' && typeof r.targetUnitId === 'string'
      ? {
          type: 'JOIN_UNITS',
          sourceUnitId: r.sourceUnitId,
          targetUnitId: r.targetUnitId,
          ...(isCoordArray(r.path) ? { path: r.path } : {}),
        }
      : null,
  FIRE_SILO: (r) =>
    typeof r.unitId === 'string' && isCoord(r.targetCoord)
      ? { type: 'FIRE_SILO', unitId: r.unitId, targetCoord: r.targetCoord }
      : null,
  SET_WEATHER: (r) =>
    typeof r.weather === 'string' ? { type: 'SET_WEATHER', weather: r.weather } : null,
  ACTIVATE_CO_POWER: (r) =>
    isPlayerId(r.playerId) && (r.tier === 'power' || r.tier === 'super')
      ? { type: 'ACTIVATE_CO_POWER', playerId: r.playerId, tier: r.tier }
      : null,
  SURRENDER: (r) => (isPlayerId(r.playerId) ? { type: 'SURRENDER', playerId: r.playerId } : null),
};

function parseCommand(raw: unknown): TacticalCommand | null {
  if (!isObj(raw) || typeof raw.type !== 'string') return null;
  const parser = COMMAND_PARSERS[raw.type];
  return parser ? parser(raw) : null;
}

/** Losslessly serialize `TacticalGameState` into a versioned, SHA-256-checksummed JSON string. */
export function serializeGameState(state: TacticalGameState): string {
  const envelope: SerializedStateEnvelope = {
    schemaVersion: SERIALIZATION_SCHEMA_VERSION,
    configHash: state.configHash,
    stateHash: hashState(state),
    state,
  };
  return canonicalJson(envelope);
}

/**
 * Never-throw deserializer verifying schemaVersion, configHash, deep structural invariants,
 * and exact SHA-256 `stateHash` integrity.
 */
export function deserializeGameState(
  json: string,
  config: TacticalGameConfig
): DeserializeStateResult {
  const parsed = safeParseJson(json);
  if (!parsed.ok) return { ok: false, errors: [parsed.error] };
  const raw = parsed.value;
  if (!isObj(raw)) return { ok: false, errors: ['serialized payload must be a JSON object'] };
  if (raw.schemaVersion !== SERIALIZATION_SCHEMA_VERSION) {
    return { ok: false, errors: [`unsupported schemaVersion "${String(raw.schemaVersion)}"`] };
  }
  if (raw.configHash !== config.configHash) {
    return { ok: false, errors: ['configHash mismatch between snapshot and active config'] };
  }
  if (typeof raw.stateHash !== 'string' || raw.stateHash.length !== 64) {
    return { ok: false, errors: ['missing or malformed SHA-256 stateHash'] };
  }

  const stateRes = validateStateInvariants(raw.state, config);
  if (!stateRes.state) return { ok: false, errors: stateRes.errors };

  const recomputedHash = hashState(stateRes.state);
  if (recomputedHash !== raw.stateHash) {
    return {
      ok: false,
      errors: [`stateHash integrity mismatch (expected ${raw.stateHash}, got ${recomputedHash})`],
    };
  }
  return { ok: true, state: stateRes.state };
}

/** Serialize an entire match (initial snapshot + ordered command log + SHA-256 hashes). */
export function serializeReplay(
  initialState: TacticalGameState,
  commands: readonly TacticalCommand[],
  config: TacticalGameConfig
): string {
  const res = replay(initialState, commands, config);
  const envelope: SerializedReplayEnvelope = {
    schemaVersion: SERIALIZATION_SCHEMA_VERSION,
    configHash: config.configHash,
    initialStateHash: hashState(initialState),
    finalStateHash: res.finalHash,
    initialState,
    commands,
  };
  return canonicalJson(envelope);
}

/**
 * Never-throw portable replay deserializer & verifier:
 * validates initial state, parses all commands, replays deterministically, and checks SHA-256 parity.
 */
export function deserializeReplay(
  json: string,
  config: TacticalGameConfig
): DeserializeReplayResult {
  const parsed = safeParseJson(json);
  if (!parsed.ok) return { ok: false, errors: [parsed.error] };
  const raw = parsed.value;
  if (!isObj(raw)) return { ok: false, errors: ['replay payload must be a JSON object'] };
  if (raw.schemaVersion !== SERIALIZATION_SCHEMA_VERSION) {
    return { ok: false, errors: [`unsupported schemaVersion "${String(raw.schemaVersion)}"`] };
  }
  if (raw.configHash !== config.configHash) {
    return { ok: false, errors: ['configHash mismatch between replay and active config'] };
  }
  if (!Array.isArray(raw.commands)) {
    return { ok: false, errors: ['replay.commands must be an array'] };
  }
  const commands = raw.commands.map(parseCommand);
  const validCommands = commands.filter((c): c is TacticalCommand => c !== null);
  if (validCommands.length !== raw.commands.length) {
    return { ok: false, errors: ['replay.commands contains an invalid or unknown command'] };
  }

  const initRes = validateStateInvariants(raw.initialState, config);
  if (!initRes.state) return { ok: false, errors: initRes.errors };
  const computedInitialHash = hashState(initRes.state);
  if (computedInitialHash !== raw.initialStateHash) {
    return { ok: false, errors: ['initialStateHash integrity mismatch'] };
  }

  const replayResult = replay(initRes.state, validCommands, config);
  if (!replayResult.isValid) {
    return { ok: false, errors: replayResult.mismatches };
  }
  if (replayResult.finalHash !== raw.finalStateHash) {
    return {
      ok: false,
      errors: [
        `finalStateHash mismatch (expected ${String(raw.finalStateHash)}, got ${replayResult.finalHash})`,
      ],
    };
  }
  return { ok: true, initialState: initRes.state, commands: validCommands, replayResult };
}
