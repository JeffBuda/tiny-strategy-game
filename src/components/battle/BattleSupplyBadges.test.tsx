import { render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BattleHudBar } from '@/components/battle/BattleHudBar';
import { UnitsDrawerTab } from '@/components/battle/drawer/UnitsDrawerTab';
import type { BattleUnit } from '@/engine/battle.types';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameState } from '@/engine/gameStateMachine.types';
import { deriveBattleView } from '@/game/tacticsAdapter';

const reduce = createGameReducer();

beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    imageSmoothingEnabled: true,
    fillStyle: '',
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
});

function patchUnit(state: GameState, unitId: string, patch: Partial<BattleUnit>): GameState {
  const unit = state.battle.tactical.units[unitId];
  if (!unit) throw new Error(`fixture unit ${unitId} missing`);
  return {
    ...state,
    battle: {
      ...state.battle,
      tactical: {
        ...state.battle.tactical,
        units: { ...state.battle.tactical.units, [unitId]: { ...unit, ...patch } },
      },
    },
  };
}

function inspectAt(state: GameState, x: number, y: number): GameState {
  return reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x, y } });
}

function renderHud(state: GameState) {
  return render(
    <BattleHudBar
      battle={state.battle}
      derived={deriveBattleView(state.battle)}
      onDispatch={vi.fn()}
      onFocusNextUnit={vi.fn()}
      onFocusPrevUnit={vi.fn()}
    />
  );
}

describe('HUD unit card fuel and ammo visibility', () => {
  it('shows current/max fuel and ammo with no warning badges for a fully supplied unit', () => {
    renderHud(inspectAt(createInitialGameState('hud-supply-ok'), 8, 1));

    expect(screen.getByTestId('hud-unit-card')).toHaveTextContent('F99/99 · A9/9');
    expect(screen.queryByTestId('hud-unit-fuel-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hud-unit-ammo-badge')).not.toBeInTheDocument();
  });

  it('flags a jet that is low on fuel and out of ammo', () => {
    const state = inspectAt(
      patchUnit(createInitialGameState('hud-supply-low'), 'p2-fighter-1', { fuel: 10, ammo: 0 }),
      8,
      1
    );
    renderHud(state);

    expect(screen.getByTestId('hud-unit-card')).toHaveTextContent('F10/99 · A0/9');
    expect(screen.getByTestId('hud-unit-fuel-badge')).toHaveTextContent('Low fuel');
    expect(screen.getByTestId('hud-unit-ammo-badge')).toHaveTextContent('No ammo');
  });

  it('escalates an empty tank to No fuel', () => {
    const state = inspectAt(
      patchUnit(createInitialGameState('hud-supply-empty'), 'p2-fighter-1', { fuel: 0 }),
      8,
      1
    );
    renderHud(state);

    expect(screen.getByTestId('hud-unit-fuel-badge')).toHaveTextContent('No fuel');
    expect(screen.queryByTestId('hud-unit-ammo-badge')).not.toBeInTheDocument();
  });

  it('never reports No ammo for infantry with unlimited ammunition', () => {
    renderHud(
      inspectAt(
        patchUnit(createInitialGameState('hud-supply-infantry'), 'p2-inf-1', { ammo: 0 }),
        9,
        3
      )
    );

    expect(screen.queryByTestId('hud-unit-ammo-badge')).not.toBeInTheDocument();
  });
});

describe('Units drawer fuel and ammo badges', () => {
  it('marks only the starved unit row', () => {
    const state = patchUnit(createInitialGameState('drawer-supply'), 'p1-stealth-1', {
      fuel: 12,
      ammo: 0,
    });
    render(
      <UnitsDrawerTab
        derived={deriveBattleView(state.battle)}
        onSelectUnit={vi.fn()}
        onOpenRoster={vi.fn()}
      />
    );

    const starved = within(screen.getByTestId('drawer-unit-row-p1-stealth-1'));
    expect(starved.getByText('Low fuel')).toBeInTheDocument();
    expect(starved.getByText('No ammo')).toBeInTheDocument();

    const healthy = within(screen.getByTestId('drawer-unit-row-p1-tank-1'));
    expect(healthy.queryByText('Low fuel')).not.toBeInTheDocument();
    expect(healthy.queryByText('No ammo')).not.toBeInTheDocument();
  });
});
