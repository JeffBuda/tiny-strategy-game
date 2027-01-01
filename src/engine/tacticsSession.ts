/**
 * Pure functional tactical battle session reducer bridging the app shell (`GameState`)
 * and the standalone engine (`src/engine/tactics/index.ts`).
 */
import type {
  BattleCommandRecord,
  BattleEngineState,
  BattleFacing,
  BattleMatchOptions,
  BattlePlayerId,
  BattleState,
  BattleThemeId,
  BattleUnit,
  CombatEvent,
  GridCoord,
} from './battle.types';
import type { CustomMapDocument } from './mapEditor/mapEditor.types';
import { hashSeed } from './prng';
import {
  buildInitialFacings,
  buildMapProperties,
  buildMapUnits,
  DEFAULT_MAP_ID,
  DEFAULT_THEME_ID,
  findDefaultCursor,
  getBattleMapDefinition,
  getPlayerShortLabel,
  getTacticalConfig,
  getTerrainLabel,
  getUnitChrome,
} from './tacticsCatalog';
import {
  buildDefaultControllers,
  buildFsmForController,
  buildInitialAiMemories,
  isActivePlayerAi,
  needsPrivacyCurtainForPlayer,
} from './tacticsSessionAi';
import {
  asBattleEngineState,
  asTacticalState,
  canJoinUnitsPair,
  canUnitCaptureAtPosition,
  canUnitFireSiloAtPosition,
  canUnitSupplyAtPosition,
  coordsEqual,
  findAttackableEnemies,
  findNextIdleProperty,
  findNextReadyUnit,
  findNextReadyUnitAfter,
  findOnMapUnitAtCoord,
  findPrevAssignedUnit,
  findPropertyAtCoord,
  findValidUnloadCoords,
  findVisibleUnitAtCoord,
  getProducibleUnitsForProperty,
  inMapBounds,
  isReadyActiveUnit,
  toVisualHp,
} from './tacticsSessionHelpers';
import { describeFuelLosses, describeSupplyWarnings } from './unitSupplyStatus';
import {
  canLoadCargo,
  createTacticalState,
  findShortestPath,
  hashState,
  previewCombat,
  serializeReplay,
  step,
  type DomainEvent,
  type TacticalCommand,
  type TacticalGameConfig,
} from './tactics/index';

function toTacticalCommand(cmd: BattleCommandRecord): TacticalCommand {
  return cmd;
}

function toCommandRecord(cmd: TacticalCommand): BattleCommandRecord {
  return cmd;
}

function extractEliminatedPlayer(events: readonly DomainEvent[]): BattlePlayerId | null {
  const evt = events.find((e) => e.type === 'PLAYER_ELIMINATED' || e.type === 'PLAYER_SURRENDERED');
  const raw = evt?.payload.playerId;
  return raw === 'p1' || raw === 'p2' || raw === 'p3' || raw === 'p4' ? raw : null;
}

function extractVictoryReason(events: readonly DomainEvent[]): string | null {
  const evt = events.find((e) => e.type === 'VICTORY_DECLARED');
  const raw = evt?.payload.reason;
  if (typeof raw !== 'string') return null;
  if (raw === 'hq_captured') return 'HQ Captured';
  if (raw === 'property_target') return 'Property Target Reached';
  if (raw === 'elimination') return 'All Rivals Eliminated';
  if (raw === 'turn_limit') return 'Turn Limit Score Victory';
  if (raw === 'surrender') return 'Opponent Surrendered';
  return raw;
}

function computeFacingFromDelta(
  from: GridCoord,
  to: GridCoord,
  fallback: BattleFacing | undefined
): BattleFacing {
  if (to.x < from.x) return 'west';
  if (to.x > from.x) return 'east';
  return fallback ?? 'east';
}

function buildCombatAnimEvent(
  eventId: number,
  attackerBefore: BattleUnit,
  defenderBefore: BattleUnit,
  afterState: BattleEngineState,
  events: readonly DomainEvent[],
  config: TacticalGameConfig
): CombatEvent {
  const defenderAfter = afterState.units[defenderBefore.id];
  const attackerAfter = afterState.units[attackerBefore.id];
  const primaryEvt = events.find((e) => e.type === 'UNIT_DAMAGED' && e.payload.isCounter === false);
  const counterEvt = events.find((e) => e.type === 'UNIT_DAMAGED' && e.payload.isCounter === true);
  const rawPrimary = typeof primaryEvt?.payload.damage === 'number' ? primaryEvt.payload.damage : 0;
  const rawCounter = typeof counterEvt?.payload.damage === 'number' ? counterEvt.payload.damage : 0;

  const visualDefBefore = toVisualHp(defenderBefore.hp, config);
  const visualDefAfter = defenderAfter ? toVisualHp(defenderAfter.hp, config) : 0;
  const visualAtkBefore = toVisualHp(attackerBefore.hp, config);
  const visualAtkAfter = attackerAfter ? toVisualHp(attackerAfter.hp, config) : 0;

  const damageHp = rawPrimary > 0 ? Math.max(1, visualDefBefore - visualDefAfter) : 0;
  const counterDamageHp = rawCounter > 0 ? Math.max(1, visualAtkBefore - visualAtkAfter) : 0;

  return {
    eventId,
    attackerId: attackerBefore.id,
    defenderId: defenderBefore.id,
    attackerType: attackerBefore.type,
    defenderType: defenderBefore.type,
    attackerPos: attackerBefore.position,
    defenderPos: defenderBefore.position,
    damageHp,
    counterDamageHp,
    defenderSurvived: defenderAfter !== undefined,
  };
}

