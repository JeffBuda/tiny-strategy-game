import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import type { DebugLogCategory } from '@/lib/debugLog';

export interface DebugCommandContext {
  readonly state: GameState;
  readonly version: string;
  readonly channelLabel: string;
  readonly dispatch: (action: GameAction) => void;
  readonly appendLog: (label: string, text: string, category?: DebugLogCategory) => void;
}

export interface DebugCommandResult {
  readonly ok: boolean;
  readonly output: string;
  readonly clearTranscript?: boolean;
}

export interface DebugCommandDef {
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly usage: string;
  readonly description: string;
  readonly run: (args: readonly string[], ctx: DebugCommandContext) => DebugCommandResult;
}

export interface DebugConsoleEntry {
  readonly id: number;
  readonly command: string;
  readonly output: string;
  readonly ok: boolean;
}
