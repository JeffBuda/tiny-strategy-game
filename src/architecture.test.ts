/**
 * Architecture contract: every `GamePhase` must be wired end to end:
 *   1. a screen handler in `App`,
 *   2. a phase-specific HUD title in `resolveHudTitle`,
 *   3. a screen entry in `FEATURE_REGISTRY.screens`.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createInitialGameState } from '@/engine/gameStateMachine';
import type { GamePhase, GameState } from '@/engine/gameStateMachine.types';
import { FEATURE_REGISTRY } from '@/lib/featureFlags';
import { resolveHudTitle } from '@/lib/hudTitle';
import { deepFreeze } from '@/test/deepFreeze';

vi.mock('@/hooks/usePersistentGame', () => ({ usePersistentGame: vi.fn() }));

import { usePersistentGame } from '@/hooks/usePersistentGame';
import { App } from '@/App';

const BASE = createInitialGameState('architecture-seed');

const PHASES: Record<GamePhase, Partial<GameState>> = {
  BATTLE: {},
  HELLO: {},
  PLAYGROUND: {},
  MINIGAME: {
    minigames: {
      active: { kind: 'TAP_COUNTER', seed: 42, attempt: 1 },
      lastOutcome: null,
      completedCount: 0,
    },
  },
};

const ALL_PHASES = Object.keys(PHASES) as GamePhase[];

function stateFor(phase: GamePhase): GameState {
  return deepFreeze({ ...BASE, ...PHASES[phase], gamePhase: phase });
}

function renderApp(state: GameState): string {
  vi.mocked(usePersistentGame).mockReturnValue({
    state,
    dispatch: vi.fn(),
    hydrated: true,
    welcomeBack: null,
    acknowledgeWelcomeBack: vi.fn(),
    exportSave: () => '{}',
    importSave: () => true,
    startNewRun: vi.fn(),
    getLogSnapshotSync: () => ({ entries: [], errors: [], initialSnapshot: null }),
    clearStateLogs: vi.fn(),
    getDiagnosticBundle: () => '{}',
  });
  return renderToStaticMarkup(createElement(App));
}

describe('GamePhase architecture contract', () => {
  it.each(ALL_PHASES)('%s has a FEATURE_REGISTRY screen entry', (phase) => {
    const entry = FEATURE_REGISTRY.screens[phase];
    expect(entry).toBeDefined();
    expect(entry.label.trim().length).toBeGreaterThan(0);
    expect(['verified', 'wip']).toContain(entry.readiness);
  });

  it.each(ALL_PHASES)('%s has a non-empty HUD title', (phase) => {
    const title = resolveHudTitle({ gamePhase: phase });
    expect(title.trim().length).toBeGreaterThan(0);
  });

  it.each(ALL_PHASES)('%s renders through App without throwing', (phase) => {
    const state = stateFor(phase);
    const markup = renderApp(state);
    expect(markup.length).toBeGreaterThan(0);
    const title = resolveHudTitle({
      gamePhase: phase,
      minigameTitle: state.minigames.active?.kind,
    });
    expect(markup).toContain(title);
  });

  it('has no FEATURE_REGISTRY screen without a matching engine phase', () => {
    const extras = Object.keys(FEATURE_REGISTRY.screens).filter((id) => !(id in PHASES));
    expect(extras).toEqual([]);
  });
});
