import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BattleScreen } from '@/components/screens/BattleScreen';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';

const reduce = createGameReducer();

class MockPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly isPrimary: boolean;
  constructor(type: string, params: PointerEventInit = {}) {
    super(type, params);
    this.pointerId = params.pointerId ?? 1;
    this.pointerType = params.pointerType ?? '';
    this.isPrimary = params.isPrimary ?? false;
  }
}

beforeAll(() => {
  if (typeof globalThis.PointerEvent === 'undefined') {
    Object.defineProperty(globalThis, 'PointerEvent', {
      value: MockPointerEvent,
      configurable: true,
    });
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    imageSmoothingEnabled: true,
    fillStyle: '',
    clearRect: vi.fn(),
    fillRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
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

describe('BattleCanvas, BattleHudBar, BottomDrawer, ProductionSheet & MatchSetupSheet interactions', () => {
  it('handles pointer tap, drag path tracing, pinch-to-zoom, wheel zoom, undo, stealth, dive, production, and match setup', async () => {
    const user = userEvent.setup();
    const initial = createInitialGameState('canvas-ui-test');
    const view = renderStatefulBattle(initial);

    const canvas = screen.getByTestId('battle-canvas');
    const viewport = screen.getByTestId('battle-viewport');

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

    // Pinch-to-zoom out then in with two pointers
    fireEvent.pointerDown(canvas, { pointerId: 10, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(canvas, { pointerId: 11, clientX: 200, clientY: 100 });
    // Spread fingers outward (100px -> 150px) -> zooms 2x -> 3x
    fireEvent.pointerMove(canvas, { pointerId: 11, clientX: 250, clientY: 100 });
    expect(canvas).toHaveAttribute('width', '2304');
    // Pinch fingers inward (150px -> 90px) -> zooms 3x -> 2x
    fireEvent.pointerMove(canvas, { pointerId: 11, clientX: 190, clientY: 100 });
    expect(canvas).toHaveAttribute('width', '1536');
    // Minor pinch movement previews scale transform and clears on release
    fireEvent.pointerMove(canvas, { pointerId: 11, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(canvas, { pointerId: 11, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(canvas, { pointerId: 10, clientX: 100, clientY: 100 });
    expect(canvas.style.transform).toBe('');

    // Ctrl+wheel zoom out to 1x and back in to 2x
    fireEvent.wheel(viewport, { ctrlKey: true, deltaY: 120 });
    expect(canvas).toHaveAttribute('width', '768');
    fireEvent.wheel(viewport, { ctrlKey: true, deltaY: -120 });
    expect(canvas).toHaveAttribute('width', '1536');

    // Tap tile (3, 2) where Crimson M1A2 Abrams starts
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 3 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 3 * 64 + 16, clientY: 2 * 64 + 16 });
    view.rerenderCurrent();
    expect(view.getState().battle.selectedUnitId).toBe('p1-tank-1');
    expect(screen.getByTestId('hud-unit-card')).toHaveTextContent('M1A2 Abrams');
    expect(screen.getByTestId('btn-battle-wait')).toBeInTheDocument();

    // Drag path from (3,2) -> (4,2) -> (5,2) -> backtrack (4,2) and release
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 3 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 4 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 5 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 4 * 64 + 16, clientY: 2 * 64 + 16 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 4 * 64 + 16, clientY: 2 * 64 + 16 });
    view.rerenderCurrent();
    expect(view.getState().battle.tactical.pendingAction?.unitId).toBe('p1-tank-1');
    expect(screen.getByTestId('hud-unit-moved-badge')).toHaveTextContent('Moved');

    // Undo move via HUD button
    await user.click(screen.getByTestId('btn-battle-cancel'));
    view.rerenderCurrent();
    expect(view.getState().battle.tactical.pendingAction).toBeNull();
    expect(screen.queryByTestId('hud-unit-moved-badge')).not.toBeInTheDocument();

    // Wait via HUD button finishes the tank; the cursor moves on but nothing is selected
    await user.click(screen.getByTestId('btn-battle-wait'));
    view.rerenderCurrent();
    expect(view.getState().battle.tactical.units['p1-tank-1']?.hasActed).toBe(true);
    expect(view.getState().battle.selectedUnitId).toBeNull();
    expect(screen.queryByTestId('btn-battle-wait')).not.toBeInTheDocument();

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
    expect(screen.getByTestId('btn-battle-fire')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-battle-dive'));
    view.rerenderCurrent();
    expect(view.getState().battle.tactical.units['p1-sub-1']?.isSubmerged).toBe(true);

    // Select F-35 (3,1) and click Stealth
    fireEvent.pointerDown(canvas, { pointerId: 5, clientX: 3 * 64 + 10, clientY: 1 * 64 + 10 });
    fireEvent.pointerUp(canvas, { pointerId: 5, clientX: 3 * 64 + 10, clientY: 1 * 64 + 10 });
    view.rerenderCurrent();
    await user.click(screen.getByTestId('btn-battle-stealth'));
    view.rerenderCurrent();
    expect(view.getState().battle.tactical.units['p1-stealth-1']?.isStealthed).toBe(true);

    // Tap owned Factory at (0,3) -> ProductionSheet opens -> build Rifle Squad
    fireEvent.pointerDown(canvas, { pointerId: 6, clientX: 10, clientY: 3 * 64 + 10 });
    fireEvent.pointerUp(canvas, { pointerId: 6, clientX: 10, clientY: 3 * 64 + 10 });
    view.rerenderCurrent();
    expect(screen.getByTestId('production-sheet-list')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-produce-infantry_squad'));
    view.rerenderCurrent();
    expect(view.getState().battle.productionPropertyId).toBeNull();

    // Open Match Setup sheet via Game bottom drawer tab, configure 2P Human hotseat + FoW + Chess Mode, and launch
    await user.click(screen.getByTestId('drawer-tab-game'));
    await user.click(screen.getByTestId('btn-match-setup'));
    expect(screen.getByTestId('match-setup-sheet')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Skirmish map'), 'crossroads');
    await user.selectOptions(screen.getByLabelText('Cobalt controller'), 'human');
    await user.selectOptions(screen.getByLabelText('Display theme'), 'generic-functional');
    await user.selectOptions(screen.getByLabelText('Starting weather'), 'rain');
    await user.selectOptions(screen.getByLabelText('Turn limit'), '10');
    await user.click(screen.getByLabelText('Fog of War'));
    await user.click(screen.getByLabelText('Chess Mode (Zero Combat Luck)'));
    await user.click(screen.getByTestId('btn-launch-match'));
    view.rerenderCurrent();
    expect(view.getState().battle.mapId).toBe('crossroads');
    expect(view.getState().battle.themeId).toBe('generic-functional');
    expect(view.getState().battle.controllers.p2.kind).toBe('human');
    expect(view.getState().battle.tactical.fogOfWar).toBe(true);
    expect(view.getState().battle.tactical.luckEnabled).toBe(false);
    expect(screen.getByTestId('battle-fow-badge')).toBeInTheDocument();
    expect(screen.getByTestId('battle-chess-badge')).toBeInTheDocument();

    // End turn triggers hotseat privacy curtain; clicking Ready dismisses it
    await user.click(screen.getByTestId('btn-battle-end-turn'));
    view.rerenderCurrent();
    expect(screen.getByTestId('battle-privacy-curtain')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-privacy-ready'));
    view.rerenderCurrent();
    expect(screen.queryByTestId('battle-privacy-curtain')).not.toBeInTheDocument();

    // Switch Cobalt to AI Blitz and exercise speed toggle + Skip AI Turn buttons
    view.onDispatch({
      type: 'BATTLE_SET_CONTROLLER',
      payload: {
        playerId: 'p2',
        controller: { kind: 'ai', strategy: 'blitz', difficulty: 'tactical' },
      },
    });
    view.rerenderCurrent();
    expect(screen.getByTestId('battle-ai-badge')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-ai-speed'));
    view.rerenderCurrent();
    expect(view.getState().battle.aiSpeed).toBe('fast');
    await user.click(screen.getByTestId('btn-ai-skip'));
    view.rerenderCurrent();
    expect(view.getState().battle.tactical.activePlayerId).toBe('p1');
  });

  it('renders cargo unload pills, silo targeting, capture, battle log categories, drawer backdrop close, and victory summary', async () => {
    const user = userEvent.setup();
    let state = createInitialGameState('hud-extra-actions');
    // Load infantry onto Bradley IFV -> select Bradley to show Cargo pills
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 3 } });
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 4 } });
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 4 } });
    const view = renderStatefulBattle(state);

    expect(screen.getByTestId('hud-cargo-bar')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-unload-p1-inf-1'));
    view.rerenderCurrent();
    expect(view.getState().battle.targetMode).toEqual({ kind: 'unload', cargoUnitId: 'p1-inf-1' });

    // Unload onto (1, 4), then move a fresh infantry onto neutral silo (3, 3) and confirm launch
    view.onDispatch({
      type: 'BATTLE_UNLOAD_UNIT',
      payload: { cargoUnitId: 'p1-inf-1', destination: { x: 1, y: 4 } },
    });
    view.onDispatch({ type: 'BATTLE_WAIT' });
    view.onDispatch({
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p1', x: 3, y: 3 },
    });
    view.onDispatch({ type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 3 } });
    view.rerenderCurrent();
    expect(screen.getByTestId('btn-battle-silo')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-battle-silo'));
    view.rerenderCurrent();
    expect(screen.getByTestId('btn-battle-confirm-silo')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-battle-confirm-silo'));
    view.rerenderCurrent();
    expect(view.getState().battle.tactical.properties['n-silo-w']?.siloSpent).toBe(true);

    // Spawn infantry on neutral city (3, 0) and click Capture
    view.onDispatch({
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p1', x: 3, y: 0 },
    });
    view.onDispatch({ type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 0 } });
    view.rerenderCurrent();
    expect(screen.getByTestId('btn-battle-capture')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-battle-capture'));
    view.rerenderCurrent();

    // Open Log drawer to verify Battle Log records capture, silo, unload, wait, and closes via backdrop
    await user.click(screen.getByTestId('drawer-tab-log'));
    expect(screen.getByTestId('battle-log-panel')).toHaveTextContent(/launched silo/i);
    expect(screen.getByTestId('battle-log-panel')).toHaveTextContent(/capture/i);
    await user.click(screen.getByTestId('battle-drawer-backdrop'));
    expect(screen.queryByTestId('battle-drawer-sheet')).not.toBeInTheDocument();

    // Open Units drawer -> open Sprite Roster -> close back to Battle
    await user.click(screen.getByTestId('drawer-tab-units'));
    await user.click(screen.getByTestId('btn-open-roster'));
    expect(screen.getByTestId('sprite-roster-gallery')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-close-roster'));
    expect(screen.getByTestId('battle-shell')).toBeInTheDocument();

    // Surrender triggers Victory Summary Banner with Export Replay
    view.onDispatch({ type: 'BATTLE_SURRENDER' });
    view.rerenderCurrent();
    expect(screen.getByTestId('battle-winner-banner')).toBeInTheDocument();
    expect(screen.getByTestId('btn-export-replay')).toBeInTheDocument();
  });

  it('navigates focus with Next Unit and Prev Unit HUD buttons and centers the map viewport', async () => {
    const user = userEvent.setup();
    const view = renderStatefulBattle(createInitialGameState('hud-unit-focus-nav'));
    const viewport = screen.getByTestId('battle-viewport');
    const scrollToSpy = vi.fn();
    viewport.scrollTo = scrollToSpy;

    const prevBtn = screen.getByTestId('btn-prev-unit');
    const nextBtn = screen.getByTestId('btn-next-unit');

    // Initially no units are assigned: Prev Unit is disabled, Next Unit is enabled
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeEnabled();

    // Click Next Unit -> selects and focuses the first ready unit and scrolls viewport using CSS tile coords
    await user.click(nextBtn);
    view.rerenderCurrent();
    const firstId = view.getState().battle.selectedUnitId;
    expect(firstId).not.toBeNull();
    expect(scrollToSpy).toHaveBeenCalledTimes(1);

    // Assign first unit via Wait -> Prev Unit becomes enabled
    await user.click(screen.getByTestId('btn-battle-wait'));
    view.rerenderCurrent();
    expect(prevBtn).toBeEnabled();

    // Click Next Unit -> focuses second ready unit; assign it via Wait too
    await user.click(nextBtn);
    view.rerenderCurrent();
    const secondId = view.getState().battle.selectedUnitId;
    expect(secondId).not.toBeNull();
    expect(secondId).not.toBe(firstId);
    const secondPos = secondId ? view.getState().battle.tactical.units[secondId]?.position : null;
    await user.click(screen.getByTestId('btn-battle-wait'));
    view.rerenderCurrent();

    // Click Next Unit -> focuses third ready unit
    await user.click(nextBtn);
    view.rerenderCurrent();
    const thirdId = view.getState().battle.selectedUnitId;
    expect(thirdId).not.toBeNull();
    expect(thirdId).not.toBe(secondId);

    // Click Prev Unit -> moves focus back to most recently assigned unit (secondId)
    await user.click(prevBtn);
    view.rerenderCurrent();
    expect(view.getState().battle.selectedUnitId).toBeNull();
    expect(view.getState().battle.cursor).toEqual(secondPos);

    // Click Prev Unit again -> moves focus to the earlier assigned unit (firstId)
    const firstPos = firstId ? view.getState().battle.tactical.units[firstId]?.position : null;
    await user.click(prevBtn);
    view.rerenderCurrent();
    expect(view.getState().battle.cursor).toEqual(firstPos);

    // Click Next Unit -> returns focus to an unassigned unit to be assigned
    await user.click(nextBtn);
    view.rerenderCurrent();
    expect(view.getState().battle.selectedUnitId).not.toBeNull();
  });

  it('supports single-finger and two-finger touch panning at 2x and 3x zoom with non-clipping scroll wrapper', async () => {
    const user = userEvent.setup();
    const view = renderStatefulBattle(createInitialGameState('touch-pan-zoom'));
    const canvas = screen.getByTestId('battle-canvas');
    const viewport = screen.getByTestId('battle-viewport');
    const wrapper = viewport.firstElementChild;

    expect(viewport).toHaveClass('touch-none');
    expect(wrapper).toHaveClass('w-fit', 'min-w-full');
    expect(wrapper).not.toHaveClass('justify-center');
    expect(wrapper).not.toHaveClass('items-center');
    expect(wrapper).toHaveStyle({ paddingTop: '112px', paddingBottom: '112px' });
    expect(canvas).toHaveClass('m-auto', 'shrink-0');

    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      x: 16,
      y: 16,
      left: 16,
      top: 16,
      right: 784,
      bottom: 592,
      width: 768,
      height: 576,
      toJSON: () => ({}),
    });

    // Guard against WebKit throwing on setPointerCapture / releasePointerCapture for touch pointers
    canvas.setPointerCapture = vi.fn(() => {
      throw new Error('InvalidStateError');
    });
    canvas.hasPointerCapture = vi.fn(() => true);
    canvas.releasePointerCapture = vi.fn(() => {
      throw new Error('NotFoundError');
    });

    // Non-passive touchmove on canvas or viewport calls preventDefault so iOS does not hijack panning
    const touchMove = new Event('touchmove', { bubbles: true, cancelable: true });
    canvas.dispatchEvent(touchMove);
    expect(touchMove.defaultPrevented).toBe(true);

    // At 2x zoom, pan from far right all the way back to the left edge (scrollLeft = 0)
    // including immediate direction reversal after clamping at max scroll and at 0
    Object.defineProperty(viewport, 'clientWidth', { value: 390, configurable: true });
    Object.defineProperty(viewport, 'scrollWidth', { value: 800, configurable: true });
    Object.defineProperty(viewport, 'clientHeight', { value: 548, configurable: true });
    Object.defineProperty(viewport, 'scrollHeight', { value: 608, configurable: true });

    viewport.scrollLeft = 360;
    viewport.scrollTop = 40;
    fireEvent.pointerDown(canvas, { pointerId: 19, clientX: 250, clientY: 200 });
    // Drag past right clamp (410), then reverse right to pan left immediately without dead zone
    fireEvent.pointerMove(canvas, { pointerId: 19, clientX: 100, clientY: 200 });
    expect(viewport.scrollLeft).toBe(410);
    fireEvent.pointerMove(canvas, { pointerId: 19, clientX: 150, clientY: 200 });
    expect(viewport.scrollLeft).toBe(360);
    // Continue dragging right onto window outside viewport -> reaches scrollLeft = 0
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 19, clientX: 560, clientY: 200 })
    );
    expect(viewport.scrollLeft).toBe(0);
    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 19, clientX: 560, clientY: 200 })
    );
    expect(view.getState().battle.selectedUnitId).toBeNull();

    // Dragging starting from the stage padding around the canvas also pans and handles window cancel
    viewport.scrollLeft = 180;
    fireEvent.pointerDown(viewport, { pointerId: 20, clientX: 10, clientY: 200 });
    fireEvent.pointerMove(viewport, { pointerId: 20, clientX: 110, clientY: 200 });
    expect(viewport.scrollLeft).toBe(80);
    window.dispatchEvent(
      new PointerEvent('pointercancel', { pointerId: 20, clientX: 110, clientY: 200 })
    );

    // Ignore secondary mouse button presses
    viewport.scrollLeft = 120;
    fireEvent.pointerDown(canvas, {
      pointerId: 22,
      pointerType: 'mouse',
      button: 2,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 22,
      pointerType: 'mouse',
      button: 2,
      clientX: 200,
      clientY: 100,
    });
    expect(viewport.scrollLeft).toBe(120);

    // Zoom to 3x and pan with single finger, including returning within the 8px dead-zone
    Object.defineProperty(viewport, 'scrollWidth', { value: 1184, configurable: true });
    Object.defineProperty(viewport, 'scrollHeight', { value: 896, configurable: true });
    await user.click(screen.getByTestId('btn-zoom-3x'));
    expect(canvas).toHaveAttribute('width', '2304');

    viewport.scrollLeft = 200;
    viewport.scrollTop = 180;
    fireEvent.pointerDown(canvas, { pointerId: 21, clientX: 250, clientY: 220 });
    fireEvent.pointerMove(canvas, { pointerId: 21, clientX: 150, clientY: 140 });
    expect(viewport.scrollLeft).toBe(300);
    expect(viewport.scrollTop).toBe(260);
    // Moving back within 8px of the start point continues updating scroll smoothly once panning started
    fireEvent.pointerMove(canvas, { pointerId: 21, clientX: 247, clientY: 218 });
    expect(viewport.scrollLeft).toBe(203);
    expect(viewport.scrollTop).toBe(182);
    fireEvent.pointerUp(canvas, { pointerId: 21, clientX: 247, clientY: 218 });
    expect(view.getState().battle.selectedUnitId).toBeNull();

    // Two-finger pan shifts viewport scroll by midpoint delta and hands off smoothly to 1-finger pan
    viewport.scrollLeft = 100;
    viewport.scrollTop = 90;
    fireEvent.pointerDown(canvas, { pointerId: 31, clientX: 120, clientY: 140 });
    fireEvent.pointerDown(canvas, { pointerId: 32, clientX: 220, clientY: 140 });
    // Move both fingers together by (-40, -30) -> scrollLeft +40, scrollTop +30 (distance unchanged)
    fireEvent.pointerMove(canvas, { pointerId: 31, clientX: 80, clientY: 110 });
    fireEvent.pointerMove(canvas, { pointerId: 32, clientX: 180, clientY: 110 });
    expect(viewport.scrollLeft).toBe(140);
    expect(viewport.scrollTop).toBe(120);
    // Lift second finger and keep dragging first finger right -> pans all the way back to scrollLeft = 0
    fireEvent.pointerUp(canvas, { pointerId: 32, clientX: 180, clientY: 110 });
    fireEvent.pointerMove(canvas, { pointerId: 31, clientX: 260, clientY: 110 });
    expect(viewport.scrollLeft).toBe(0);
    fireEvent.pointerUp(canvas, { pointerId: 31, clientX: 260, clientY: 110 });
    expect(view.getState().battle.selectedUnitId).toBeNull();

    // A new primary pointer clears any orphaned ghost pointer so 1-finger panning never locks into pinch
    fireEvent.pointerDown(canvas, { pointerId: 40, clientX: 100, clientY: 100 });
    viewport.scrollLeft = 150;
    fireEvent.pointerDown(canvas, {
      pointerId: 41,
      isPrimary: true,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(canvas, { pointerId: 41, clientX: 260, clientY: 100 });
    expect(viewport.scrollLeft).toBe(0);
    fireEvent.pointerUp(canvas, { pointerId: 41, clientX: 260, clientY: 100 });
  });
});
