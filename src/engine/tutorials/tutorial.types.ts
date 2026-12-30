/**
 * Pure leaf types for the config-driven 7-mission Tutorial Campaign and Field Manual.
 */
import type {
  BattleAiDifficultyId,
  BattleAiStrategyId,
  BattleCommandRecord,
  BattlePlayerId,
} from '../battle.types';

export type TutorialMissionId =
  | 'mission-01-boots-and-steel'
  | 'mission-02-high-ground'
  | 'mission-03-supply-and-armor'
  | 'mission-04-sky-shield-silos'
  | 'mission-05-air-superiority'
  | 'mission-06-amphibious-assault'
  | 'mission-07-combined-arms';

export type TutorialObjectiveRule =
  | { readonly kind: 'command_used'; readonly commandType: BattleCommandRecord['type'] }
  | {
      readonly kind: 'command_used_any';
      readonly commandTypes: readonly BattleCommandRecord['type'][];
    }
  | { readonly kind: 'enemy_destroyed'; readonly count: number }
  | { readonly kind: 'unit_on_terrain'; readonly terrainType: string }
  | { readonly kind: 'capture_count'; readonly count: number }
  | { readonly kind: 'win_match' };

export interface TutorialObjectiveDef {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly highlightUnitIds: readonly string[];
  readonly rule: TutorialObjectiveRule;
}

export type TutorialPopupTrigger =
  | { readonly kind: 'unit_selected'; readonly unitType: string }
  | { readonly kind: 'terrain_selected'; readonly terrainType: string }
  | { readonly kind: 'command_completed'; readonly commandType: BattleCommandRecord['type'] }
  | { readonly kind: 'turn_reached'; readonly turn: number };

export interface TutorialPopupDef {
  readonly id: string;
  readonly trigger: TutorialPopupTrigger;
  readonly title: string;
  readonly body: string;
  readonly focusUnitType?: string;
  readonly focusTerrainType?: string;
}

export interface TutorialPropertyPlacement {
  readonly id: string;
  readonly type: string;
  readonly owner: BattlePlayerId | null;
  readonly x: number;
  readonly y: number;
}

export interface TutorialUnitPlacement {
  readonly id: string;
  readonly owner: BattlePlayerId;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly hp?: number;
  readonly fuel?: number;
  readonly ammo?: number;
  readonly isLoaded?: boolean;
  readonly loadedUnitIds?: readonly string[];
}

export interface TutorialMissionDef {
  readonly id: TutorialMissionId;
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
  readonly aiStrategy: BattleAiStrategyId;
  readonly aiDifficulty: BattleAiDifficultyId;
  readonly playerOrder: readonly BattlePlayerId[];
  readonly startingFunds: Readonly<Partial<Record<BattlePlayerId, number>>>;
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly string[])[];
  readonly properties: readonly TutorialPropertyPlacement[];
  readonly units: readonly TutorialUnitPlacement[];
  readonly objectives: readonly TutorialObjectiveDef[];
  readonly contextualPopups: readonly TutorialPopupDef[];
}

export interface TutorialObjectiveStatus {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly completed: boolean;
  readonly highlightUnitIds: readonly string[];
}

export interface TutorialEvaluation {
  readonly objectives: readonly TutorialObjectiveStatus[];
  readonly completedCount: number;
  readonly totalCount: number;
  readonly allCompleted: boolean;
  readonly activeHighlightUnitIds: readonly string[];
  readonly nextHint: string | null;
}

export interface TutorialProgressState {
  readonly completedMissionIds: readonly TutorialMissionId[];
  readonly welcomeDismissed: boolean;
  readonly activeMissionId: TutorialMissionId | null;
  readonly briefingOpen: boolean;
  readonly seenPopupIds: readonly string[];
  readonly activePopupId: string | null;
}

export interface HelpTopicDef {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
}