function applyStep(
  session: BattleState,
  command: TacticalCommand,
  statusOnSuccess: string,
  overrides?: Partial<BattleState>
): BattleState {
  const config = getTacticalConfig();
  const result = step(asTacticalState(session.tactical), command, config);
  if (!result.ok) {
    return { ...session, statusMessage: result.reason };
  }
  const nextTactical = asBattleEngineState(result.nextState);
  const eliminated = extractEliminatedPlayer(result.events);
  const winReason = extractVictoryReason(result.events);
  const winnerLabel = nextTactical.winState.winner
    ? getPlayerShortLabel(nextTactical.winState.winner)
    : null;
  const finalStatus =
    nextTactical.winState.isGameOver && winnerLabel
      ? `${winnerLabel} wins (${winReason ?? 'Victory'})`
      : eliminated
        ? `${getPlayerShortLabel(eliminated)} eliminated! ${statusOnSuccess}`
        : statusOnSuccess;

  const nextSession: BattleState = {
    ...session,
    ...overrides,
    tactical: nextTactical,
    commandLog: [...session.commandLog, toCommandRecord(command)],
    lastEliminatedPlayer: eliminated ?? session.lastEliminatedPlayer,
    victoryReason: winReason ?? session.victoryReason,
    statusMessage: finalStatus,
  };
  return advanceFocusAfterOrder(session, nextSession, command);
}

function withMapFocus(session: BattleState, coord: GridCoord): BattleState {
  return { ...session, focusRequest: { coord, seq: (session.focusRequest?.seq ?? 0) + 1 } };
}

/** Selects a ready unit for orders and points the cursor and map focus at it. */
function focusUnitForOrders(session: BattleState, unit: BattleUnit): BattleState {
  const config = getTacticalConfig();
  const firstTarget = findAttackableEnemies(session.tactical, unit.id, config).at(0)?.unit.id;
  return withMapFocus(
    {
      ...session,
      cursor: unit.position,
      selectedUnitId: unit.id,
      plannedPath: [unit.position],
      targetMode: firstTarget ? { kind: 'attack', targetUnitId: firstTarget } : null,
      productionPropertyId: null,
    },
    unit.position
  );
}

/**
 * Moves the cursor and map focus to `coord` and clears the selection. Nothing is selected until the
 * player picks it (cursor first, then confirm), so Wait and the command buttons only ever refer to
 * a unit the player chose.
 */
function focusCursorAt(session: BattleState, coord: GridCoord): BattleState {
  return withMapFocus(
    {
      ...session,
      cursor: coord,
      selectedUnitId: null,
      plannedPath: [],
      targetMode: null,
      productionPropertyId: null,
    },
    coord
  );
}

/** Where the order that just ran happened: the finished unit, or the factory that just built. */
function findOrderOrigin(
  before: BattleState,
  after: BattleState,
  command: TacticalCommand
): GridCoord | null {
  const tac = after.tactical;
  if (command.type === 'PRODUCE_UNIT') return tac.properties[command.factoryId]?.position ?? null;
  const finishedId = before.tactical.pendingAction?.unitId ?? before.selectedUnitId;
  const finished = finishedId ? tac.units[finishedId] : undefined;
  return finished?.hasActed && finished.owner === tac.activePlayerId ? finished.position : null;
}

/**
 * After a human order, point the cursor and map at whatever still needs attention: the next unit
 * awaiting orders, then a factory that can still build. Production only looks for another factory.
 */
function advanceFocusAfterOrder(
  before: BattleState,
  after: BattleState,
  command: TacticalCommand
): BattleState {
  const tac = after.tactical;
  if (tac.pendingAction !== null) return after;
  if (after.controllers[tac.activePlayerId].kind !== 'human') return after;
  const origin = findOrderOrigin(before, after, command);
  if (!origin) return after;

  const nextUnit = command.type === 'PRODUCE_UNIT' ? null : findNextReadyUnitAfter(tac, origin);
  if (nextUnit) return focusCursorAt(after, nextUnit.position);

  const nextProperty = findNextIdleProperty(tac, origin, getTacticalConfig());
  if (!nextProperty) return after;
  const label = getTerrainLabel(after.themeId, nextProperty.type);
  const focused = focusCursorAt(after, nextProperty.position);
  return { ...focused, statusMessage: `${after.statusMessage} ${label} ready to deploy.` };
}

export function createInitialBattleSession(
  seed: string,
  options?: Partial<BattleMatchOptions>
): BattleState {
  const config = getTacticalConfig();
  const mapId = options?.mapId ?? DEFAULT_MAP_ID;
  const themeId: BattleThemeId = options?.themeId ?? DEFAULT_THEME_ID;
  const mapDef = getBattleMapDefinition(mapId);

  const initialTac = createTacticalState(
    {
      seed: hashSeed(seed),
      playerOrder: mapDef.playerOrder,
      fogOfWar: options?.fogOfWar ?? false,
      luckEnabled: options?.luckEnabled ?? true,
      weather: options?.weather ?? config.defaultWeather,
      propertyWinTarget:
        options?.propertyWinTarget !== undefined
          ? options.propertyWinTarget
          : mapDef.defaultPropertyWinTarget,
      maxTurns: options?.maxTurns !== undefined ? options.maxTurns : mapDef.defaultMaxTurns,
      map: { width: mapDef.width, height: mapDef.height, tiles: mapDef.tiles },
      properties: buildMapProperties(mapDef, config),
      units: buildMapUnits(mapDef, config),
      startingFunds: mapDef.startingFunds,
    },
    config
  );

  const began = step(initialTac, { type: 'BEGIN_TURN' }, config);
  const activeTac = asBattleEngineState(began.nextState);
  const firstLabel = getPlayerShortLabel(activeTac.activePlayerId);
  const controllers = buildDefaultControllers(options?.controllers);

  return {
    mapId,
    mapName: mapDef.name,
    customMap: null,
    themeId,
    skipPrivacyCurtain: options?.skipPrivacyCurtain ?? false,
    privacyCurtainActive: false,
    controllers,
    aiMemories: buildInitialAiMemories(),
    aiFsm: buildFsmForController(controllers[activeTac.activePlayerId]),
    aiSpeed: 'normal',
    aiStepAccumulatorSec: 0,
    highlightedUnitIds: [],
    tactical: activeTac,
    initialTactical: asBattleEngineState(initialTac),
    commandLog: began.ok ? [{ type: 'BEGIN_TURN' }] : [],
    cursor: findDefaultCursor(mapDef),
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    productionPropertyId: null,
    unitFacing: buildInitialFacings(mapDef),
    lastCombatEvent: null,
    lastEliminatedPlayer: null,
    victoryReason: null,
    statusMessage: `Day ${activeTac.turn} · ${firstLabel} ready for orders.`,
    nextAnimEventId: 1,
    focusRequest: null,
  };
}

