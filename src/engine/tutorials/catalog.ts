/**
 * Pure config-driven Tutorial Campaign & Field Manual catalog.
 * Loads all 7 graduated tutorial mission JSON files and config/help.json with zero casts.
 */
import helpJson from '../../../config/help.json' with { type: 'json' };
import mission01Json from '../../../config/tutorials/mission-01-boots-and-steel.json' with { type: 'json' };
import mission02Json from '../../../config/tutorials/mission-02-high-ground.json' with { type: 'json' };
import mission03Json from '../../../config/tutorials/mission-03-supply-and-armor.json' with { type: 'json' };
import mission04Json from '../../../config/tutorials/mission-04-sky-shield-silos.json' with { type: 'json' };
import mission05Json from '../../../config/tutorials/mission-05-air-superiority.json' with { type: 'json' };
import mission06Json from '../../../config/tutorials/mission-06-amphibious-assault.json' with { type: 'json' };
import mission07Json from '../../../config/tutorials/mission-07-combined-arms.json' with { type: 'json' };
import { isAiDifficultyId, isAiStrategyId } from '../ai/index';
import type {
  BattleAiDifficultyId,
  BattleAiStrategyId,
  BattleCommandRecord,
  BattlePlayerId,
  BattleState,
  BattleThemeId,
} from '../battle.types';
import { DEFAULT_MAP_ID, getTacticalConfig } from '../tacticsCatalog';
import {
  buildDefaultControllers,
  buildFsmForController,
  buildInitialAiMemories,
} from '../tacticsSessionAi';
import { asBattleEngineState } from '../tacticsSessionHelpers';
import {
  createTacticalState,
  step,
  type TacticalGameConfig,
  type TacticalProperty,
  type TacticalUnit,
} from '../tactics/index';
import { evaluateTutorialObjectives } from './evaluator';
import type {
  HelpTopicDef,
  TutorialMissionDef,
  TutorialMissionId,
  TutorialObjectiveDef,
  TutorialObjectiveRule,
  TutorialPopupDef,
  TutorialPopupTrigger,
  TutorialProgressState,
} from './tutorial.types';

const VALID_PLAYERS: Readonly<Record<string, BattlePlayerId | undefined>> = {
  p1: 'p1',
  p2: 'p2',
  p3: 'p3',
  p4: 'p4',
};

const VALID_COMMAND_TYPES: Readonly<Record<string, BattleCommandRecord['type'] | undefined>> = {
  BEGIN_TURN: 'BEGIN_TURN',
  END_TURN: 'END_TURN',
  PRODUCE_UNIT: 'PRODUCE_UNIT',
  MOVE_UNIT: 'MOVE_UNIT',
  UNDO_MOVE: 'UNDO_MOVE',
  WAIT_UNIT: 'WAIT_UNIT',
  ATTACK_UNIT: 'ATTACK_UNIT',
  CAPTURE_PROPERTY: 'CAPTURE_PROPERTY',
  SUPPLY_ADJACENT: 'SUPPLY_ADJACENT',
  LOAD_UNIT: 'LOAD_UNIT',
  UNLOAD_UNIT: 'UNLOAD_UNIT',
  JOIN_UNITS: 'JOIN_UNITS',
  SUBMERGE_UNIT: 'SUBMERGE_UNIT',
  SURFACE_UNIT: 'SURFACE_UNIT',
  ENABLE_STEALTH: 'ENABLE_STEALTH',
  DISABLE_STEALTH: 'DISABLE_STEALTH',
  SET_WEATHER: 'SET_WEATHER',
  FIRE_SILO: 'FIRE_SILO',
  SURRENDER: 'SURRENDER',
};

function toPlayerId(raw: string): BattlePlayerId {
  return VALID_PLAYERS[raw] ?? 'p1';
}

function toNullablePlayerId(raw: string | null): BattlePlayerId | null {
  return raw === null ? null : toPlayerId(raw);
}

function toCommandType(raw: string): BattleCommandRecord['type'] {
  return VALID_COMMAND_TYPES[raw] ?? 'WAIT_UNIT';
}

interface RawObjectiveRule {
  readonly kind: string;
  readonly commandType?: string;
  readonly commandTypes?: readonly string[];
  readonly count?: number;
  readonly terrainType?: string;
}

