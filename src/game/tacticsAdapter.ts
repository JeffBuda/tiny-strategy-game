/**
 * UI-safe composition adapter sitting in `src/game/` so React hooks & components
 * never runtime-import `src/engine/tactics/index.ts` directly.
 */
import { loadAiConfig } from '@/engine/ai/index';
import {
  applyEditorToolAt,
  clearEditorMap,
  cloneBuiltinMapToCustom,
  createMapEditorSession,
  createStarterCustomMap,
  loadMapEditorConfig,
  parseCustomMapJson,
  redoEditor,
  resizeEditorMap,
  serializeCustomMapJson,
  setEditorOwner,
  setEditorSymmetry,
  setEditorTerrain,
  setEditorTool,
  undoEditor,
  updateEditorMeta,
  validateCustomMap,
  type CustomMapDocument,
  type EditorPropertyOwner,
  type EditorSymmetry,
  type EditorTool,
  type MapEditorConfig,
  type MapEditorSession,
  type MapValidationResult,
} from '@/engine/mapEditor/index';
import type {
  BattleAiSpeed,
  BattlePlayerController,
  BattlePlayerId,
  BattleState,
  BattleThemeId,
  GridCoord,
} from '@/engine/battle.types';
import {
  BATTLE_MAP_SUMMARIES,
  BATTLE_THEME_SUMMARIES,
  getFactionAtlasKey,
  getPlayerShortLabel,
  getTacticalConfig,
  getTerrainLabel,
  getUnitChrome,
  type BattleMapSummary,
  type BattleThemeSummary,
} from '@/engine/tacticsCatalog';
import { exportBattleReplayJson } from '@/engine/tacticsSession';
import {
  asTacticalState,
  canUnitCaptureAtPosition,
  canUnitFireSiloAtPosition,
  canUnitSupplyAtPosition,
  computeSiloBlastCoords,
  computeVisibilityGridForActivePlayer,
  countNestedCargo,
  extendUnitDragPath,
  findAttackableEnemies,
  findIndirectFireZone,
  findLoadAndJoinCoords,
  findNextReadyUnit,
  findPrevAssignedUnit,
  findPropertyAtCoord,
  findUnitReachableTiles,
  findValidUnloadCoords,
  findVisibleUnitAtCoord,
  getProducibleUnitsForProperty,
  getTerrainAtCoord,
  toVisualHp,
} from '@/engine/tacticsSessionHelpers';
import { computePlayerScore, previewCombat, type TacticalGameConfig } from '@/engine/tactics/index';
import {
  getAmmoStatus,
  getFuelStatus,
  type AmmoStatus,
  type FuelStatus,
} from '@/engine/unitSupplyStatus';
import type { LockedTargetForecast } from '@/lib/renderer/renderBattleCanvas';

export interface ProductionOptionView {
  readonly unitType: string;
  readonly name: string;
  readonly shortName: string;
  readonly cost: number;
  readonly move: number;
  readonly primaryWeapon: string | null;
  readonly notes: string;
  readonly affordable: boolean;
}

export interface CargoPassengerView {
  readonly unitId: string;
  readonly unitType: string;
  readonly shortName: string;
  readonly visualHp: number;
  readonly nestedCount: number;
  readonly canUnloadNow: boolean;
  readonly selectedForUnload: boolean;
}

export interface PlayerScoreView {
  readonly playerId: BattlePlayerId;
  readonly label: string;
  readonly score: number;
  readonly eliminated: boolean;
}

export interface WeatherOptionView {
  readonly id: string;
  readonly label: string;
}

export interface ControllerPresetOption {
  readonly value: string;
  readonly label: string;
  readonly controller: BattlePlayerController;
}

export interface PlayerSlotView {
  readonly playerId: BattlePlayerId;
  readonly label: string;
  readonly controller: BattlePlayerController;
}

export interface BattleUnitListItemView {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly shortName: string;
  readonly owner: BattlePlayerId;
  readonly ownerLabel: string;
  readonly factionKey: 'crimson' | 'cobalt' | 'amber' | 'emerald' | 'neutral';
  readonly position: GridCoord;
  readonly visualHp: number;
  readonly fuel: number;
  readonly maxFuel: number;
  readonly ammo: number;
  readonly maxAmmo: number;
  readonly fuelStatus: FuelStatus;
  readonly ammoStatus: AmmoStatus;
  readonly hasActed: boolean;
  readonly isLoaded: boolean;
  readonly isSubmerged: boolean;
  readonly isStealthed: boolean;
  readonly cargoCount: number;
  readonly isSelected: boolean;
  readonly isActivePlayerUnit: boolean;
}

export type BattleLogCategory = 'turn' | 'combat' | 'capture' | 'production' | 'move' | 'utility';