function executeLoadOrJoin(
  session: BattleState,
  unit: BattleUnit,
  target: BattleUnit,
  explicitPath: readonly GridCoord[] | undefined,
  config: TacticalGameConfig
): BattleState | null {
  const tac = asTacticalState(session.tactical);
  const path =
    explicitPath && explicitPath.length >= 2
      ? explicitPath
      : findShortestPath(tac, config, unit.id, target.position, true);
  if (!path) return null;

  const canLoad = canLoadCargo(tac, target.id, unit.id, config).ok;
  if (canLoad) {
    const unitName = getUnitChrome(session.themeId, unit.type).shortName;
    const carrierName = getUnitChrome(session.themeId, target.type).shortName;
    return applyStep(
      session,
      { type: 'LOAD_UNIT', cargoUnitId: unit.id, transportId: target.id, path },
      `${unitName} loaded onto ${carrierName}.`,
      {
        cursor: target.position,
        selectedUnitId: null,
        plannedPath: [],
        targetMode: null,
        productionPropertyId: null,
      }
    );
  }

  if (canJoinUnitsPair(unit, target, config)) {
    const unitName = getUnitChrome(session.themeId, unit.type).shortName;
    return applyStep(
      session,
      { type: 'JOIN_UNITS', sourceUnitId: unit.id, targetUnitId: target.id, path },
      `${unitName} squads joined.`,
      {
        cursor: target.position,
        selectedUnitId: null,
        plannedPath: [],
        targetMode: null,
        productionPropertyId: null,
      }
    );
  }

  return null;
}

function shouldAutoWaitAndSwitchTarget(
  session: BattleState,
  pendingUnitId: string,
  unitAt: BattleUnit | null,
  coord: GridCoord,
  config: TacticalGameConfig
): boolean {
  if (unitAt && unitAt.id !== pendingUnitId && isReadyActiveUnit(session.tactical, unitAt)) {
    return true;
  }
  if (unitAt) return false;
  const prop = findPropertyAtCoord(session.tactical, coord);
  return (
    prop !== null && getProducibleUnitsForProperty(session.tactical, prop.id, config).length > 0
  );
}

function handleTapWhilePending(
  session: BattleState,
  coord: GridCoord,
  config: TacticalGameConfig
): BattleState {
  const pending = session.tactical.pendingAction;
  if (!pending) return session;

  const unitAt = findVisibleUnitAtCoord(
    session.tactical,
    coord,
    session.tactical.activePlayerId,
    config
  );
  const pendingUnit = session.tactical.units[pending.unitId];
  const pendingLabel = pendingUnit
    ? getUnitChrome(session.themeId, pendingUnit.type).shortName
    : 'Unit';

  if (unitAt && unitAt.owner !== session.tactical.activePlayerId) {
    const preview = previewCombat(
      asTacticalState(session.tactical),
      config,
      pending.unitId,
      unitAt.id
    );
    if (preview.canAttack) {
      if (session.targetMode?.kind === 'attack' && session.targetMode.targetUnitId === unitAt.id) {
        return handleBattleAttack(session, unitAt.id);
      }
      const targetName = getUnitChrome(session.themeId, unitAt.type).shortName;
      return {
        ...session,
        cursor: coord,
        targetMode: { kind: 'attack', targetUnitId: unitAt.id },
        statusMessage: `Target locked: ${targetName}. Tap Fire or tap target again.`,
      };
    }
    if (pendingUnit && pending.moved && !config.units[pendingUnit.type]?.canMoveAndFire) {
      return {
        ...session,
        cursor: coord,
        targetMode: null,
        statusMessage: `${pendingLabel} cannot fire after moving — Wait or Undo.`,
      };
    }
  }

  if (shouldAutoWaitAndSwitchTarget(session, pending.unitId, unitAt, coord, config)) {
    const waited = handleBattleWait(session);
    if (waited.tactical.pendingAction === null) {
      return handleTapUnselectedTile(waited, coord, config);
    }
  }

  return {
    ...session,
    cursor: coord,
    statusMessage: `${pendingLabel} moved — Choose an action or Undo, or tap another ready unit.`,
  };
}

function handleTapWithSelectedUnit(
  session: BattleState,
  selected: BattleUnit,
  coord: GridCoord,
  config: TacticalGameConfig
): BattleState | null {
  const activePlayer = session.tactical.activePlayerId;
  const unitAt = findVisibleUnitAtCoord(session.tactical, coord, activePlayer, config);

  if (unitAt && unitAt.owner !== activePlayer) {
    const preview = previewCombat(
      asTacticalState(session.tactical),
      config,
      selected.id,
      unitAt.id
    );
    if (preview.canAttack) {
      if (session.targetMode?.kind === 'attack' && session.targetMode.targetUnitId === unitAt.id) {
        return handleBattleAttack(session, unitAt.id);
      }
      const targetName = getUnitChrome(session.themeId, unitAt.type).shortName;
      return {
        ...session,
        cursor: coord,
        targetMode: { kind: 'attack', targetUnitId: unitAt.id },
        statusMessage: `Target locked: ${targetName}. Tap Fire to engage.`,
      };
    }
    return null;
  }

  if (unitAt && unitAt.id !== selected.id && unitAt.owner === activePlayer) {
    const combined = executeLoadOrJoin(session, selected, unitAt, undefined, config);
    if (combined) return combined;
    return null;
  }

  if (!unitAt && !coordsEqual(selected.position, coord)) {
    const path = findShortestPath(asTacticalState(session.tactical), config, selected.id, coord);
    if (path && path.length >= 2) {
      return handleBattleMove(session, coord, path);
    }
  }

  return null;
}