interface RawPopupTrigger {
  readonly kind: string;
  readonly unitType?: string;
  readonly terrainType?: string;
  readonly commandType?: string;
  readonly turn?: number;
}

interface RawTutorialMission {
  readonly id: string;
  readonly order: number;
  readonly title: string;
  readonly subtitle: string;
  readonly briefing: string;
  readonly tips: readonly string[];
  readonly introducedUnits: readonly string[];
  readonly introducedTerrains: readonly string[];
  readonly fogOfWar: boolean;
  readonly luckEnabled: boolean;
  readonly weather: string;
  readonly maxTurns: number | null;
  readonly propertyWinTarget: number | null;
  readonly aiStrategy: string;
  readonly aiDifficulty: string;
  readonly playerOrder: readonly string[];
  readonly startingFunds: Readonly<Record<string, number | undefined>>;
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
    readonly hp?: number;
    readonly fuel?: number;
    readonly ammo?: number;
    readonly isLoaded?: boolean;
    readonly loadedUnitIds?: readonly string[];
  }[];
  readonly objectives: readonly {
    readonly id: string;
    readonly label: string;
    readonly hint: string;
    readonly highlightUnitIds: readonly string[];
    readonly rule: RawObjectiveRule;
  }[];
  readonly contextualPopups: readonly {
    readonly id: string;
    readonly trigger: RawPopupTrigger;
    readonly title: string;
    readonly body: string;
    readonly focusUnitType?: string;
    readonly focusTerrainType?: string;
  }[];
}

function normalizeRule(raw: RawObjectiveRule): TutorialObjectiveRule {
  if (raw.kind === 'command_used') {
    return { kind: 'command_used', commandType: toCommandType(raw.commandType ?? 'WAIT_UNIT') };
  }
  if (raw.kind === 'command_used_any') {
    return {
      kind: 'command_used_any',
      commandTypes: (raw.commandTypes ?? []).map(toCommandType),
    };
  }
  if (raw.kind === 'enemy_destroyed') {
    return { kind: 'enemy_destroyed', count: raw.count ?? 1 };
  }
  if (raw.kind === 'unit_on_terrain') {
    return { kind: 'unit_on_terrain', terrainType: raw.terrainType ?? 'plain' };
  }
  if (raw.kind === 'capture_count') {
    return { kind: 'capture_count', count: raw.count ?? 1 };
  }
  return { kind: 'win_match' };
}

function normalizeTrigger(raw: RawPopupTrigger): TutorialPopupTrigger {
  if (raw.kind === 'unit_selected') {
    return { kind: 'unit_selected', unitType: raw.unitType ?? 'infantry_squad' };
  }
  if (raw.kind === 'terrain_selected') {
    return { kind: 'terrain_selected', terrainType: raw.terrainType ?? 'plain' };
  }
  if (raw.kind === 'command_completed') {
    return {
      kind: 'command_completed',
      commandType: toCommandType(raw.commandType ?? 'WAIT_UNIT'),
    };
  }
  return { kind: 'turn_reached', turn: raw.turn ?? 1 };
}

