import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BattleLogPanel } from '@/components/battle/drawer/BattleLogPanel';
import { GameDrawerTab } from '@/components/battle/drawer/GameDrawerTab';
import { UnitsDrawerTab } from '@/components/battle/drawer/UnitsDrawerTab';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import { deriveBattleView } from '@/game/tacticsAdapter';

const reduce = createGameReducer();

describe('Battle UX derived stats, BattleLogPanel, UnitsDrawerTab, and GameDrawerTab', () => {
  it('computes income, unit counts, ready counts, property counts, and formats battle log entries', () => {
    let state = createInitialGameState('ux-derived-test');
    const initialView = deriveBattleView(state.battle);

    expect(initialView.activeIncome).toBeGreaterThan(0);
    expect(initialView.activePropertyCount).toBeGreaterThan(0);
    expect(initialView.activeUnitCount).toBeGreaterThan(0);
    expect(initialView.activeReadyUnitCount).toBe(initialView.activeUnitCount);
    expect(initialView.battleLogEntries).toEqual([]);

    // Exercise supply, weather, submerge, surface, stealth, uncloak, move, undo, load, join, surrender
    state = reduce(state, { type: 'BATTLE_SET_WEATHER', payload: { weather: 'rain' } });
    // Select submarine (5,4) and dive
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(state, { type: 'BATTLE_TOGGLE_SUBMERGE' });
    // Select stealth (3,1) and cloak
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 1 } });
    state = reduce(state, { type: 'BATTLE_TOGGLE_STEALTH' });
    // Move tank (3,2) -> (4,2), then undo
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    state = reduce(state, {
      type: 'BATTLE_MOVE_UNIT',
      payload: {
        to: { x: 4, y: 2 },
        path: [
          { x: 3, y: 2 },
          { x: 4, y: 2 },
        ],
      },
    });
    state = reduce(state, { type: 'BATTLE_CANCEL' });
    // Wait tank
    state = reduce(state, { type: 'BATTLE_WAIT' });
    // End turn and skip AI back to Day 2
    state = reduce(state, { type: 'BATTLE_END_TURN' });
    state = reduce(state, { type: 'BATTLE_SKIP_AI_TURN' });
    // Surface submarine and uncloak stealth on Day 2
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(state, { type: 'BATTLE_TOGGLE_SUBMERGE' });
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 1 } });
    state = reduce(state, { type: 'BATTLE_TOGGLE_STEALTH' });
    // Surrender
    state = reduce(state, { type: 'BATTLE_SURRENDER' });

    const view = deriveBattleView(state.battle);
    const texts = view.battleLogEntries.map((e) => e.text).join('\n');
    expect(texts).toContain('Weather set to Rain');
    expect(texts).toContain('submerged');
    expect(texts).toContain('surfaced');
    expect(texts).toContain('engaged stealth');
    expect(texts).toContain('disengaged stealth');
    expect(texts).toContain('Undid last move');
    expect(texts).toContain('waited');
    expect(texts).toContain('Ended turn');
    expect(texts).toContain('surrendered');

    // Render BattleLogPanel empty and populated states
    const { rerender } = render(<BattleLogPanel entries={[]} />);
    expect(screen.getByTestId('battle-log-panel')).toHaveTextContent(/No battle actions yet/i);

    rerender(<BattleLogPanel entries={view.battleLogEntries} />);
    expect(screen.getAllByTestId('battle-log-entry').length).toBe(view.battleLogEntries.length);
  });

  it('renders UnitsDrawerTab empty ready state and GameDrawerTab actions', async () => {
    const user = userEvent.setup();
    let state = createInitialGameState('ux-units-empty');
    // Act with every p1 unit so Ready filter hits empty state
    for (const unit of Object.values(state.battle.tactical.units)) {
      if (unit?.owner === 'p1' && !unit.isLoaded) {
        state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: unit.position });
        state = reduce(state, { type: 'BATTLE_WAIT' });
      }
    }

    const derived = deriveBattleView(state.battle);
    const onSelectUnit = vi.fn();
    const onOpenRoster = vi.fn();
    render(
      <UnitsDrawerTab derived={derived} onSelectUnit={onSelectUnit} onOpenRoster={onOpenRoster} />
    );

    await user.click(screen.getByTestId('btn-units-filter-ready'));
    expect(screen.getByText(/All active units have acted/i)).toBeInTheDocument();

    const onOpenMatchSetup = vi.fn();
    const onOpenTutorial = vi.fn();
    const onOpenMapEditor = vi.fn();
    const onReset = vi.fn();
    const onExportReplay = vi.fn();

    render(
      <GameDrawerTab
        battle={state.battle}
        derived={derived}
        tutorialCompletedCount={2}
        tutorialTotalCount={7}
        isInTutorial
        onOpenMatchSetup={onOpenMatchSetup}
        onOpenTutorial={onOpenTutorial}
        onOpenMapEditor={onOpenMapEditor}
        onReset={onReset}
        onExportReplay={onExportReplay}
      />
    );

    await user.click(screen.getByTestId('btn-game-export-replay'));
    expect(onExportReplay).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('btn-open-tutorial'));
    expect(onOpenTutorial).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('btn-open-map-editor'));
    expect(onOpenMapEditor).toHaveBeenCalledTimes(1);
  });
});