function handleTapUnselectedTile(
  session: BattleState,
  coord: GridCoord,
  config: TacticalGameConfig
): BattleState {
  const activePlayer = session.tactical.activePlayerId;
  const tappedUnit = findVisibleUnitAtCoord(session.tactical, coord, activePlayer, config);
  if (tappedUnit && isReadyActiveUnit(session.tactical, tappedUnit)) {
    const enemies = findAttackableEnemies(session.tactical, tappedUnit.id, config);
    const firstTarget = enemies.at(0)?.unit.id ?? null;
    const label = getUnitChrome(session.themeId, tappedUnit.type).shortName;
    return {
      ...session,
      cursor: coord,
      selectedUnitId: tappedUnit.id,
      plannedPath: [coord],
      targetMode: firstTarget ? { kind: 'attack', targetUnitId: firstTarget } : null,
      productionPropertyId: null,
      statusMessage: `${label} selected. Tap or drag to move.`,
    };
  }

  const prop = findPropertyAtCoord(session.tactical, coord);
  if (
    prop &&
    !tappedUnit &&
    getProducibleUnitsForProperty(session.tactical, prop.id, config).length > 0
  ) {
    const terrainName = getTerrainLabel(session.themeId, prop.type);
    return {
      ...session,
      cursor: coord,
      selectedUnitId: null,
      plannedPath: [],
      targetMode: null,
      productionPropertyId: prop.id,
      statusMessage: `${terrainName} open for deployment.`,
    };
  }

  const terrainId = session.tactical.map.tiles[coord.y]?.[coord.x] ?? 'plain';
  const inspectLabel = tappedUnit
    ? `${getPlayerShortLabel(tappedUnit.owner)} ${getUnitChrome(session.themeId, tappedUnit.type).shortName}`
    : getTerrainLabel(session.themeId, terrainId);
  const tappedSpec = tappedUnit ? config.units[tappedUnit.type] : undefined;
  const supplyWarnings =
    tappedUnit && tappedSpec
      ? describeSupplyWarnings(
          tappedUnit.fuel,
          tappedSpec.maxFuel,
          tappedUnit.ammo,
          tappedSpec.maxAmmo
        )
      : '';
  const supplyNote = supplyWarnings === '' ? '' : ` ${supplyWarnings}.`;

  return {
    ...session,
    cursor: coord,
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    productionPropertyId: null,
    statusMessage: `Inspecting ${inspectLabel} (${coord.x}, ${coord.y}).${supplyNote}`,
  };
}

export function handleBattleSelectTile(session: BattleState, coord: GridCoord): BattleState {
  if (
    session.tactical.winState.isGameOver ||
    session.privacyCurtainActive ||
    isActivePlayerAi(session)
  ) {
    return session;
  }
  if (!inMapBounds(session.tactical, coord)) return session;
  const config = getTacticalConfig();

  if (session.targetMode?.kind === 'silo') {
    return {
      ...session,
      cursor: coord,
      targetMode: { kind: 'silo', targetCoord: coord },
      statusMessage: `Silo target set to (${coord.x}, ${coord.y}). Confirm Launch to fire.`,
    };
  }

  if (session.targetMode?.kind === 'unload' && session.selectedUnitId) {
    const validDrop = findValidUnloadCoords(
      session.tactical,
      session.selectedUnitId,
      session.targetMode.cargoUnitId,
      config
    ).some((c) => coordsEqual(c, coord));
    if (validDrop) return handleBattleUnload(session, session.targetMode.cargoUnitId, coord);
    return {
      ...session,
      cursor: coord,
      targetMode: null,
      statusMessage: 'Unload cancelled. Select an adjacent highlighted drop tile.',
    };
  }

  if (session.tactical.pendingAction !== null) {
    return handleTapWhilePending(session, coord, config);
  }

  const selected = session.selectedUnitId
    ? session.tactical.units[session.selectedUnitId]
    : undefined;
  if (selected && isReadyActiveUnit(session.tactical, selected)) {
    const handled = handleTapWithSelectedUnit(session, selected, coord, config);
    if (handled) return handled;
  }

  return handleTapUnselectedTile(session, coord, config);
}

export function handleBattleFocusNextUnit(session: BattleState): BattleState {
  const target = findNextReadyUnit(session);
  if (!target) return session;

  const baseSession = session.tactical.pendingAction !== null ? handleBattleWait(session) : session;
  if (baseSession.tactical.pendingAction !== null) return baseSession;

  const liveTarget = baseSession.tactical.units[target.id];
  if (!liveTarget || !isReadyActiveUnit(baseSession.tactical, liveTarget)) return baseSession;

  const label = getUnitChrome(baseSession.themeId, liveTarget.type).shortName;
  return {
    ...focusUnitForOrders(baseSession, liveTarget),
    statusMessage: `${label} selected. Tap or drag to move.`,
  };
}

export function handleBattleCenterMap(session: BattleState, coord: GridCoord): BattleState {
  return withMapFocus(session, coord);
}

export function handleBattleFocusPrevUnit(session: BattleState): BattleState {
  const target = findPrevAssignedUnit(session);
  if (!target) return session;

  const label = getUnitChrome(session.themeId, target.type).shortName;
  const statusMessage = `Focused previously assigned ${label} (${target.position.x}, ${target.position.y}).`;

  return { ...focusCursorAt(session, target.position), statusMessage };
}

