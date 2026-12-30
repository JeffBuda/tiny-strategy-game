/**
 * Pure Fog-of-War memory maintenance & orchestrator helper for AI FSMs.
 */
import type { Coordinates, FogOfWarPlayerView, PlayerId } from '../tactics/index';
import type { AiMemoryPort, AiMemorySnapshot, AiRememberedEnemy } from './types';

export function createEmptyAiMemory(ownerPlayerId: PlayerId): AiMemorySnapshot {
  return {
    ownerPlayerId,
    lastObservedTurn: 0,
    lastSeenEnemies: {},
    contestedPropertyIds: [],
    ambushCoords: [],
  };
}

function isTileVisible(view: FogOfWarPlayerView, coord: Coordinates): boolean {
  return view.visibilityMap[coord.y]?.[coord.x] ?? false;
}

function isSameCoord(a: Coordinates, b: Coordinates): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Pure memory update from a sanitized Fog-of-War observation:
 * 1. Records every currently visible enemy unit (type, owner, position, HP, turn).
 * 2. Retains unseen enemies remembered within `memoryHorizonTurns` UNLESS their last known tile
 *    is currently visible and empty (proving the enemy moved or was destroyed).
 * 3. Tracks contested properties (unowned or partially captured).
 */
export function mergeObservationIntoMemory(
  previous: AiMemorySnapshot,
  view: FogOfWarPlayerView,
  memoryHorizonTurns: number
): AiMemorySnapshot {
  const visibleEnemies = Object.values(view.visibleUnits).filter(
    (u): u is NonNullable<typeof u> =>
      u !== undefined && !u.isLoaded && u.owner !== view.viewerPlayerId
  );
  const visibleEnemyIds = new Set(visibleEnemies.map((u) => u.id));

  const retained = Object.entries(previous.lastSeenEnemies).reduce<
    Readonly<Record<string, AiRememberedEnemy | undefined>>
  >((acc, [id, remembered]) => {
    if (!remembered) return acc;
    if (visibleEnemyIds.has(id)) return acc;
    if (view.turn - remembered.lastSeenTurn > memoryHorizonTurns) return acc;
    if (view.eliminatedPlayers.includes(remembered.owner)) return acc;
    // If we currently see that tile and this enemy is no longer there, invalidate stale sighting
    if (isTileVisible(view, remembered.lastPos)) return acc;
    return { ...acc, [id]: remembered };
  }, {});

  const updatedSightings = visibleEnemies.reduce<
    Readonly<Record<string, AiRememberedEnemy | undefined>>
  >(
    (acc, enemy) => ({
      ...acc,
      [enemy.id]: {
        unitId: enemy.id,
        type: enemy.type,
        owner: enemy.owner,
        lastPos: enemy.position,
        lastHp: enemy.hp,
        lastSeenTurn: view.turn,
      },
    }),
    retained
  );

  const contestedPropertyIds = Object.values(view.properties)
    .filter(
      (p): p is NonNullable<typeof p> =>
        p !== undefined && p.owner !== view.viewerPlayerId && p.capturePoints < 20
    )
    .map((p) => p.id)
    .toSorted((a, b) => a.localeCompare(b));

  return {
    ownerPlayerId: view.viewerPlayerId,
    lastObservedTurn: view.turn,
    lastSeenEnemies: updatedSightings,
    contestedPropertyIds,
    ambushCoords: previous.ambushCoords,
  };
}

export function recordAmbushMemory(
  previous: AiMemorySnapshot,
  coord: Coordinates
): AiMemorySnapshot {
  if (previous.ambushCoords.some((c) => isSameCoord(c, coord))) return previous;
  return {
    ...previous,
    ambushCoords: [...previous.ambushCoords.slice(-7), coord],
  };
}

/**
 * Create a pure functional `AiMemoryPort` backed by an immutable snapshot.
 * External imperative orchestrators (servers, React refs, tests) may instead supply
 * their own `{ getMemory, setMemory }` backed by any persistent store.
 */
export function createReadOnlyMemoryPort(snapshot: AiMemorySnapshot): AiMemoryPort {
  return {
    getMemory: () => snapshot,
    setMemory: () => undefined,
  };
}
