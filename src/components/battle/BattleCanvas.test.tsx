import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BattleScreen } from '@/components/screens/BattleScreen';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';

const reduce = createGameReducer();

class MockPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, params: PointerEventInit = {}) {
    super(type, params);
    this.pointerId = params.pointerId ?? 1;
  }
}

beforeAll(() => {
  if (typeof globalThis.PointerEvent === 'undefined') {
    Object.defineProperty(globalThis, 'PointerEvent', {
      value: MockPointerEvent,
      configurable: true,
    });
  }
});

function renderStatefulBattle(initial: GameState) {
  let current = initial;
  const actions: GameAction[] = [];
  const onDispatch = vi.fn((action: GameAction) => {
    actions.push(action);
    current = reduce(current, action);
  });
  const utils = render(
    <BattleScreen state={current} showWipFeatures={false} onDispatch={onDispatch} />
  );
  const rerenderCurrent = () =>
    utils.rerender(
      <BattleScreen state={current} showWipFeatures={false} onDispatch={onDispatch} />
    );
  return { ...utils, actions, onDispatch, getState: () => current, rerenderCurrent };
}

describe('BattleCanvas & BattleHudBar pointer/keyboard interactions', () => {
  it('handles pointer tap, drag path tracing, pan, keyboard nav, and contextual HUD actions', async () => {
    const user = userEvent.setup();
    const initial = createInitialGameState('canvas-ui-test');
    const view = renderStatefulBattle(initial);

    const canvas = screen.getByTestId('battle-canvas');
    const viewport = screen.getByTestId('battle-viewport');

    // Mock bounding rect (12x9 at 64px/tile = 768x576) and pointer capture APIs in jsdom
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 768,
      bottom: 576,
      width: 768,
      height: 576,
      toJSON: () => ({}),
    });
    canvas.setPointerCapture = vi.fn();
    canvas.hasPointerCapture = vi.fn(() => true);
    canvas.releasePointerCapture = vi.fn();

    // Tap tile (3, 2) where Crimson Med Tank starts -> selects tank
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 3 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 3 * 64 + 16, clientY: 2 * 64 + 16 });
    view.rerenderCurrent();
    expect(view.getState().battle.selectedUnitId).toBe('os-tank-1');
    expect(screen.getByTestId('btn-battle-wait')).toBeInTheDocument();
    expect(screen.getByTestId('btn-battle-cancel')).toBeInTheDocument();

    // Drag path from (3,2) -> (4,2) -> (5,2) -> backtrack (4,2) and release
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 3 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 4 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 5 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 4 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 4 * 64 + 16, clientY: 2 * 64 + 16 });
    view.rerenderCurrent();
    expect(view.getState().battle.pendingMove?.to).toEqual({ x: 4, y: 2 });

    // Undo move via HUD button
    await user.click(screen.getByTestId('btn-battle-cancel'));
    view.rerenderCurrent();
    expect(view.getState().battle.pendingMove).toBeNull();

    // Wait via HUD button
    await user.click(screen.getByTestId('btn-battle-wait'));
    view.rerenderCurrent();
    expect(view.getState().battle.selectedUnitId).toBeNull();

    // Pan gesture on empty area
    fireEvent.pointerDown(canvas, { pointerId: 3, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 3, clientX: 60, clientY: 50 });
    fireEvent.pointerUp(canvas, { pointerId: 3, clientX: 60, clientY: 50 });

    // Keyboard navigation & Escape
    fireEvent.keyDown(viewport, { key: 'ArrowRight' });
    fireEvent.keyDown(viewport, { key: 'Escape' });
    view.rerenderCurrent();

    // Select submarine (5,4) and click Dive
    fireEvent.pointerDown(canvas, { pointerId: 4, clientX: 5 * 64 + 10, clientY: 4 * 64 + 10 });
    fireEvent.pointerUp(canvas, { pointerId: 4, clientX: 5 * 64 + 10, clientY: 4 * 64 + 10 });
    view.rerenderCurrent();
    await user.click(screen.getByTestId('btn-battle-dive'));
    view.rerenderCurrent();

    // Move infantry (1,2) onto neutral city (0,2) and click Capture
    fireEvent.pointerDown(canvas, { pointerId: 5, clientX: 1 * 64 + 10, clientY: 2 * 64 + 10 });
    fireEvent.pointerUp(canvas, { pointerId: 5, clientX: 1 * 64 + 10, clientY: 2 * 64 + 10 });
    view.rerenderCurrent();
    fireEvent.pointerDown(canvas, { pointerId: 6, clientX: 10, clientY: 2 * 64 + 10 });
    fireEvent.pointerUp(canvas, { pointerId: 6, clientX: 10, clientY: 2 * 64 + 10 });
    view.rerenderCurrent();
    await user.click(screen.getByTestId('btn-battle-capture'));
    view.rerenderCurrent();
    expect(view.getState().battle.statusMessage).toContain('Capturing');

    // Fill CO meter and click CO Power button
    view.onDispatch({
      type: 'BATTLE_DEBUG_FIRED_UP',
      payload: { faction: 'crimson', active: false },
    });
    const fullCo = reduce(view.getState(), {
      type: 'BATTLE_DEBUG_FIRED_UP',
      payload: { faction: 'crimson', active: true },
    });
    const readyCo: GameState = {
      ...fullCo,
      battle: {
        ...fullCo.battle,
        economies: {
          ...fullCo.battle.economies,
          crimson: { funds: 5000, coMeter: 100, coPowerActive: false },
        },
      },
    };
    view.rerender(
      <BattleScreen state={readyCo} showWipFeatures={false} onDispatch={view.onDispatch} />
    );
    await user.click(screen.getByTestId('btn-co-power'));
    expect(view.onDispatch).toHaveBeenCalledWith({ type: 'BATTLE_ACTIVATE_CO_POWER' });
  });
});