export interface BattleLogEntryView {
  readonly id: number;
  readonly turn: number;
  readonly actorLabel: string;
  readonly category: BattleLogCategory;
  readonly text: string;
}

export interface UnitFocusTargetView {
  readonly id: string;
  readonly position: GridCoord;
  readonly shortName: string;
}

export interface BattleDerivedView {
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly activePlayerId: BattlePlayerId;
  readonly activeFactionLabel: string;
  readonly activeFactionKey: 'crimson' | 'cobalt' | 'amber' | 'emerald' | 'neutral';
  readonly activeFunds: number;
  readonly activeIncome: number;
  readonly activeUnitCount: number;
  readonly activeReadyUnitCount: number;
  readonly activePropertyCount: number;
  readonly isActivePlayerAi: boolean;
  readonly activeControllerLabel: string;
  readonly aiSpeed: BattleAiSpeed;
  readonly controllerPresets: readonly ControllerPresetOption[];
  readonly playerSlots: readonly PlayerSlotView[];
  readonly weatherLabel: string;
  readonly weatherOptions: readonly WeatherOptionView[];
  readonly mapSummaries: readonly BattleMapSummary[];
  readonly themeSummaries: readonly BattleThemeSummary[];
  readonly cursorTerrainId: string;
  readonly cursorTerrainLabel: string;
  readonly cursorDefenseStars: number;
  readonly cursorCapturable: boolean;
  readonly cursorCapturePoints: number | null;
  readonly cursorCaptureMax: number;
  readonly selectedUnit: {
    readonly id: string;
    readonly type: string;
    readonly shortName: string;
    readonly owner: BattlePlayerId;
    readonly position: GridCoord;
    readonly isSubmerged: boolean;
    readonly isStealthed: boolean;
    readonly hasActed: boolean;
  } | null;
  readonly inspectedUnit: {
    readonly id: string;
    readonly type: string;
    readonly name: string;
    readonly shortName: string;
    readonly ownerLabel: string;
    readonly visualHp: number;
    readonly fuel: number;
    readonly maxFuel: number;
    readonly ammo: number;
    readonly maxAmmo: number;
    readonly fuelStatus: FuelStatus;
    readonly ammoStatus: AmmoStatus;
    readonly hasActed: boolean;
    readonly isSubmerged: boolean;
    readonly isStealthed: boolean;
  } | null;
  readonly reachableCoords: readonly GridCoord[];
  readonly loadJoinCoords: readonly GridCoord[];
  readonly unloadCoords: readonly GridCoord[];
  readonly attackZoneCoords: readonly GridCoord[];
  readonly attackRangeCoords: readonly GridCoord[];
  readonly siloBlastCoords: readonly GridCoord[];
  readonly visibilityGrid: readonly (readonly boolean[])[] | null;
  readonly lockedForecast: LockedTargetForecast | null;
  readonly canFire: boolean;
  readonly canCapture: boolean;
  readonly canSubmergeToggle: boolean;
  readonly canStealthToggle: boolean;
  readonly canSupply: boolean;
  readonly canFireSilo: boolean;
  readonly isSiloTargeting: boolean;
  readonly canConfirmSilo: boolean;
  readonly canWait: boolean;
  readonly canUndo: boolean;
  readonly canCancel: boolean;
  readonly nextReadyUnit: UnitFocusTargetView | null;
  readonly prevAssignedUnit: UnitFocusTargetView | null;
  readonly cargoPassengers: readonly CargoPassengerView[];
  readonly productionSheet: {
    readonly propertyId: string;
    readonly propertyLabel: string;
    readonly factionKey: 'crimson' | 'cobalt' | 'amber' | 'emerald' | 'neutral';
    readonly options: readonly ProductionOptionView[];
  } | null;
  readonly playerScores: readonly PlayerScoreView[];
  readonly unitsList: readonly BattleUnitListItemView[];
  readonly battleLogEntries: readonly BattleLogEntryView[];
  readonly winnerLabel: string | null;
  readonly eliminatedLabel: string | null;
  readonly extendDragPath: (
    currentPath: readonly GridCoord[],
    nextCoord: GridCoord
  ) => readonly GridCoord[] | null;
}

export function getReplayExportText(battle: BattleState): string {
  return exportBattleReplayJson(battle);
}

function buildLockedForecast(
  battle: BattleState,
  activeUnitId: string | null,
  config: TacticalGameConfig
): LockedTargetForecast | null {
  if (!activeUnitId || battle.targetMode?.kind !== 'attack') return null;
  const attacker = battle.tactical.units[activeUnitId];
  if (!attacker) return null;
  const preview = previewCombat(
    asTacticalState(battle.tactical),
    config,
    activeUnitId,
    battle.targetMode.targetUnitId
  );
  if (!preview.canAttack) return null;
  const spec = config.units[attacker.type];
  const isIndirect = spec?.range ? spec.range[1] > 1 : false;
  return {
    attackerId: activeUnitId,
    defenderId: battle.targetMode.targetUnitId,
    preview,
    isIndirect,
    luckEnabled: battle.tactical.luckEnabled,
  };
}

