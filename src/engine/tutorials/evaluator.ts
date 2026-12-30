/**
 * Pure evaluators for live tutorial objectives, dynamic unit highlights,
 * and contextual first-encounter pop-ups.
 */
import type { BattleState } from '../battle.types';
import type {
  TutorialEvaluation,
  TutorialMissionDef,
  TutorialObjectiveDef,
  TutorialObjectiveStatus,
  TutorialPopupDef,
} from './tutorial.types';

function countDestroyedEnemyUnits(battle: BattleState): number {
  const initialEnemies = Object.values(battle.initialTactical.units).filter(
    (u): u is NonNullable<typeof u> => u !== undefined && u.owner !== 'p1'
  );
  return initialEnemies.filter((u) => battle.tactical.units[u.id] === undefined).length;
}

function countOwnedP1PropertiesGained(battle: BattleState): number {
  const initialOwned = Object.values(battle.initialTactical.properties).filter(
    (p): p is NonNullable<typeof p> => p?.owner === 'p1'
  ).length;
  const currentOwned = Object.values(battle.tactical.properties).filter(
    (p): p is NonNullable<typeof p> => p?.owner === 'p1'
  ).length;
  return Math.max(0, currentOwned - initialOwned);
}

function isPlayerUnitOnTerrain(battle: BattleState, terrainType: string): boolean {
  return Object.values(battle.tactical.units).some((u) => {
    if (u?.owner !== 'p1' || u.isLoaded) return false;
    return battle.tactical.map.tiles[u.position.y]?.[u.position.x] === terrainType;
  });
}

function isObjectiveCompleted(objective: TutorialObjectiveDef, battle: BattleState): boolean {
  const { rule } = objective;
  switch (rule.kind) {
    case 'command_used':
      return battle.commandLog.some((cmd) => cmd.type === rule.commandType);
    case 'command_used_any':
      return battle.commandLog.some((cmd) => rule.commandTypes.includes(cmd.type));
    case 'enemy_destroyed':
      return countDestroyedEnemyUnits(battle) >= rule.count;
    case 'unit_on_terrain':
      return isPlayerUnitOnTerrain(battle, rule.terrainType);
    case 'capture_count':
      return countOwnedP1PropertiesGained(battle) >= rule.count;
    case 'win_match':
      return battle.tactical.winState.isGameOver && battle.tactical.winState.winner === 'p1';
  }
}

export function evaluateTutorialObjectives(
  mission: TutorialMissionDef,
  battle: BattleState
): TutorialEvaluation {
  const objectives: readonly TutorialObjectiveStatus[] = mission.objectives.map((obj) => ({
    id: obj.id,
    label: obj.label,
    hint: obj.hint,
    completed: isObjectiveCompleted(obj, battle),
    highlightUnitIds: obj.highlightUnitIds,
  }));

  const completedCount = objectives.filter((o) => o.completed).length;
  const firstIncomplete = objectives.find((o) => !o.completed) ?? null;
  const liveHighlights = firstIncomplete
    ? firstIncomplete.highlightUnitIds.filter((uid) => {
        const unit = battle.tactical.units[uid];
        return unit !== undefined && !unit.isLoaded && !unit.hasActed;
      })
    : [];

  return {
    objectives,
    completedCount,
    totalCount: objectives.length,
    allCompleted: completedCount === objectives.length,
    activeHighlightUnitIds: liveHighlights,
    nextHint: firstIncomplete?.hint ?? null,
  };
}

export function findTriggeredTutorialPopup(
  mission: TutorialMissionDef,
  battle: BattleState,
  seenPopupIds: readonly string[]
): TutorialPopupDef | null {
  const seen = new Set(seenPopupIds);
  const selectedUnit = battle.selectedUnitId ? battle.tactical.units[battle.selectedUnitId] : null;
  const cursorTerrain = battle.tactical.map.tiles[battle.cursor.y]?.[battle.cursor.x] ?? null;

  return (
    mission.contextualPopups.find((popup) => {
      if (seen.has(popup.id)) return false;
      const { trigger } = popup;
      if (trigger.kind === 'unit_selected') {
        return selectedUnit?.owner === 'p1' && selectedUnit.type === trigger.unitType;
      }
      if (trigger.kind === 'terrain_selected') {
        return cursorTerrain === trigger.terrainType;
      }
      if (trigger.kind === 'command_completed') {
        return battle.commandLog.some((cmd) => cmd.type === trigger.commandType);
      }
      return battle.tactical.turn >= trigger.turn;
    }) ?? null
  );
}

export function getTutorialPopupById(
  mission: TutorialMissionDef,
  popupId: string | null
): TutorialPopupDef | null {
  if (!popupId) return null;
  return mission.contextualPopups.find((p) => p.id === popupId) ?? null;
}