function normalizeMission(id: TutorialMissionId, raw: RawTutorialMission): TutorialMissionDef {
  const aiStrategy: BattleAiStrategyId = isAiStrategyId(raw.aiStrategy)
    ? raw.aiStrategy
    : 'balanced';
  const aiDifficulty: BattleAiDifficultyId = isAiDifficultyId(raw.aiDifficulty)
    ? raw.aiDifficulty
    : 'recruit';
  const funds = Object.entries(raw.startingFunds).reduce<
    Readonly<Partial<Record<BattlePlayerId, number>>>
  >((acc, [k, v]) => {
    const pid = VALID_PLAYERS[k];
    if (!pid || typeof v !== 'number') return acc;
    return { ...acc, [pid]: v };
  }, {});

  const objectives: readonly TutorialObjectiveDef[] = raw.objectives.map((o) => ({
    id: o.id,
    label: o.label,
    hint: o.hint,
    highlightUnitIds: o.highlightUnitIds,
    rule: normalizeRule(o.rule),
  }));

  const contextualPopups: readonly TutorialPopupDef[] = raw.contextualPopups.map((p) => ({
    id: p.id,
    trigger: normalizeTrigger(p.trigger),
    title: p.title,
    body: p.body,
    ...(p.focusUnitType !== undefined ? { focusUnitType: p.focusUnitType } : {}),
    ...(p.focusTerrainType !== undefined ? { focusTerrainType: p.focusTerrainType } : {}),
  }));

  return {
    id,
    order: raw.order,
    title: raw.title,
    subtitle: raw.subtitle,
    briefing: raw.briefing,
    tips: raw.tips,
    introducedUnits: raw.introducedUnits,
    introducedTerrains: raw.introducedTerrains,
    fogOfWar: raw.fogOfWar,
    luckEnabled: raw.luckEnabled,
    weather: raw.weather,
    maxTurns: raw.maxTurns,
    propertyWinTarget: raw.propertyWinTarget,
    aiStrategy,
    aiDifficulty,
    playerOrder: raw.playerOrder.map(toPlayerId),
    startingFunds: funds,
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
      ...(u.hp !== undefined ? { hp: u.hp } : {}),
      ...(u.fuel !== undefined ? { fuel: u.fuel } : {}),
      ...(u.ammo !== undefined ? { ammo: u.ammo } : {}),
      ...(u.isLoaded !== undefined ? { isLoaded: u.isLoaded } : {}),
      ...(u.loadedUnitIds !== undefined ? { loadedUnitIds: u.loadedUnitIds } : {}),
    })),
    objectives,
    contextualPopups,
  };
}

const MISSION_MAP: Readonly<Record<TutorialMissionId, TutorialMissionDef>> = {
  'mission-01-boots-and-steel': normalizeMission('mission-01-boots-and-steel', mission01Json),
  'mission-02-high-ground': normalizeMission('mission-02-high-ground', mission02Json),
  'mission-03-supply-and-armor': normalizeMission('mission-03-supply-and-armor', mission03Json),
  'mission-04-sky-shield-silos': normalizeMission('mission-04-sky-shield-silos', mission04Json),
  'mission-05-air-superiority': normalizeMission('mission-05-air-superiority', mission05Json),
  'mission-06-amphibious-assault': normalizeMission('mission-06-amphibious-assault', mission06Json),
  'mission-07-combined-arms': normalizeMission('mission-07-combined-arms', mission07Json),
};

export const TUTORIAL_MISSION_IDS: readonly TutorialMissionId[] = [
  'mission-01-boots-and-steel',
  'mission-02-high-ground',
  'mission-03-supply-and-armor',
  'mission-04-sky-shield-silos',
  'mission-05-air-superiority',
  'mission-06-amphibious-assault',
  'mission-07-combined-arms',
];

export const TUTORIAL_MISSIONS: readonly TutorialMissionDef[] = TUTORIAL_MISSION_IDS.map(
  (id) => MISSION_MAP[id]
);

export const HELP_TOPICS: readonly HelpTopicDef[] = helpJson.topics;

export function isTutorialMissionId(value: string): value is TutorialMissionId {
  return Object.prototype.hasOwnProperty.call(MISSION_MAP, value);
}

export function getTutorialMission(id: TutorialMissionId): TutorialMissionDef {
  return MISSION_MAP[id];
}

export function getNextTutorialMissionId(id: TutorialMissionId): TutorialMissionId | null {
  const idx = TUTORIAL_MISSION_IDS.indexOf(id);
  if (idx < 0 || idx + 1 >= TUTORIAL_MISSION_IDS.length) return null;
  return TUTORIAL_MISSION_IDS.at(idx + 1) ?? null;
}

export function getTutorialMissionByOrder(order: number): TutorialMissionDef | null {
  return TUTORIAL_MISSIONS.find((m) => m.order === order) ?? null;
}

export function createInitialTutorialProgress(): TutorialProgressState {
  return {
    completedMissionIds: [],
    welcomeDismissed: false,
    activeMissionId: null,
    briefingOpen: false,
    seenPopupIds: [],
    activePopupId: null,
  };
}