function buildCargoPassengers(
  battle: BattleState,
  activeUnitId: string | null,
  config: TacticalGameConfig
): readonly CargoPassengerView[] {
  if (!activeUnitId) return [];
  const unit = battle.tactical.units[activeUnitId];
  if (!unit || unit.loadedUnitIds.length === 0 || unit.hasActed) return [];
  return unit.loadedUnitIds.reduce<readonly CargoPassengerView[]>((acc, childId) => {
    const child = battle.tactical.units[childId];
    if (!child) return acc;
    const validDrops = findValidUnloadCoords(battle.tactical, activeUnitId, childId, config);
    return [
      ...acc,
      {
        unitId: childId,
        unitType: child.type,
        shortName: getUnitChrome(battle.themeId, child.type).shortName,
        visualHp: toVisualHp(child.hp, config),
        nestedCount: countNestedCargo(battle.tactical, childId),
        canUnloadNow: validDrops.length > 0,
        selectedForUnload:
          battle.targetMode?.kind === 'unload' && battle.targetMode.cargoUnitId === childId,
      },
    ];
  }, []);
}

function buildProductionSheet(
  battle: BattleState,
  config: TacticalGameConfig
): BattleDerivedView['productionSheet'] {
  if (!battle.productionPropertyId) return null;
  const prop = battle.tactical.properties[battle.productionPropertyId];
  if (!prop) return null;
  const unitTypes = getProducibleUnitsForProperty(battle.tactical, prop.id, config);
  if (unitTypes.length === 0) return null;
  const funds = battle.tactical.funds[battle.tactical.activePlayerId];
  const options = unitTypes.reduce<readonly ProductionOptionView[]>((acc, unitType) => {
    const spec = config.units[unitType];
    if (!spec) return acc;
    const chrome = getUnitChrome(battle.themeId, unitType);
    return [
      ...acc,
      {
        unitType,
        name: chrome.name,
        shortName: chrome.shortName,
        cost: spec.cost,
        move: spec.move,
        primaryWeapon: chrome.primaryWeapon,
        notes: chrome.notes,
        affordable: funds >= spec.cost,
      },
    ];
  }, []);
  return {
    propertyId: prop.id,
    propertyLabel: getTerrainLabel(battle.themeId, prop.type),
    factionKey: getFactionAtlasKey(battle.tactical.activePlayerId),
    options,
  };
}

function buildSelectedUnitView(
  battle: BattleState,
  activeUnitId: string | null
): BattleDerivedView['selectedUnit'] {
  const activeUnit = activeUnitId ? battle.tactical.units[activeUnitId] : undefined;
  if (!activeUnit) return null;
  return {
    id: activeUnit.id,
    type: activeUnit.type,
    shortName: getUnitChrome(battle.themeId, activeUnit.type).shortName,
    owner: activeUnit.owner,
    position: activeUnit.position,
    isSubmerged: activeUnit.isSubmerged,
    isStealthed: activeUnit.isStealthed,
    hasActed: activeUnit.hasActed,
  };
}

function buildInspectedUnitView(
  battle: BattleState,
  activeUnitId: string | null,
  config: TacticalGameConfig
): BattleDerivedView['inspectedUnit'] {
  const tac = battle.tactical;
  const fallback = activeUnitId ? tac.units[activeUnitId] : undefined;
  const raw = findVisibleUnitAtCoord(tac, battle.cursor, tac.activePlayerId, config) ?? fallback;
  if (!raw) return null;
  const spec = config.units[raw.type];
  if (!spec) return null;
  const chrome = getUnitChrome(battle.themeId, raw.type);
  return {
    id: raw.id,
    type: raw.type,
    name: chrome.name,
    shortName: chrome.shortName,
    ownerLabel: getPlayerShortLabel(raw.owner),
    visualHp: toVisualHp(raw.hp, config),
    fuel: raw.fuel,
    maxFuel: spec.maxFuel,
    ammo: raw.ammo,
    maxAmmo: spec.maxAmmo,
    fuelStatus: getFuelStatus(raw.fuel, spec.maxFuel),
    ammoStatus: getAmmoStatus(raw.ammo, spec.maxAmmo),
    hasActed: raw.hasActed,
    isSubmerged: raw.isSubmerged,
    isStealthed: raw.isStealthed,
  };
}

