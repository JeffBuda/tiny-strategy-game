/**
 * IndexedDB persistence + JSON save export/import with schema migration hook
 * and SHA-256 verified tactical state serialization.
 * Isolated from Service Worker caches so Force UI Update never loses saves.
 */
import type { BattleState } from '@/engine/battle.types';
import { SAVE_SCHEMA_VERSION } from '@/engine/constants';
import { createInitialGameState } from '@/engine/gameStateMachine';
import type { GamePhase, GameState } from '@/engine/gameStateMachine.types';
import { parseCustomMapJson } from '@/engine/mapEditor/index';
import {
  DEFAULT_MAP_ID,
  DEFAULT_THEME_ID,
  getBattleMapDefinition,
  getTacticalConfig,
  isBattleMapId,
  isBattleThemeId,
} from '@/engine/tacticsCatalog';
import { asBattleEngineState, asTacticalState } from '@/engine/tacticsSessionHelpers';
import { deserializeGameState, serializeGameState } from '@/engine/tactics/index';
import {
  createInitialTutorialProgress,
  getTutorialMission,
  isTutorialMissionId,
  type TutorialMissionId,
  type TutorialProgressState,
} from '@/engine/tutorials/index';
import { APP_CONFIG } from '@/lib/appConfig';
import { isRecord } from '@/lib/records';
import { withStorageNamespace } from '@/lib/storageNamespace';

const DB_NAME = withStorageNamespace(APP_CONFIG.dbName);
const STORE_NAME = 'gameState';
const KEY = 'current_run';
const VERSION = 1;

const PHASE_SET: Readonly<Record<GamePhase, true>> = {
  BATTLE: true,
  HELLO: true,
  PLAYGROUND: true,
  MINIGAME: true,
};

function isValidPhase(value: unknown): value is GamePhase {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PHASE_SET, value);
}

export interface PersistedRun {
  readonly state: GameState;
  readonly lastTimestampMs: number;
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readCompletedCount(raw: Readonly<Record<string, unknown>>): number {
  if (!isRecord(raw.minigames) || !isFiniteNum(raw.minigames.completedCount)) return 0;
  return Math.max(0, Math.trunc(raw.minigames.completedCount));
}

function readTutorialProgress(raw: Readonly<Record<string, unknown>>): TutorialProgressState {
  const base = createInitialTutorialProgress();
  if (!isRecord(raw.tutorial)) return base;
  const rawCompleted = Array.isArray(raw.tutorial.completedMissionIds)
    ? raw.tutorial.completedMissionIds.filter(
        (item): item is TutorialMissionId => typeof item === 'string' && isTutorialMissionId(item)
      )
    : [];
  const completedMissionIds = Array.from(new Set(rawCompleted));
  const welcomeDismissed =
    typeof raw.tutorial.welcomeDismissed === 'boolean' ? raw.tutorial.welcomeDismissed : false;
  const activeMissionId =
    raw.schemaVersion === SAVE_SCHEMA_VERSION &&
    typeof raw.tutorial.activeMissionId === 'string' &&
    isTutorialMissionId(raw.tutorial.activeMissionId)
      ? raw.tutorial.activeMissionId
      : null;
  const seenPopupIds =
    activeMissionId && Array.isArray(raw.tutorial.seenPopupIds)
      ? raw.tutorial.seenPopupIds.filter((s): s is string => typeof s === 'string')
      : [];
  return {
    completedMissionIds,
    welcomeDismissed,
    activeMissionId,
    briefingOpen: false,
    seenPopupIds,
    activePopupId: null,
  };
}

function restoreBattleSession(
  raw: Readonly<Record<string, unknown>>,
  fallback: BattleState,
  activeTutorialId: TutorialMissionId | null
): BattleState {
  if (raw.schemaVersion !== SAVE_SCHEMA_VERSION) return fallback;
  const envelope = typeof raw.tacticalEnvelope === 'string' ? raw.tacticalEnvelope : null;
  if (!envelope) return fallback;

  const config = getTacticalConfig();
  const parsed = deserializeGameState(envelope, config);
  if (!parsed.ok) return fallback;

  const rawBattle = isRecord(raw.battle) ? raw.battle : null;
  const mapId =
    rawBattle && typeof rawBattle.mapId === 'string' && isBattleMapId(rawBattle.mapId)
      ? rawBattle.mapId
      : DEFAULT_MAP_ID;
  const themeId =
    rawBattle && typeof rawBattle.themeId === 'string' && isBattleThemeId(rawBattle.themeId)
      ? rawBattle.themeId
      : DEFAULT_THEME_ID;
  const mapDef = getBattleMapDefinition(mapId);
  const tutorialMission = activeTutorialId ? getTutorialMission(activeTutorialId) : null;
  const restoredCustomMap =
    !tutorialMission && rawBattle && isRecord(rawBattle.customMap)
      ? (() => {
          const parsedMap = parseCustomMapJson(JSON.stringify(rawBattle.customMap), config);
          return parsedMap.ok ? parsedMap.map : null;
        })()
      : null;
  const mapName = tutorialMission
    ? `Mission ${tutorialMission.order}: ${tutorialMission.title}`
    : restoredCustomMap
      ? restoredCustomMap.name
      : mapDef.name;

  return {
    ...fallback,
    mapId,
    mapName,
    customMap: restoredCustomMap,
    themeId,
    skipPrivacyCurtain:
      rawBattle && typeof rawBattle.skipPrivacyCurtain === 'boolean'
        ? rawBattle.skipPrivacyCurtain
        : fallback.skipPrivacyCurtain,
    privacyCurtainActive: false,
    tactical: asBattleEngineState(parsed.state),
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    productionPropertyId: null,
    lastCombatEvent: null,
    statusMessage: `Restored ${mapName} (Day ${parsed.state.turn}).`,
  };
}

export function validateAndMigrateState(raw: unknown): GameState | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.seed !== 'string' || !raw.seed.trim()) return null;
  if (!isFiniteNum(raw.rngState) || !isValidPhase(raw.gamePhase)) return null;
  if (!isFiniteNum(raw.counter) || !isFiniteNum(raw.elapsedSeconds)) return null;

  const base = createInitialGameState(raw.seed);
  const greeting =
    typeof raw.greeting === 'string' && raw.greeting.trim() ? raw.greeting.trim() : base.greeting;
  const lastRoll = isFiniteNum(raw.lastRoll) ? raw.lastRoll : null;
  const debugCommandsRun = isFiniteNum(raw.debugCommandsRun)
    ? Math.max(0, Math.trunc(raw.debugCommandsRun))
    : 0;

  const tutorial = readTutorialProgress(raw);
  return {
    ...base,
    schemaVersion: SAVE_SCHEMA_VERSION,
    seed: raw.seed.trim(),
    rngState: raw.rngState >>> 0,
    gamePhase: raw.gamePhase === 'MINIGAME' ? 'HELLO' : raw.gamePhase,
    greeting,
    counter: Math.trunc(raw.counter),
    elapsedSeconds: Math.max(0, raw.elapsedSeconds),
    lastRoll,
    debugCommandsRun,
    minigames: {
      active: null,
      lastOutcome: null,
      completedCount: readCompletedCount(raw),
    },
    battle: restoreBattleSession(raw, base.battle, tutorial.activeMissionId),
    tutorial,
  };
}