function buildTutorialProperties(
  mission: TutorialMissionDef,
  config: TacticalGameConfig
): Readonly<Record<string, TacticalProperty | undefined>> {
  return mission.properties.reduce<Readonly<Record<string, TacticalProperty | undefined>>>(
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

function buildTutorialUnits(
  mission: TutorialMissionDef,
  config: TacticalGameConfig
): Readonly<Record<string, TacticalUnit | undefined>> {
  return mission.units.reduce<Readonly<Record<string, TacticalUnit | undefined>>>(
    (acc, placement) => {
      const spec = config.units[placement.type];
      if (!spec) return acc;
      return {
        ...acc,
        [placement.id]: {
          id: placement.id,
          owner: placement.owner,
          type: placement.type,
          hp: placement.hp ?? config.rules.hpMax,
          ammo: placement.ammo ?? spec.maxAmmo,
          fuel: placement.fuel ?? spec.maxFuel,
          position: { x: placement.x, y: placement.y },
          hasActed: false,
          isLoaded: placement.isLoaded ?? false,
          loadedUnitIds: placement.loadedUnitIds ?? [],
          isSubmerged: false,
          isStealthed: false,
        },
      };
    },
    {}
  );
}

/**
 * Construct a deterministic, ready-to-play `BattleState` for a tutorial mission.
 * Applies initial objective unit highlights (golden sheen/spark FX) immediately.
 */
export function createTutorialBattleSession(
  missionId: TutorialMissionId,
  themeId: BattleThemeId
): BattleState {
  const mission = getTutorialMission(missionId);
  const config = getTacticalConfig();
  const rawInitial = createTacticalState(
    {
      seed: 1000 + mission.order * 137,
      playerOrder: mission.playerOrder,
      fogOfWar: mission.fogOfWar,
      luckEnabled: mission.luckEnabled,
      weather: mission.weather,
      propertyWinTarget: mission.propertyWinTarget,
      maxTurns: mission.maxTurns,
      startingFunds: mission.startingFunds,
      map: {
        width: mission.width,
        height: mission.height,
        tiles: mission.tiles,
      },
      properties: buildTutorialProperties(mission, config),
      units: buildTutorialUnits(mission, config),
    },
    config
  );

  const started = step(rawInitial, { type: 'BEGIN_TURN' }, config);
  const initialTac = asBattleEngineState(rawInitial);
  const liveTac = asBattleEngineState(started.nextState);
  const controllers = buildDefaultControllers({
    p1: { kind: 'human' },
    p2: { kind: 'ai', strategy: mission.aiStrategy, difficulty: mission.aiDifficulty },
  });
  const halfX = mission.width / 2;
  const unitFacing = mission.units.reduce<Readonly<Record<string, 'east' | 'west' | undefined>>>(
    (acc, u) => ({
      ...acc,
      [u.id]: u.x >= halfX ? 'west' : 'east',
    }),
    {}
  );
  const firstUnit = mission.units.find((u) => u.owner === 'p1' && !u.isLoaded);
  const cursor = firstUnit ? { x: firstUnit.x, y: firstUnit.y } : { x: 0, y: 0 };

  const baseBattle: BattleState = {
    mapId: DEFAULT_MAP_ID,
    mapName: `Mission ${mission.order}: ${mission.title}`,
    customMap: null,
    themeId,
    skipPrivacyCurtain: true,
    privacyCurtainActive: false,
    controllers,
    aiMemories: buildInitialAiMemories(),
    aiFsm: buildFsmForController(controllers[liveTac.activePlayerId]),
    aiSpeed: 'normal',
    aiStepAccumulatorSec: 0,
    highlightedUnitIds: [],
    tactical: liveTac,
    initialTactical: initialTac,
    commandLog: [{ type: 'BEGIN_TURN' }],
    cursor,
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    productionPropertyId: null,
    unitFacing,
    lastCombatEvent: null,
    lastEliminatedPlayer: null,
    victoryReason: null,
    statusMessage: `Mission ${mission.order}: ${mission.title} — ${mission.objectives[0]?.hint ?? mission.subtitle}`,
    nextAnimEventId: 1,
    focusRequest: null,
  };

  const evaluation = evaluateTutorialObjectives(mission, baseBattle);
  return {
    ...baseBattle,
    highlightedUnitIds: evaluation.activeHighlightUnitIds,
  };
}