function buildOverlayCoords(
  battle: BattleState,
  activeUnitId: string | null,
  config: TacticalGameConfig
) {
  const tac = battle.tactical;
  const canShowMove =
    activeUnitId !== null && tac.pendingAction === null && battle.targetMode?.kind !== 'silo';
  const canShowAttack =
    activeUnitId !== null &&
    battle.targetMode?.kind !== 'silo' &&
    battle.targetMode?.kind !== 'unload';

  return {
    reachableCoords: canShowMove ? findUnitReachableTiles(tac, activeUnitId, config) : [],
    loadJoinCoords: canShowMove ? findLoadAndJoinCoords(tac, activeUnitId, config) : [],
    unloadCoords:
      activeUnitId && battle.targetMode?.kind === 'unload'
        ? findValidUnloadCoords(tac, activeUnitId, battle.targetMode.cargoUnitId, config)
        : [],
    attackZoneCoords:
      canShowAttack && tac.pendingAction === null
        ? findIndirectFireZone(tac, activeUnitId, config)
        : [],
    attackRangeCoords: canShowAttack
      ? findAttackableEnemies(tac, activeUnitId, config).map((a) => a.unit.position)
      : [],
    siloBlastCoords:
      battle.targetMode?.kind === 'silo'
        ? computeSiloBlastCoords(tac, battle.targetMode.targetCoord, config)
        : [],
  };
}

function buildActionFlags(
  battle: BattleState,
  activeUnitId: string | null,
  lockedForecast: LockedTargetForecast | null,
  config: TacticalGameConfig
) {
  const tac = battle.tactical;
  const activeUnit = activeUnitId ? tac.units[activeUnitId] : undefined;
  const activeSpec = activeUnit ? config.units[activeUnit.type] : undefined;
  const readyOwn = Boolean(
    activeUnit && !activeUnit.hasActed && activeUnit.owner === tac.activePlayerId
  );

  return {
    canFire: lockedForecast !== null,
    canCapture:
      activeUnitId !== null && canUnitCaptureAtPosition(tac, activeUnitId, config) !== null,
    canSubmergeToggle: Boolean(readyOwn && activeSpec?.canSubmerge),
    canStealthToggle: Boolean(readyOwn && activeSpec?.canStealth),
    canSupply: activeUnitId !== null && canUnitSupplyAtPosition(tac, activeUnitId, config),
    canFireSilo:
      activeUnitId !== null && canUnitFireSiloAtPosition(tac, activeUnitId, config) !== null,
    isSiloTargeting: battle.targetMode?.kind === 'silo',
    canConfirmSilo: battle.targetMode?.kind === 'silo' && battle.targetMode.targetCoord !== null,
    canWait: readyOwn,
    canUndo: Boolean(tac.pendingAction?.canUndo),
    canCancel:
      battle.selectedUnitId !== null ||
      tac.pendingAction !== null ||
      battle.targetMode !== null ||
      battle.productionPropertyId !== null,
  };
}

function buildControllerPresets(): readonly ControllerPresetOption[] {
  const aiCfg = loadAiConfig();
  return [
    { value: 'human', label: 'Human', controller: { kind: 'human' } },
    {
      value: 'ai:balanced:recruit',
      label: `AI · ${aiCfg.difficulties.recruit.label} (${aiCfg.strategies.balanced.label})`,
      controller: { kind: 'ai', strategy: 'balanced', difficulty: 'recruit' },
    },
    {
      value: 'ai:balanced:tactical',
      label: `AI · ${aiCfg.difficulties.tactical.label} (${aiCfg.strategies.balanced.label})`,
      controller: { kind: 'ai', strategy: 'balanced', difficulty: 'tactical' },
    },
    {
      value: 'ai:blitz:tactical',
      label: `AI · ${aiCfg.strategies.blitz.label} (${aiCfg.difficulties.tactical.label})`,
      controller: { kind: 'ai', strategy: 'blitz', difficulty: 'tactical' },
    },
    {
      value: 'ai:fortress:tactical',
      label: `AI · ${aiCfg.strategies.fortress.label} (${aiCfg.difficulties.tactical.label})`,
      controller: { kind: 'ai', strategy: 'fortress', difficulty: 'tactical' },
    },
    {
      value: 'ai:blitz:commander',
      label: `AI · ${aiCfg.strategies.blitz.label} (${aiCfg.difficulties.commander.label})`,
      controller: { kind: 'ai', strategy: 'blitz', difficulty: 'commander' },
    },
    {
      value: 'ai:fortress:commander',
      label: `AI · ${aiCfg.strategies.fortress.label} (${aiCfg.difficulties.commander.label})`,
      controller: { kind: 'ai', strategy: 'fortress', difficulty: 'commander' },
    },
  ];
}

function formatControllerLabel(ctrl: BattlePlayerController): string {
  if (ctrl.kind === 'human') return 'Human';
  const aiCfg = loadAiConfig();
  const sLabel = aiCfg.strategies[ctrl.strategy].label;
  const dLabel = aiCfg.difficulties[ctrl.difficulty].label;
  return `AI · ${sLabel} (${dLabel})`;
}