export function handleBattleSetPath(session: BattleState, path: readonly GridCoord[]): BattleState {
  if (!session.selectedUnitId || session.tactical.pendingAction !== null) return session;
  return { ...session, plannedPath: path };
}

function finalizeMovedUnitSession(
  session: BattleState,
  unit: BattleUnit,
  to: GridCoord,
  path: readonly GridCoord[],
  nextTac: BattleEngineState,
  ambushed: boolean,
  config: TacticalGameConfig
): BattleState {
  const dest = nextTac.units[unit.id]?.position ?? to;
  const nextFacing = computeFacingFromDelta(unit.position, dest, session.unitFacing[unit.id]);
  const lockedEnemy = ambushed
    ? null
    : (findAttackableEnemies(nextTac, unit.id, config).at(0)?.unit.id ?? null);
  const label = getUnitChrome(session.themeId, unit.type).shortName;
  const canMoveAndFire = config.units[unit.type]?.canMoveAndFire ?? true;

  return {
    ...session,
    tactical: nextTac,
    commandLog: [...session.commandLog, { type: 'MOVE_UNIT', unitId: unit.id, path }],
    cursor: dest,
    selectedUnitId: ambushed ? null : unit.id,
    plannedPath: [],
    targetMode: lockedEnemy ? { kind: 'attack', targetUnitId: lockedEnemy } : null,
    productionPropertyId: null,
    unitFacing: { ...session.unitFacing, [unit.id]: nextFacing },
    statusMessage: ambushed
      ? `${label} was ambushed in Fog of War!`
      : canMoveAndFire
        ? `${label} moved. Choose an action or Undo.`
        : `${label} moved (cannot fire after moving). Wait or Undo.`,
  };
}

export function handleBattleMove(
  session: BattleState,
  to: GridCoord,
  explicitPath?: readonly GridCoord[]
): BattleState {
  if (session.tactical.winState.isGameOver || session.tactical.pendingAction !== null) {
    return session;
  }
  const unitId = session.selectedUnitId;
  const unit = unitId ? session.tactical.units[unitId] : undefined;
  if (!unitId || !unit || !isReadyActiveUnit(session.tactical, unit)) return session;

  const config = getTacticalConfig();
  const occupant = findOnMapUnitAtCoord(session.tactical, to);
  if (occupant && occupant.id !== unit.id && occupant.owner === unit.owner) {
    const combined = executeLoadOrJoin(session, unit, occupant, explicitPath, config);
    if (combined) return combined;
  }

  const path =
    explicitPath && explicitPath.length >= 2
      ? explicitPath
      : findShortestPath(asTacticalState(session.tactical), config, unitId, to);
  if (!path || path.length < 2) return session;

  const result = step(
    asTacticalState(session.tactical),
    { type: 'MOVE_UNIT', unitId, path },
    config
  );
  if (!result.ok) return { ...session, statusMessage: result.reason };
  const ambushed = result.events.some((e) => e.type === 'UNIT_AMBUSHED');
  return finalizeMovedUnitSession(
    session,
    unit,
    to,
    path,
    asBattleEngineState(result.nextState),
    ambushed,
    config
  );
}

export function handleBattleAttack(session: BattleState, explicitTargetId?: string): BattleState {
  if (session.tactical.winState.isGameOver) return session;
  const attackerId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  const targetId =
    explicitTargetId ??
    (session.targetMode?.kind === 'attack' ? session.targetMode.targetUnitId : undefined);
  if (!attackerId || !targetId) return session;

  const attackerBefore = session.tactical.units[attackerId];
  const defenderBefore = session.tactical.units[targetId];
  if (!attackerBefore || !defenderBefore) return session;

  const config = getTacticalConfig();
  const result = step(
    asTacticalState(session.tactical),
    { type: 'ATTACK_UNIT', attackerId, defenderId: targetId },
    config
  );
  if (!result.ok) {
    return { ...session, statusMessage: result.reason };
  }

  const nextTac = asBattleEngineState(result.nextState);
  const combatEvt = buildCombatAnimEvent(
    session.nextAnimEventId,
    attackerBefore,
    defenderBefore,
    nextTac,
    result.events,
    config
  );
  const atkFacing = computeFacingFromDelta(
    attackerBefore.position,
    defenderBefore.position,
    session.unitFacing[attackerId]
  );
  const defFacing = computeFacingFromDelta(
    defenderBefore.position,
    attackerBefore.position,
    session.unitFacing[targetId]
  );
  const eliminated = extractEliminatedPlayer(result.events);
  const winReason = extractVictoryReason(result.events);
  const atkName = getUnitChrome(session.themeId, attackerBefore.type).shortName;
  const defName = getUnitChrome(session.themeId, defenderBefore.type).shortName;
  const baseStatus = combatEvt.defenderSurvived
    ? `${atkName} dealt ${combatEvt.damageHp} HP to ${defName}.`
    : `${atkName} destroyed ${defName}!`;
  const winnerLabel = nextTac.winState.winner ? getPlayerShortLabel(nextTac.winState.winner) : null;

  return {
    ...session,
    tactical: nextTac,
    commandLog: [...session.commandLog, { type: 'ATTACK_UNIT', attackerId, defenderId: targetId }],
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    unitFacing: {
      ...session.unitFacing,
      [attackerId]: atkFacing,
      [targetId]: defFacing,
    },
    lastCombatEvent: combatEvt,
    lastEliminatedPlayer: eliminated ?? session.lastEliminatedPlayer,
    victoryReason: winReason ?? session.victoryReason,
    statusMessage:
      nextTac.winState.isGameOver && winnerLabel
        ? `${winnerLabel} wins (${winReason ?? 'Victory'})`
        : baseStatus,
    nextAnimEventId: session.nextAnimEventId + 1,
  };
}

export function handleBattleWait(session: BattleState): BattleState {
  const unitId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  if (!unitId) return session;
  const unit = session.tactical.units[unitId];
  const label = unit ? getUnitChrome(session.themeId, unit.type).shortName : 'Unit';
  return applyStep(session, { type: 'WAIT_UNIT', unitId }, `${label} holding position.`, {
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
  });
}