function buildPersistedStateRecord(state: GameState): Readonly<Record<string, unknown>> {
  return {
    ...state,
    tacticalEnvelope: serializeGameState(asTacticalState(state.battle.tactical)),
  };
}

export function serializeSave(state: GameState, lastTimestampMs = Date.now()): string {
  return JSON.stringify({ state: buildPersistedStateRecord(state), lastTimestampMs }, null, 2);
}

export function parseSaveJson(json: string): PersistedRun | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!isRecord(parsed)) return null;
    const candidate = isRecord(parsed.state) ? parsed.state : parsed;
    const state = validateAndMigrateState(candidate);
    if (!state) return null;
    const lastTimestampMs =
      typeof parsed.lastTimestampMs === 'number' && Number.isFinite(parsed.lastTimestampMs)
        ? parsed.lastTimestampMs
        : Date.now();
    return { state, lastTimestampMs };
  } catch {
    return null;
  }
}

function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && Boolean(indexedDB);
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!isIndexedDBAvailable()) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    request.onblocked = () => resolve(null);
  });
}

export function persistRun(state: GameState, lastTimestampMs = Date.now()): Promise<boolean> {
  return openDatabase().then((db) => {
    if (!db) return false;
    const record = buildPersistedStateRecord(state);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.put({ state: record, lastTimestampMs }, KEY);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB put failed'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    });
  });
}

export function loadSavedRun(): Promise<PersistedRun | null> {
  return openDatabase().then((db) => {
    if (!db) return null;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.get(KEY);
      request.onsuccess = () => {
        const raw: unknown = request.result;
        if (!isRecord(raw)) {
          resolve(null);
          return;
        }
        const state = validateAndMigrateState(raw.state);
        if (!state) {
          resolve(null);
          return;
        }
        const lastTimestampMs =
          typeof raw.lastTimestampMs === 'number' && Number.isFinite(raw.lastTimestampMs)
            ? raw.lastTimestampMs
            : Date.now();
        resolve({ state, lastTimestampMs });
      };
      request.onerror = () => reject(request.error ?? new Error('IndexedDB get failed'));
      tx.oncomplete = () => db.close();
    });
  });
}