export {
  applyEditorToolAt,
  clearEditorMap,
  cloneBuiltinMapToCustom,
  createMapEditorSession,
  createStarterCustomMap,
  loadMapEditorConfig,
  redoEditor,
  resizeEditorMap,
  serializeCustomMapJson,
  setEditorOwner,
  setEditorSymmetry,
  setEditorTerrain,
  setEditorTool,
  undoEditor,
  updateEditorMeta,
  type CustomMapDocument,
  type EditorPropertyOwner,
  type EditorSymmetry,
  type EditorTool,
  type MapEditorConfig,
  type MapEditorSession,
  type MapValidationResult,
};

export function validateCustomMapForUi(doc: CustomMapDocument): MapValidationResult {
  return validateCustomMap(doc, getTacticalConfig());
}

export function parseCustomMapJsonForUi(
  json: string,
  fallbackId?: string
): ReturnType<typeof parseCustomMapJson> {
  return parseCustomMapJson(json, getTacticalConfig(), fallbackId);
}

export {
  evaluateTutorialObjectives,
  getNextTutorialMissionId,
  getTutorialMission,
  getTutorialPopupById,
  HELP_TOPICS,
  TUTORIAL_MISSIONS,
  type HelpTopicDef,
  type TutorialEvaluation,
  type TutorialMissionDef,
  type TutorialMissionId,
  type TutorialPopupDef,
} from '@/engine/tutorials/index';

export function encodeControllerPreset(ctrl: BattlePlayerController): string {
  return ctrl.kind === 'human' ? 'human' : `ai:${ctrl.strategy}:${ctrl.difficulty}`;
}

export interface UnitHelpCard {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly domain: 'ground' | 'air' | 'sea';
  readonly cost: number;
  readonly move: number;
  readonly rangeLabel: string;
  readonly vision: number;
  readonly maxFuel: number;
  readonly maxAmmoLabel: string;
  readonly notes: string;
  readonly abilities: readonly string[];
}

export interface TerrainHelpCard {
  readonly id: string;
  readonly label: string;
  readonly defenseStars: number;
  readonly income: number;
  readonly traits: readonly string[];
}

export function getUnitHelpCard(themeId: BattleThemeId, unitType: string): UnitHelpCard | null {
  const config = getTacticalConfig();
  const spec = config.units[unitType];
  if (!spec) return null;
  const chrome = getUnitChrome(themeId, unitType);
  const abilities: readonly string[] = [
    ...(spec.canCapture ? ['Captures properties'] : []),
    ...(spec.range && !spec.canMoveAndFire ? ['Indirect (stationary fire)'] : []),
    ...(spec.canSupply ? [`Resupplies ${spec.resupplyDomains.join(' & ')}`] : []),
    ...(spec.carryCapacity > 0
      ? [`Carries ${spec.carryCapacity} (${spec.canCarry.join(', ')})`]
      : []),
    ...(spec.canSubmerge ? ['Can Dive (Submerge)'] : []),
    ...(spec.canStealth ? ['Can Cloak (Stealth)'] : []),
    ...(spec.canTargetSubmerged ? ['Anti-Sub'] : []),
    ...(spec.canTargetStealthed ? ['Detects Stealth'] : []),
    ...(spec.defenseModifier > 0 ? [`+${spec.defenseModifier}% Armor`] : []),
    ...(spec.dailyFuelBurn > 0 ? [`-${spec.dailyFuelBurn} fuel/day`] : []),
  ];
  const rangeLabel = spec.range
    ? spec.range[0] === spec.range[1]
      ? `${spec.range[0]}`
      : `${spec.range[0]}-${spec.range[1]}`
    : 'None';
  const maxAmmoLabel = spec.maxAmmo < 0 ? '∞' : spec.maxAmmo === 0 ? '—' : `${spec.maxAmmo}`;

  return {
    id: unitType,
    name: chrome.name,
    shortName: chrome.shortName,
    domain: spec.domain,
    cost: spec.cost,
    move: spec.move,
    rangeLabel,
    vision: spec.vision,
    maxFuel: spec.maxFuel,
    maxAmmoLabel,
    notes: chrome.notes,
    abilities,
  };
}