export function handleBattleCapture(session: BattleState): BattleState {
  const unitId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  if (!unitId) return session;
  const config = getTacticalConfig();
  const prop = canUnitCaptureAtPosition(session.tactical, unitId, config);
  if (!prop) return session;
  const terrainName = getTerrainLabel(session.themeId, prop.type);
  const next = applyStep(
    session,
    { type: 'CAPTURE_PROPERTY', unitId, propertyId: prop.id },
    `Capturing ${terrainName}...`,
    { selectedUnitId: null, plannedPath: [], targetMode: null }
  );
  const updatedProp = next.tactical.properties[prop.id];
  if (
    updatedProp?.owner === session.tactical.activePlayerId &&
    !next.tactical.winState.isGameOver
  ) {
    return { ...next, statusMessage: `${terrainName} captured!` };
  }
  return next;
}

export function handleBattleToggleSubmerge(session: BattleState): BattleState {
  const unitId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  if (!unitId) return session;
  const unit = session.tactical.units[unitId];
  if (!unit) return session;
  const cmd: TacticalCommand = unit.isSubmerged
    ? { type: 'SURFACE_UNIT', unitId }
    : { type: 'SUBMERGE_UNIT', unitId };
  return applyStep(
    session,
    cmd,
    unit.isSubmerged ? 'Submarine surfaced.' : 'Submarine submerged.',
    { selectedUnitId: null, plannedPath: [], targetMode: null }
  );
}

export function handleBattleToggleStealth(session: BattleState): BattleState {
  const unitId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  if (!unitId) return session;
  const unit = session.tactical.units[unitId];
  if (!unit) return session;
  const cmd: TacticalCommand = unit.isStealthed
    ? { type: 'DISABLE_STEALTH', unitId }
    : { type: 'ENABLE_STEALTH', unitId };
  return applyStep(session, cmd, unit.isStealthed ? 'Stealth disengaged.' : 'Stealth engaged.', {
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
  });
}

export function handleBattleSupply(session: BattleState): BattleState {
  const unitId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  if (!unitId) return session;
  const config = getTacticalConfig();
  if (!canUnitSupplyAtPosition(session.tactical, unitId, config)) return session;
  return applyStep(session, { type: 'SUPPLY_ADJACENT', unitId }, 'Adjacent allies resupplied.', {
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
  });
}

export function handleBattleStartUnload(session: BattleState, cargoUnitId: string): BattleState {
  const transportId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  if (!transportId) return session;
  const config = getTacticalConfig();
  const validCoords = findValidUnloadCoords(session.tactical, transportId, cargoUnitId, config);
  if (validCoords.length === 0) {
    return { ...session, statusMessage: 'No valid adjacent drop tiles for that passenger.' };
  }
  const cargo = session.tactical.units[cargoUnitId];
  const label = cargo ? getUnitChrome(session.themeId, cargo.type).shortName : 'Cargo';
  return {
    ...session,
    selectedUnitId: transportId,
    targetMode: { kind: 'unload', cargoUnitId },
    statusMessage: `Select a highlighted tile to drop ${label}.`,
  };
}

export function handleBattleUnload(
  session: BattleState,
  cargoUnitId: string,
  destination: GridCoord
): BattleState {
  const transportId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  if (!transportId) return session;
  const cargo = session.tactical.units[cargoUnitId];
  const label = cargo ? getUnitChrome(session.themeId, cargo.type).shortName : 'Cargo';
  const next = applyStep(
    session,
    { type: 'UNLOAD_UNIT', transportId, cargoUnitId, destination },
    `${label} deployed.`,
    { cursor: destination, targetMode: null }
  );
  const updatedCarrier = next.tactical.units[transportId];
  const hasMoreCargo = (updatedCarrier?.loadedUnitIds.length ?? 0) > 0;
  return {
    ...next,
    selectedUnitId: hasMoreCargo || next.tactical.pendingAction !== null ? transportId : null,
  };
}

export function handleBattleStartSilo(session: BattleState): BattleState {
  const unitId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  if (!unitId) return session;
  const config = getTacticalConfig();
  if (!canUnitFireSiloAtPosition(session.tactical, unitId, config)) return session;
  return {
    ...session,
    selectedUnitId: unitId,
    targetMode: { kind: 'silo', targetCoord: session.cursor },
    statusMessage: 'Tap target tile for Missile Silo strike, then Confirm Launch.',
  };
}

export function handleBattleConfirmSilo(
  session: BattleState,
  explicitCoord?: GridCoord
): BattleState {
  const unitId = session.tactical.pendingAction?.unitId ?? session.selectedUnitId;
  const targetCoord =
    explicitCoord ?? (session.targetMode?.kind === 'silo' ? session.targetMode.targetCoord : null);
  if (!unitId || !targetCoord) return session;
  return applyStep(
    session,
    { type: 'FIRE_SILO', unitId, targetCoord },
    `Missile Silo detonated at (${targetCoord.x}, ${targetCoord.y})!`,
    { selectedUnitId: null, plannedPath: [], targetMode: null }
  );
}

export function handleBattleProduce(
  session: BattleState,
  factoryId: string,
  unitType: string
): BattleState {
  const label = getUnitChrome(session.themeId, unitType).shortName;
  const next = applyStep(
    session,
    { type: 'PRODUCE_UNIT', factoryId, unitType },
    `Deployed ${label}.`,
    { productionPropertyId: null, selectedUnitId: null, targetMode: null }
  );
  return next;
}

export function handleBattleCloseProduction(session: BattleState): BattleState {
  return { ...session, productionPropertyId: null };
}

