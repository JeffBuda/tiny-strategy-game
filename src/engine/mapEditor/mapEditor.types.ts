/**
 * Pure leaf types for the Terrain & Properties Map Editor.
 * Named `*.types.ts` so dependency-cruiser recognizes it as a leaf type module.
 */
import type { BattlePlayerId, CustomMapDocument, CustomMapProperty } from '../battle.types';

export type { CustomMapDocument, CustomMapProperty };

export type EditorTool = 'brush' | 'fill' | 'eraser';
export type EditorSymmetry = 'none' | 'horizontal' | 'vertical' | 'rotational';
export type EditorPropertyOwner = BattlePlayerId | null;

export interface MapValidationIssue {
  readonly severity: 'error' | 'warning';
  readonly code: string;
  readonly message: string;
}

export interface MapValidationResult {
  readonly ok: boolean;
  readonly errors: readonly MapValidationIssue[];
  readonly warnings: readonly MapValidationIssue[];
  readonly activePlayers: readonly BattlePlayerId[];
}

export interface MapEditorConfig {
  readonly minWidth: number;
  readonly maxWidth: number;
  readonly minHeight: number;
  readonly maxHeight: number;
  readonly defaultWidth: number;
  readonly defaultHeight: number;
  readonly defaultTerrain: string;
  readonly defaultName: string;
  readonly defaultDescription: string;
  readonly maxHistorySteps: number;
  readonly defaultStartingFunds: number;
  readonly minStartingFunds: number;
  readonly maxStartingFunds: number;
  readonly formatTag: string;
  readonly formatVersion: number;
}

export interface MapEditorSession {
  readonly draft: CustomMapDocument;
  readonly undoStack: readonly CustomMapDocument[];
  readonly redoStack: readonly CustomMapDocument[];
  readonly tool: EditorTool;
  readonly selectedTerrain: string;
  readonly selectedOwner: EditorPropertyOwner;
  readonly symmetry: EditorSymmetry;
  readonly dirty: boolean;
}