export function getTerrainHelpCard(
  themeId: BattleThemeId,
  terrainType: string
): TerrainHelpCard | null {
  const config = getTacticalConfig();
  const spec = config.terrain[terrainType];
  if (!spec) return null;
  const traits: readonly string[] = [
    ...(spec.isHQ ? ['Command HQ (capture to eliminate owner)'] : []),
    ...(spec.capturable && !spec.isHQ ? ['Capturable property'] : []),
    ...(spec.income > 0 ? [`+${spec.income}G / day`] : []),
    ...(spec.produces.length > 0 ? [`Produces ${spec.produces.join(', ')}`] : []),
    ...(spec.repairs.length > 0 ? [`Repairs ${spec.repairs.join(', ')}`] : []),
    ...(spec.hidesUnitsInFoW ? ['Hides units in Fog of War'] : []),
    ...(spec.visionBonus ? [`+${spec.visionBonus} vision for foot units`] : []),
    ...(spec.isSilo ? ['One-time 30% splash Missile Silo'] : []),
  ];
  return {
    id: terrainType,
    label: getTerrainLabel(themeId, terrainType),
    defenseStars: spec.defenseStars,
    income: spec.income,
    traits,
  };
}

export function getAllUnitHelpCards(themeId: BattleThemeId): readonly UnitHelpCard[] {
  const config = getTacticalConfig();
  return config.unitIds
    .map((id) => getUnitHelpCard(themeId, id))
    .filter((card): card is UnitHelpCard => card !== null);
}

export function getAllTerrainHelpCards(themeId: BattleThemeId): readonly TerrainHelpCard[] {
  const config = getTacticalConfig();
  return config.terrainIds
    .map((id) => getTerrainHelpCard(themeId, id))
    .filter((card): card is TerrainHelpCard => card !== null);
}

function computeActivePlayerStats(battle: BattleState, config: TacticalGameConfig) {
  const tac = battle.tactical;
  const activePlayerId = tac.activePlayerId;
  let activeIncome = 0;
  let activePropertyCount = 0;
  for (const prop of Object.values(tac.properties)) {
    if (prop?.owner !== activePlayerId) continue;
    activePropertyCount += 1;
    activeIncome += config.terrain[prop.type]?.income ?? 0;
  }

  let activeUnitCount = 0;
  let activeReadyUnitCount = 0;
  for (const unit of Object.values(tac.units)) {
    if (unit?.owner !== activePlayerId) continue;
    activeUnitCount += 1;
    if (!unit.hasActed && !unit.isLoaded) {
      activeReadyUnitCount += 1;
    }
  }

  return { activeIncome, activePropertyCount, activeUnitCount, activeReadyUnitCount };
}

function buildUnitsList(
  battle: BattleState,
  activeUnitId: string | null,
  config: TacticalGameConfig
): readonly BattleUnitListItemView[] {
  const tac = battle.tactical;
  const activePlayerId = tac.activePlayerId;
  const items: BattleUnitListItemView[] = [];

  for (const unit of Object.values(tac.units)) {
    if (!unit) continue;
    const isOwn = unit.owner === activePlayerId;
    if (!isOwn) {
      if (unit.isLoaded) continue;
      const visible = findVisibleUnitAtCoord(tac, unit.position, activePlayerId, config);
      if (visible?.id !== unit.id) continue;
    }
    const spec = config.units[unit.type];
    if (!spec) continue;
    const chrome = getUnitChrome(battle.themeId, unit.type);
    items.push({
      id: unit.id,
      type: unit.type,
      name: chrome.name,
      shortName: chrome.shortName,
      owner: unit.owner,
      ownerLabel: getPlayerShortLabel(unit.owner),
      factionKey: getFactionAtlasKey(unit.owner),
      position: unit.position,
      visualHp: toVisualHp(unit.hp, config),
      fuel: unit.fuel,
      maxFuel: spec.maxFuel,
      ammo: unit.ammo,
      maxAmmo: spec.maxAmmo,
      fuelStatus: getFuelStatus(unit.fuel, spec.maxFuel),
      ammoStatus: getAmmoStatus(unit.ammo, spec.maxAmmo),
      hasActed: unit.hasActed,
      isLoaded: unit.isLoaded,
      isSubmerged: unit.isSubmerged,
      isStealthed: unit.isStealthed,
      cargoCount: unit.loadedUnitIds.length,
      isSelected: unit.id === activeUnitId,
      isActivePlayerUnit: isOwn,
    });
  }

  items.sort((a, b) => {
    if (a.isActivePlayerUnit !== b.isActivePlayerUnit) return a.isActivePlayerUnit ? -1 : 1;
    const aReady = !a.hasActed && !a.isLoaded;
    const bReady = !b.hasActed && !b.isLoaded;
    if (aReady !== bReady) return aReady ? -1 : 1;
    if (a.owner !== b.owner) return a.owner.localeCompare(b.owner);
    return a.name.localeCompare(b.name);
  });

  return items;
}

function buildUnitNameLookup(battle: BattleState): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const unit of Object.values(battle.initialTactical.units)) {
    if (unit) names.set(unit.id, getUnitChrome(battle.themeId, unit.type).shortName);
  }
  for (const unit of Object.values(battle.tactical.units)) {
    if (unit) names.set(unit.id, getUnitChrome(battle.themeId, unit.type).shortName);
  }
  return names;
}