export function handleBattleCancel(session: BattleState): BattleState {
  if (session.targetMode !== null) {
    return { ...session, targetMode: null, statusMessage: 'Targeting cancelled.' };
  }
  if (session.productionPropertyId !== null) {
    return { ...session, productionPropertyId: null, statusMessage: 'Production closed.' };
  }
  if (session.tactical.pendingAction !== null) {
    if (!session.tactical.pendingAction.canUndo) {
      return handleBattleWait(session);
    }
    const prevUnitId = session.tactical.pendingAction.unitId;
    const prevPos = session.tactical.pendingAction.from;
    return applyStep(session, { type: 'UNDO_MOVE' }, 'Move undone.', {
      cursor: prevPos,
      selectedUnitId: prevUnitId,
      plannedPath: [prevPos],
      targetMode: null,
    });
  }
  return {
    ...session,
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    statusMessage: 'Selection cleared.',
  };
}

export function handleBattleEndTurn(session: BattleState): BattleState {
  if (session.tactical.winState.isGameOver) return session;
  const config = getTacticalConfig();
  const baseSession = session.tactical.pendingAction !== null ? handleBattleWait(session) : session;
  const ended = step(asTacticalState(baseSession.tactical), { type: 'END_TURN' }, config);
  if (!ended.ok) {
    return { ...baseSession, statusMessage: ended.reason };
  }
  const afterEndTac = asBattleEngineState(ended.nextState);
  const logAfterEnd: readonly BattleCommandRecord[] = [
    ...baseSession.commandLog,
    { type: 'END_TURN' },
  ];

  if (afterEndTac.winState.isGameOver) {
    const winReason = extractVictoryReason(ended.events);
    const winnerLabel = afterEndTac.winState.winner
      ? getPlayerShortLabel(afterEndTac.winState.winner)
      : 'Draw';
    return {
      ...baseSession,
      tactical: afterEndTac,
      commandLog: logAfterEnd,
      selectedUnitId: null,
      plannedPath: [],
      targetMode: null,
      productionPropertyId: null,
      victoryReason: winReason ?? 'Turn Limit',
      statusMessage: `${winnerLabel} wins (${winReason ?? 'Turn Limit'}).`,
    };
  }

  const began = step(ended.nextState, { type: 'BEGIN_TURN' }, config);
  const finalTac = asBattleEngineState(began.nextState);
  const nextLabel = getPlayerShortLabel(finalTac.activePlayerId);
  const eliminated = extractEliminatedPlayer(began.events);
  const winReason = extractVictoryReason(began.events);
  const needsCurtain =
    !finalTac.winState.isGameOver &&
    needsPrivacyCurtainForPlayer(baseSession, finalTac.activePlayerId);
  const fuelLossNote = describeFuelLosses(began.events, afterEndTac.units, baseSession.themeId);

  return {
    ...baseSession,
    aiFsm: buildFsmForController(baseSession.controllers[finalTac.activePlayerId]),
    aiStepAccumulatorSec: 0,
    tactical: finalTac,
    commandLog: began.ok ? [...logAfterEnd, { type: 'BEGIN_TURN' }] : logAfterEnd,
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    productionPropertyId: null,
    privacyCurtainActive: needsCurtain,
    lastEliminatedPlayer: eliminated ?? baseSession.lastEliminatedPlayer,
    victoryReason: winReason ?? baseSession.victoryReason,
    statusMessage: finalTac.winState.isGameOver
      ? `${finalTac.winState.winner ? getPlayerShortLabel(finalTac.winState.winner) : 'Match'} victory!`
      : `Day ${finalTac.turn} · ${nextLabel} turn.${fuelLossNote === null ? '' : ` ${fuelLossNote}`}`,
  };
}

export function handleBattleDismissPrivacyCurtain(session: BattleState): BattleState {
  return { ...session, privacyCurtainActive: false };
}

export function handleBattleSetWeather(session: BattleState, weather: string): BattleState {
  const config = getTacticalConfig();
  const weatherSpec = config.weather[weather];
  if (!weatherSpec) return { ...session, statusMessage: `Unknown weather "${weather}".` };
  return applyStep(
    session,
    { type: 'SET_WEATHER', weather },
    `Weather changed to ${weatherSpec.label}.`
  );
}

export function handleBattleSurrender(session: BattleState): BattleState {
  const active = session.tactical.activePlayerId;
  const label = getPlayerShortLabel(active);
  const surrendered = applyStep(
    session,
    { type: 'SURRENDER', playerId: active },
    `${label} surrendered.`,
    { selectedUnitId: null, plannedPath: [], targetMode: null, productionPropertyId: null }
  );
  if (surrendered.tactical.phase === 'TURN_START' && !surrendered.tactical.winState.isGameOver) {
    return applyStep(
      surrendered,
      { type: 'BEGIN_TURN' },
      `Day ${surrendered.tactical.turn} · ${getPlayerShortLabel(surrendered.tactical.activePlayerId)} turn.`
    );
  }
  return surrendered;
}

export function handleBattleSetTheme(session: BattleState, themeId: BattleThemeId): BattleState {
  return { ...session, themeId, statusMessage: `Display theme updated.` };
}

export function handleBattleNewMatch(
  seed: string,
  options: Partial<BattleMatchOptions>
): BattleState {
  return createInitialBattleSession(seed, options);
}

