import type { GamePhase } from '@/engine/gameStateMachine.types';

export interface HudTitleInput {
  readonly gamePhase: GamePhase;
  readonly minigameTitle?: string;
}

/** Exhaustive HUD title resolver over `GamePhase`, verified by `src/architecture.test.ts`. */
export function resolveHudTitle({ gamePhase, minigameTitle }: HudTitleInput): string {
  switch (gamePhase) {
    case 'BATTLE':
      return 'Island Strait Skirmish';
    case 'HELLO':
      return 'Hello World';
    case 'PLAYGROUND':
      return 'Engine Playground';
    case 'MINIGAME': {
      const trimmed = minigameTitle?.trim();
      return trimmed && trimmed.length > 0 ? trimmed : 'Minigame';
    }
  }
}