function describeUtilityBattleCommand(
  cmd: BattleState['commandLog'][number],
  nameOf: (unitId: string) => string,
  config: TacticalGameConfig
): { readonly category: BattleLogCategory; readonly text: string } | null {
  switch (cmd.type) {
    case 'WAIT_UNIT':
      return { category: 'utility', text: `${nameOf(cmd.unitId)} waited` };
    case 'SUPPLY_ADJACENT':
      return { category: 'utility', text: `${nameOf(cmd.unitId)} resupplied adjacent units` };
    case 'LOAD_UNIT':
      return {
        category: 'utility',
        text: `${nameOf(cmd.cargoUnitId)} boarded ${nameOf(cmd.transportId)}`,
      };
    case 'UNLOAD_UNIT':
      return {
        category: 'utility',
        text: `${nameOf(cmd.cargoUnitId)} unloaded at (${cmd.destination.x}, ${cmd.destination.y})`,
      };
    case 'JOIN_UNITS':
      return {
        category: 'utility',
        text: `${nameOf(cmd.sourceUnitId)} joined ${nameOf(cmd.targetUnitId)}`,
      };
    case 'SUBMERGE_UNIT':
      return { category: 'utility', text: `${nameOf(cmd.unitId)} submerged` };
    case 'SURFACE_UNIT':
      return { category: 'utility', text: `${nameOf(cmd.unitId)} surfaced` };
    case 'ENABLE_STEALTH':
      return { category: 'utility', text: `${nameOf(cmd.unitId)} engaged stealth` };
    case 'DISABLE_STEALTH':
      return { category: 'utility', text: `${nameOf(cmd.unitId)} disengaged stealth` };
    case 'SET_WEATHER':
      return {
        category: 'utility',
        text: `Weather set to ${config.weather[cmd.weather]?.label ?? cmd.weather}`,
      };
    default:
      return null;
  }
}

function describeBattleCommand(
  cmd: BattleState['commandLog'][number],
  battle: BattleState,
  unitNames: ReadonlyMap<string, string>,
  config: TacticalGameConfig
): { readonly category: BattleLogCategory; readonly text: string } | null {
  const nameOf = (unitId: string): string => unitNames.get(unitId) ?? unitId;
  const propLabel = (propId: string): string => {
    const prop = battle.tactical.properties[propId] ?? battle.initialTactical.properties[propId];
    return prop ? getTerrainLabel(battle.themeId, prop.type) : propId;
  };

  switch (cmd.type) {
    case 'BEGIN_TURN':
      return null;
    case 'END_TURN':
      return { category: 'turn', text: 'Ended turn' };
    case 'PRODUCE_UNIT':
      return {
        category: 'production',
        text: `Deployed ${getUnitChrome(battle.themeId, cmd.unitType).shortName} at ${propLabel(cmd.factoryId)}`,
      };
    case 'MOVE_UNIT': {
      const dest = cmd.path.at(-1);
      const coordText = dest ? `(${dest.x}, ${dest.y})` : 'destination';
      return { category: 'move', text: `${nameOf(cmd.unitId)} moved to ${coordText}` };
    }
    case 'UNDO_MOVE':
      return { category: 'move', text: 'Undid last move' };
    case 'ATTACK_UNIT':
      return {
        category: 'combat',
        text: `${nameOf(cmd.attackerId)} attacked ${nameOf(cmd.defenderId)}`,
      };
    case 'CAPTURE_PROPERTY':
      return {
        category: 'capture',
        text: `${nameOf(cmd.unitId)} advanced capture on ${propLabel(cmd.propertyId)}`,
      };
    case 'FIRE_SILO':
      return {
        category: 'combat',
        text: `${nameOf(cmd.unitId)} launched silo at (${cmd.targetCoord.x}, ${cmd.targetCoord.y})`,
      };
    case 'SURRENDER':
      return { category: 'turn', text: `${getPlayerShortLabel(cmd.playerId)} surrendered` };
    default:
      return describeUtilityBattleCommand(cmd, nameOf, config);
  }
}

function buildBattleLogEntries(
  battle: BattleState,
  config: TacticalGameConfig
): readonly BattleLogEntryView[] {
  const unitNames = buildUnitNameLookup(battle);
  const order = battle.initialTactical.playerOrder;
  let turn = battle.initialTactical.turn;
  let playerIdx = Math.max(0, order.indexOf(battle.initialTactical.activePlayerId));
  const entries: BattleLogEntryView[] = [];

  for (const [i, cmd] of battle.commandLog.entries()) {
    const actorId = order[playerIdx] ?? battle.initialTactical.activePlayerId;
    const described = describeBattleCommand(cmd, battle, unitNames, config);
    if (described) {
      entries.push({
        id: i + 1,
        turn,
        actorLabel: getPlayerShortLabel(actorId),
        category: described.category,
        text: described.text,
      });
    }
    if (cmd.type === 'END_TURN' && order.length > 0) {
      playerIdx = (playerIdx + 1) % order.length;
      if (playerIdx === 0) {
        turn += 1;
      }
    }
  }

  return entries;
}

