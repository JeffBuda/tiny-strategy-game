/**
 * Composition root: injects registered minigame slices into the game-blind engine reducer.
 */
import { createGameReducer } from '@/engine/gameStateMachine';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import { MINIGAMES } from '@/minigames';

export const gameReducer: (state: GameState, action: GameAction) => GameState = createGameReducer({
  minigames: MINIGAMES,
});
