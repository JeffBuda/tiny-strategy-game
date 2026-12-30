// @vitest-environment jsdom
import { useReducer } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BattleScreen } from '@/components/screens/BattleScreen';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameState } from '@/engine/gameStateMachine.types';

const reducer = createGameReducer();

function BattleHarness({ initial }: { readonly initial?: GameState }) {
  const [state, dispatch] = useReducer(reducer, initial ?? createInitialGameState('ui-tut-seed'));
  return <BattleScreen state={state} showWipFeatures={false} onDispatch={dispatch} />;
}

describe('Tutorial Campaign UI, Contextual Popups, and Top-Right HUD Help Pill', () => {
  it('shows first-visit welcome banner, opens top-right Context Help modal with all tabs, and launches Mission 1', () => {
    render(<BattleHarness />);

    // First-visit welcome strip is visible on default Island Strait Skirmish
    expect(screen.getByTestId('tutorial-welcome-banner')).toBeTruthy();
    expect(screen.getByTestId('btn-open-tutorial').textContent).toContain('Tutorial (0/7)');

    // Open top-right Help pill and verify Context, Rules, Units (24), and Terrain (15) tabs
    fireEvent.click(screen.getByTestId('btn-battle-help'));
    expect(screen.getByTestId('help-context-tab')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Rules' }));
    expect(screen.getByTestId('help-rules-tab')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Units (24)' }));
    expect(screen.getByTestId('help-units-tab')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Terrain (15)' }));
    expect(screen.getByTestId('help-terrain-tab')).toBeTruthy();

    // Jump straight from Help into Tutorial Campaign modal
    fireEvent.click(screen.getByTestId('btn-help-open-tutorial'));
    expect(screen.getByTestId('tutorial-campaign-progress').textContent).toContain('0/7 Cleared');
    expect(screen.getByTestId('tutorial-mission-card-7')).toBeTruthy();

    // Start Mission 1 from Campaign modal -> Briefing modal opens
    fireEvent.click(screen.getByTestId('btn-start-tutorial-1'));
    expect(screen.getByTestId('tutorial-briefing-modal')).toBeTruthy();
    expect(screen.queryByTestId('tutorial-welcome-banner')).toBeNull();

    // Deploy forces -> Briefing closes, live Objective Bar appears
    fireEvent.click(screen.getByTestId('btn-tutorial-deploy'));
    expect(screen.queryByTestId('tutorial-briefing-modal')).toBeNull();
    expect(screen.getByTestId('tutorial-objective-bar')).toBeTruthy();
    expect(screen.getByTestId('tutorial-mission-badge').textContent).toContain('Mission 1/7');

    // Re-open Briefing via Objective Bar, then exit back to skirmish
    fireEvent.click(screen.getByTestId('btn-tutorial-briefing'));
    expect(screen.getByTestId('tutorial-briefing-modal')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-tutorial-deploy'));

    fireEvent.click(screen.getByTestId('btn-tutorial-exit'));
    expect(screen.queryByTestId('tutorial-objective-bar')).toBeNull();
  });

  it('shows contextual popup modal and Next Mission button on tutorial victory', () => {
    let state = reducer(createInitialGameState('ui-tut-win'), {
      type: 'TUTORIAL_START_MISSION',
      payload: { missionId: 'mission-01-boots-and-steel' },
    });
    state = reducer(state, { type: 'TUTORIAL_DISMISS_BRIEFING' });
    // Trigger contextual popup by selecting Infantry (2,0)
    state = reducer(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 0 } });

    const firstRender = render(<BattleHarness initial={state} />);
    expect(screen.getByTestId('tutorial-popup-modal')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-tutorial-popup-ok'));
    expect(screen.queryByTestId('tutorial-popup-modal')).toBeNull();
    firstRender.unmount();

    // Also verify Next Mission button on a completed Mission 1 victory banner
    let wonState = reducer(state, { type: 'TUTORIAL_DISMISS_POPUP' });
    wonState = reducer(wonState, { type: 'BATTLE_END_TURN' });
    wonState = reducer(wonState, {
      type: 'BATTLE_SET_CONTROLLER',
      payload: { playerId: 'p2', controller: { kind: 'human' } },
    });
    wonState = reducer(wonState, { type: 'BATTLE_SURRENDER' });

    const { unmount } = render(<BattleHarness initial={wonState} />);
    const nextBtn = screen.getByTestId('btn-tutorial-next');
    expect(nextBtn).toBeTruthy();
    fireEvent.click(nextBtn);
    expect(screen.getByTestId('tutorial-mission-badge').textContent).toContain('Mission 2/7');
    unmount();
  });

  it('allows dismissing the first-visit welcome banner cleanly', () => {
    render(<BattleHarness />);
    expect(screen.getByTestId('tutorial-welcome-banner')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-welcome-dismiss'));
    expect(screen.queryByTestId('tutorial-welcome-banner')).toBeNull();
  });
});