export function deriveBattleView(battle: BattleState): BattleDerivedView {
  const config = getTacticalConfig();
  const tac = battle.tactical;
  const activePlayerId = tac.activePlayerId;
  const activeCtrl = battle.controllers[activePlayerId];
  const isActivePlayerAi = activeCtrl.kind === 'ai';
  const activeUnitId = isActivePlayerAi
    ? null
    : (tac.pendingAction?.unitId ?? battle.selectedUnitId);

  const cursorTerrainId = getTerrainAtCoord(tac, battle.cursor) ?? 'plain';
  const cursorTerrainSpec = config.terrain[cursorTerrainId];
  const cursorProp = findPropertyAtCoord(tac, battle.cursor);
  const lockedForecast = buildLockedForecast(battle, activeUnitId, config);
  const overlays = buildOverlayCoords(battle, activeUnitId, config);
  const flags = buildActionFlags(battle, activeUnitId, lockedForecast, config);
  const stats = computeActivePlayerStats(battle, config);
  const nextReadyRaw = findNextReadyUnit(battle);
  const prevAssignedRaw = findPrevAssignedUnit(battle);

  return {
    mapWidth: tac.map.width,
    mapHeight: tac.map.height,
    activePlayerId,
    activeFactionLabel: getPlayerShortLabel(activePlayerId),
    activeFactionKey: getFactionAtlasKey(activePlayerId),
    activeFunds: tac.funds[activePlayerId],
    ...stats,
    isActivePlayerAi,
    activeControllerLabel: formatControllerLabel(activeCtrl),
    aiSpeed: battle.aiSpeed,
    controllerPresets: buildControllerPresets(),
    playerSlots: (['p1', 'p2', 'p3', 'p4'] as const).map((playerId) => ({
      playerId,
      label: getPlayerShortLabel(playerId),
      controller: battle.controllers[playerId],
    })),
    weatherLabel: config.weather[tac.weather]?.label ?? tac.weather,
    weatherOptions: config.weatherIds.map((id) => ({
      id,
      label: config.weather[id]?.label ?? id,
    })),
    mapSummaries: BATTLE_MAP_SUMMARIES,
    themeSummaries: BATTLE_THEME_SUMMARIES,
    cursorTerrainId,
    cursorTerrainLabel: getTerrainLabel(battle.themeId, cursorTerrainId),
    cursorDefenseStars: cursorTerrainSpec?.defenseStars ?? 0,
    cursorCapturable: Boolean(cursorTerrainSpec?.capturable),
    cursorCapturePoints: cursorProp ? cursorProp.capturePoints : null,
    cursorCaptureMax: config.rules.capturePointsMax,
    selectedUnit: buildSelectedUnitView(battle, activeUnitId),
    inspectedUnit: buildInspectedUnitView(battle, activeUnitId, config),
    ...overlays,
    visibilityGrid: computeVisibilityGridForActivePlayer(tac, config),
    lockedForecast,
    ...flags,
    nextReadyUnit: nextReadyRaw
      ? {
          id: nextReadyRaw.id,
          position: nextReadyRaw.position,
          shortName: getUnitChrome(battle.themeId, nextReadyRaw.type).shortName,
        }
      : null,
    prevAssignedUnit: prevAssignedRaw
      ? {
          id: prevAssignedRaw.id,
          position: prevAssignedRaw.position,
          shortName: getUnitChrome(battle.themeId, prevAssignedRaw.type).shortName,
        }
      : null,
    cargoPassengers: buildCargoPassengers(battle, activeUnitId, config),
    productionSheet: buildProductionSheet(battle, config),
    playerScores: tac.playerOrder.map((playerId) => ({
      playerId,
      label: getPlayerShortLabel(playerId),
      score: computePlayerScore(asTacticalState(tac), playerId, config),
      eliminated: tac.eliminatedPlayers.includes(playerId),
    })),
    unitsList: buildUnitsList(battle, activeUnitId, config),
    battleLogEntries: buildBattleLogEntries(battle, config),
    winnerLabel: tac.winState.winner ? getPlayerShortLabel(tac.winState.winner) : null,
    eliminatedLabel: battle.lastEliminatedPlayer
      ? getPlayerShortLabel(battle.lastEliminatedPlayer)
      : null,
    extendDragPath: (currentPath, nextCoord) =>
      activeUnitId ? extendUnitDragPath(tac, activeUnitId, currentPath, nextCoord, config) : null,
  };
}