export function createCustomMapBattleSession(
  seed: string,
  doc: CustomMapDocument,
  options?: Partial<BattleMatchOptions>
): BattleState {
  const config = getTacticalConfig();
  const themeId: BattleThemeId = options?.themeId ?? DEFAULT_THEME_ID;
  const properties = doc.properties.reduce<
    Readonly<Record<string, ReturnType<typeof buildMapProperties>[string]>>
  >(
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

  const initialTac = createTacticalState(
    {
      seed: hashSeed(`${seed}:${doc.id}`),
      playerOrder: doc.playerOrder,
      fogOfWar: options?.fogOfWar ?? false,
      luckEnabled: options?.luckEnabled ?? true,
      weather: options?.weather ?? config.defaultWeather,
      propertyWinTarget:
        options?.propertyWinTarget !== undefined
          ? options.propertyWinTarget
          : doc.defaultPropertyWinTarget,
      maxTurns: options?.maxTurns !== undefined ? options.maxTurns : doc.defaultMaxTurns,
      map: { width: doc.width, height: doc.height, tiles: doc.tiles },
      properties,
      units: {},
      startingFunds: doc.startingFunds,
    },
    config
  );

  const began = step(initialTac, { type: 'BEGIN_TURN' }, config);
  const activeTac = asBattleEngineState(began.nextState);
  const firstLabel = getPlayerShortLabel(activeTac.activePlayerId);
  const controllers = buildDefaultControllers(options?.controllers);
  const firstProp =
    doc.properties.find((p) => p.owner === activeTac.activePlayerId && p.type === 'factory') ??
    doc.properties.find((p) => p.owner === activeTac.activePlayerId) ??
    doc.properties.at(0);
  const cursor = firstProp ? { x: firstProp.x, y: firstProp.y } : { x: 0, y: 0 };

  return {
    mapId: DEFAULT_MAP_ID,
    mapName: doc.name,
    customMap: doc,
    themeId,
    skipPrivacyCurtain: options?.skipPrivacyCurtain ?? false,
    privacyCurtainActive: false,
    controllers,
    aiMemories: buildInitialAiMemories(),
    aiFsm: buildFsmForController(controllers[activeTac.activePlayerId]),
    aiSpeed: 'normal',
    aiStepAccumulatorSec: 0,
    highlightedUnitIds: [],
    tactical: activeTac,
    initialTactical: asBattleEngineState(initialTac),
    commandLog: began.ok ? [{ type: 'BEGIN_TURN' }] : [],
    cursor,
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    productionPropertyId: null,
    unitFacing: {},
    lastCombatEvent: null,
    lastEliminatedPlayer: null,
    victoryReason: null,
    statusMessage: `Day ${activeTac.turn} · ${firstLabel} turn. Tap an owned Factory, Airport, or Port to deploy units.`,
    nextAnimEventId: 1,
    focusRequest: null,
  };
}

export function handleBattleSetHighlights(
  session: BattleState,
  unitIds: readonly string[]
): BattleState {
  return {
    ...session,
    highlightedUnitIds: unitIds,
    statusMessage:
      unitIds.length > 0 ? `Highlighted ${unitIds.length} unit(s).` : 'Cleared unit highlights.',
  };
}

export function handleBattleDebugSetHp(
  session: BattleState,
  unitId: string,
  visualHp: number
): BattleState {
  const unit = session.tactical.units[unitId];
  if (!unit) return { ...session, statusMessage: `Unit "${unitId}" not found.` };
  const config = getTacticalConfig();
  const clamped = Math.max(
    1,
    Math.min(config.rules.hpMax, Math.trunc(visualHp * config.rules.hpVisualDivisor))
  );
  return {
    ...session,
    tactical: {
      ...session.tactical,
      units: {
        ...session.tactical.units,
        [unitId]: { ...unit, hp: clamped },
      },
    },
    statusMessage: `Set ${unitId} HP to ${toVisualHp(clamped, config)}/10.`,
  };
}

export function handleBattleDebugSpawn(
  session: BattleState,
  unitType: string,
  playerId: BattlePlayerId,
  x: number,
  y: number
): BattleState {
  const config = getTacticalConfig();
  const spec = config.units[unitType];
  if (!spec || !inMapBounds(session.tactical, { x, y })) return session;
  if (findOnMapUnitAtCoord(session.tactical, { x, y }) !== null) {
    return { ...session, statusMessage: `Tile (${x}, ${y}) is already occupied.` };
  }
  const id = `dbg-${playerId}-${session.tactical.nextUnitSeq}`;
  const spawned: BattleUnit = {
    id,
    owner: playerId,
    type: unitType,
    hp: config.rules.hpMax,
    ammo: spec.maxAmmo,
    fuel: spec.maxFuel,
    position: { x, y },
    hasActed: false,
    isLoaded: false,
    loadedUnitIds: [],
    isSubmerged: false,
    isStealthed: false,
  };
  const label = getUnitChrome(session.themeId, unitType).shortName;
  return {
    ...session,
    tactical: {
      ...session.tactical,
      units: { ...session.tactical.units, [id]: spawned },
      nextUnitSeq: session.tactical.nextUnitSeq + 1,
    },
    unitFacing: {
      ...session.unitFacing,
      [id]: x >= session.tactical.map.width / 2 ? 'west' : 'east',
    },
    statusMessage: `Spawned ${getPlayerShortLabel(playerId)} ${label} (${id}) at (${x}, ${y}).`,
  };
}

export function handleBattleDebugSetFunds(
  session: BattleState,
  playerId: BattlePlayerId,
  amount: number
): BattleState {
  const clamped = Math.max(0, Math.trunc(amount));
  return {
    ...session,
    tactical: {
      ...session.tactical,
      funds: { ...session.tactical.funds, [playerId]: clamped },
    },
    statusMessage: `Set ${getPlayerShortLabel(playerId)} funds to ${clamped}G.`,
  };
}

export function handleBattleDebugSetFow(session: BattleState, enabled: boolean): BattleState {
  return {
    ...session,
    tactical: { ...session.tactical, fogOfWar: enabled },
    privacyCurtainActive: false,
    statusMessage: `Fog of War ${enabled ? 'enabled' : 'disabled'}.`,
  };
}

export function exportBattleReplayJson(session: BattleState): string {
  const config = getTacticalConfig();
  return serializeReplay(
    asTacticalState(session.initialTactical),
    session.commandLog.map(toTacticalCommand),
    config
  );
}

export function computeBattleStateHash(session: BattleState): string {
  return hashState(asTacticalState(session.tactical));
}
