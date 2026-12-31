// @vitest-environment jsdom
import { useReducer } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleScreen } from '@/components/screens/BattleScreen';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import { createStarterCustomMap, serializeCustomMapJson } from '@/game/tacticsAdapter';
import {
  clearCustomMapMemoryFallback,
  deleteCustomMapRecord,
  listCustomMaps,
} from '@/hooks/customMapStorage';

const reducer = createGameReducer();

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
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

function EditorBattleHarness() {
  const [state, dispatch] = useReducer(reducer, undefined, () =>
    createInitialGameState('map-editor-ui-seed')
  );
  return <BattleScreen state={state} showWipFeatures={false} onDispatch={dispatch} />;
}

describe('Map Editor HUD/Map/Bottom Drawer UX, Gestures, Library, and Play Now flow', () => {
  beforeEach(() => {
    clearCustomMapMemoryFallback();
  });

  it('operates HUD, bottom drawer tabs (Palette/Tools/Map/Library), validation, and Play Now flow', async () => {
    render(<EditorBattleHarness />);

    // Open Map Editor from Battle Game drawer tab
    fireEvent.click(screen.getByTestId('drawer-tab-game'));
    fireEvent.click(screen.getByTestId('btn-open-map-editor'));
    expect(screen.getByTestId('map-editor-screen')).toBeTruthy();
    expect(screen.getByTestId('editor-top-hud')).toBeTruthy();
    expect(screen.getByTestId('editor-hud-bar')).toBeTruthy();
    expect(screen.getByTestId('editor-drawer-bar')).toBeTruthy();
    expect(screen.getByTestId('editor-validation-ok')).toBeTruthy();

    // Open Map drawer tab -> rename map, resize, funds, export JSON -> Top HUD updates live
    fireEvent.click(screen.getByTestId('editor-drawer-tab-map'));
    expect(screen.getByTestId('drawer-map-tab')).toBeTruthy();
    fireEvent.change(screen.getByTestId('input-editor-map-name'), {
      target: { value: 'Iron Bridge' },
    });
    expect(screen.getByTestId('editor-hud-title').textContent).toBe('Iron Bridge');
    expect(screen.getByTestId('editor-dirty-badge')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Map width'), { target: { value: '14' } });
    fireEvent.change(screen.getByLabelText('Map height'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Starting funds'), { target: { value: '6000' } });
    expect(screen.getByTestId('editor-size-badge').textContent).toContain('14×10');
    expect(screen.getByTestId('editor-funds-badge').textContent).toContain('6000G');
    fireEvent.click(screen.getByTestId('btn-editor-export'));
    expect(screen.getByTestId('editor-notice').textContent).toContain('Exported "Iron Bridge"');
    fireEvent.click(screen.getByTestId('btn-dismiss-editor-notice'));
    expect(screen.queryByTestId('editor-notice')).toBeNull();

    // Open Tools drawer tab -> toggle symmetry & Clear Map -> validation errors overlay + Play disabled
    fireEvent.click(screen.getByTestId('editor-drawer-tab-tools'));
    expect(screen.getByTestId('drawer-tools-tab')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-sym-rotational'));
    expect(screen.getByTestId('editor-symmetry-badge').textContent).toContain('180°');
    fireEvent.click(screen.getByTestId('btn-editor-clear'));
    expect(screen.queryByTestId('editor-drawer-sheet')).toBeNull();
    expect(screen.getByTestId('editor-validation-errors')).toBeTruthy();
    expect(screen.getByTestId('editor-validation-badge')).toBeTruthy();
    expect(screen.getByTestId('btn-editor-play').hasAttribute('disabled')).toBe(true);

    // Map tab also displays detailed validation errors when invalid
    fireEvent.click(screen.getByTestId('editor-drawer-tab-map'));
    expect(screen.getByTestId('drawer-map-tab').textContent).toContain('Fix before playing');
    fireEvent.click(screen.getByTestId('btn-editor-drawer-collapse'));
    expect(screen.queryByTestId('editor-drawer-sheet')).toBeNull();

    // Undo / Redo from bottom HUD bar restores valid map
    fireEvent.click(screen.getByTestId('btn-editor-undo'));
    expect(screen.getByTestId('editor-validation-ok')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-editor-redo'));
    expect(screen.getByTestId('editor-validation-errors')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-editor-undo'));

    // Toggle quick tools in EditorHudBar (Fill, Eraser, Pan, Brush)
    fireEvent.click(screen.getByTestId('btn-tool-fill'));
    fireEvent.click(screen.getByTestId('btn-tool-eraser'));
    expect(screen.getByTestId('editor-active-brush').textContent).toContain('Eraser');
    fireEvent.click(screen.getByTestId('btn-tool-pan'));
    expect(screen.getByTestId('editor-active-brush').textContent).toContain('Pan Map');
    expect(screen.getByTestId('editor-status-line').textContent).toContain('Pan mode');

    // Tapping Active Brush trigger opens Palette drawer tab
    fireEvent.click(screen.getByTestId('editor-active-brush'));
    expect(screen.getByTestId('drawer-palette-tab')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-owner-p3'));
    fireEvent.click(screen.getByTestId('btn-owner-p4'));
    fireEvent.click(screen.getByTestId('btn-owner-neutral'));
    fireEvent.click(screen.getByTestId('btn-owner-p2'));
    // Selecting a terrain updates brush, exits pan/eraser, and auto-closes drawer
    fireEvent.click(screen.getByTestId('btn-terrain-city'));
    expect(screen.queryByTestId('editor-drawer-sheet')).toBeNull();
    expect(screen.getByTestId('editor-active-brush').textContent).toContain('Cobalt');

    // Floating zoom controls + painting on canvas
    fireEvent.click(screen.getByTestId('btn-zoom-1x'));
    const canvas = screen.getByTestId('map-editor-canvas');
    expect(canvas.getAttribute('width')).toBe(String(14 * 64));
    fireEvent.click(screen.getByTestId('btn-zoom-in'));
    expect(canvas.getAttribute('width')).toBe(String(14 * 128));
    fireEvent.click(screen.getByTestId('btn-zoom-out'));
    expect(canvas.getAttribute('width')).toBe(String(14 * 64));

    Object.defineProperty(canvas, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 768, height: 512, right: 768, bottom: 512 }),
      configurable: true,
    });
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 80, clientY: 80 });
    expect(screen.getByTestId('editor-status-line').textContent).toContain('Tile (1, 1)');
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 160, clientY: 80 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 165, clientY: 82 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 165, clientY: 82 });
    fireEvent.pointerLeave(screen.getByTestId('editor-viewport'));

    // Save to IndexedDB / fallback library via Top HUD Save button
    fireEvent.click(screen.getByTestId('btn-editor-save'));
    await waitFor(() => {
      expect(screen.getByTestId('editor-notice').textContent).toContain('Saved "Iron Bridge"');
    });

    // Open Library drawer tab -> clone built-in, new starter, export, load, delete, JSON import
    fireEvent.click(screen.getByTestId('editor-drawer-tab-library'));
    expect(screen.getByTestId('drawer-library-tab')).toBeTruthy();

    fireEvent.click(screen.getByTestId('btn-clone-island-strait'));
    expect(screen.queryByTestId('editor-drawer-sheet')).toBeNull();
    expect(screen.getByTestId('editor-notice').textContent).toContain(
      'Loaded "Island Strait Skirmish Remix"'
    );

    fireEvent.click(screen.getByTestId('editor-drawer-tab-library'));
    fireEvent.click(screen.getByTestId('btn-new-starter-map'));
    expect(screen.getByTestId('editor-notice').textContent).toContain('Loaded "Custom Skirmish"');

    fireEvent.click(screen.getByTestId('editor-drawer-tab-library'));
    const savedBefore = await listCustomMaps();
    const firstSaved = savedBefore.at(0);
    expect(firstSaved).toBeDefined();
    if (firstSaved) {
      fireEvent.click(screen.getByLabelText(`Export ${firstSaved.name} JSON`));
      fireEvent.click(screen.getByTestId(`btn-load-map-${firstSaved.id}`));
      fireEvent.click(screen.getByTestId('editor-drawer-tab-library'));
      fireEvent.click(screen.getByTestId(`btn-delete-map-${firstSaved.id}`));
      await waitFor(() => {
        expect(screen.getByTestId('editor-notice').textContent).toContain('Deleted saved map.');
      });
    }

    fireEvent.change(screen.getByTestId('input-import-map-json'), {
      target: { value: '{broken' },
    });
    fireEvent.click(screen.getByTestId('btn-import-map-json'));
    expect(screen.getByTestId('editor-import-error')).toBeTruthy();

    const importedDoc = createStarterCustomMap('imp-42', { name: 'Imported Atoll' });
    fireEvent.change(screen.getByTestId('input-import-map-json'), {
      target: { value: serializeCustomMapJson(importedDoc) },
    });
    fireEvent.click(screen.getByTestId('btn-import-map-json'));
    await waitFor(() => {
      expect(screen.getByTestId('editor-notice').textContent).toContain(
        'Imported "Imported Atoll"'
      );
    });

    // Test closing drawer via backdrop click & Tools tab mode selection
    fireEvent.click(screen.getByTestId('editor-drawer-tab-tools'));
    fireEvent.click(screen.getByTestId('editor-drawer-backdrop'));
    expect(screen.queryByTestId('editor-drawer-sheet')).toBeNull();

    // Play launches custom map immediately into BattleScreen
    fireEvent.click(screen.getByTestId('btn-editor-play'));
    await waitFor(() => {
      expect(screen.queryByTestId('map-editor-screen')).toBeNull();
      expect(screen.getByTestId('battle-canvas')).toBeTruthy();
    });

    // Open Editor and return via Back button
    fireEvent.click(screen.getByTestId('drawer-tab-game'));
    fireEvent.click(screen.getByTestId('btn-open-map-editor'));
    fireEvent.click(screen.getByTestId('btn-editor-back'));
    expect(screen.queryByTestId('map-editor-screen')).toBeNull();

    // Clean up saved maps
    const stored = await listCustomMaps();
    expect(stored.length).toBeGreaterThanOrEqual(1);
    for (const item of stored) {
      await deleteCustomMapRecord(item.id);
    }
    expect(await listCustomMaps()).toHaveLength(0);
  });

  it('supports Pan mode, middle-mouse pan, two-finger pinch-to-zoom, Ctrl+wheel zoom, and non-clipping viewport', () => {
    render(<EditorBattleHarness />);

    fireEvent.click(screen.getByTestId('drawer-tab-game'));
    fireEvent.click(screen.getByTestId('btn-open-map-editor'));

    const viewport = screen.getByTestId('editor-viewport');
    const canvas = screen.getByTestId('map-editor-canvas');
    const wrapper = viewport.firstElementChild;

    expect(viewport).toHaveClass('touch-none');
    expect(wrapper).toHaveClass('w-fit', 'min-w-full');
    expect(wrapper).toHaveStyle({ paddingTop: '112px', paddingBottom: '112px' });
    expect(canvas).toHaveClass('m-auto', 'shrink-0');

    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      x: 16,
      y: 16,
      left: 16,
      top: 16,
      right: 784,
      bottom: 528,
      width: 768,
      height: 512,
      toJSON: () => ({}),
    });
    canvas.setPointerCapture = vi.fn(() => {
      throw new Error('InvalidStateError');
    });
    canvas.hasPointerCapture = vi.fn(() => true);
    canvas.releasePointerCapture = vi.fn(() => {
      throw new Error('NotFoundError');
    });

    Object.defineProperty(viewport, 'clientWidth', { value: 390, configurable: true });
    Object.defineProperty(viewport, 'scrollWidth', { value: 800, configurable: true });
    Object.defineProperty(viewport, 'clientHeight', { value: 500, configurable: true });
    Object.defineProperty(viewport, 'scrollHeight', { value: 600, configurable: true });

    // Non-passive touchmove cancels native iOS scroll
    const touchMove = new Event('touchmove', { bubbles: true, cancelable: true });
    canvas.dispatchEvent(touchMove);
    expect(touchMove.defaultPrevented).toBe(true);

    // Ctrl+wheel zooms out to 1x and back in to 2x
    fireEvent.wheel(viewport, { ctrlKey: true, deltaY: 120 });
    expect(canvas).toHaveAttribute('width', '768');
    fireEvent.wheel(viewport, { ctrlKey: true, deltaY: -120 });
    expect(canvas).toHaveAttribute('width', '1536');

    // Two-finger pinch zooms in to 3x, then back to 2x, and hands off remaining finger to pan
    viewport.scrollLeft = 100;
    viewport.scrollTop = 50;
    fireEvent.pointerDown(canvas, { pointerId: 10, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(canvas, { pointerId: 11, clientX: 200, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 11, clientX: 250, clientY: 100 });
    expect(canvas).toHaveAttribute('width', '2304');
    fireEvent.pointerMove(canvas, { pointerId: 11, clientX: 190, clientY: 100 });
    expect(canvas).toHaveAttribute('width', '1536');
    // Minor move previews scale transform, releasing one finger clears transform and pans
    fireEvent.pointerMove(canvas, { pointerId: 11, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(canvas, { pointerId: 11, clientX: 200, clientY: 100 });
    expect(canvas.style.transform).toBe('');
    fireEvent.pointerMove(canvas, { pointerId: 10, clientX: 160, clientY: 100 });
    fireEvent.pointerUp(canvas, { pointerId: 10, clientX: 160, clientY: 100 });

    // Pan mode single-finger drag clamps at max and 0 with immediate reversal & window handoff
    fireEvent.click(screen.getByTestId('btn-tool-pan'));
    viewport.scrollLeft = 360;
    viewport.scrollTop = 20;
    fireEvent.pointerDown(canvas, { pointerId: 20, clientX: 250, clientY: 200 });
    fireEvent.pointerMove(canvas, { pointerId: 20, clientX: 100, clientY: 200 });
    expect(viewport.scrollLeft).toBe(410);
    fireEvent.pointerMove(canvas, { pointerId: 20, clientX: 150, clientY: 200 });
    expect(viewport.scrollLeft).toBe(360);
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 20, clientX: 600, clientY: 200 })
    );
    expect(viewport.scrollLeft).toBe(0);
    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 20, clientX: 600, clientY: 200 })
    );

    // Middle mouse drag pans even when in paint mode; right click is ignored
    fireEvent.click(screen.getByTestId('btn-tool-brush'));
    viewport.scrollLeft = 100;
    fireEvent.pointerDown(canvas, {
      pointerId: 21,
      pointerType: 'mouse',
      button: 1,
      clientX: 200,
      clientY: 200,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 21,
      pointerType: 'mouse',
      button: 1,
      clientX: 120,
      clientY: 200,
    });
    expect(viewport.scrollLeft).toBe(180);
    fireEvent.pointerUp(canvas, { pointerId: 21, clientX: 120, clientY: 200 });

    // Secondary mouse button ignored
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
    expect(viewport.scrollLeft).toBe(180);

    // Stale primary pointer clears orphaned pointer cleanly
    fireEvent.pointerDown(canvas, { pointerId: 30, clientX: 40, clientY: 40 });
    fireEvent.pointerDown(canvas, {
      pointerId: 31,
      isPrimary: true,
      clientX: 50,
      clientY: 50,
    });
    fireEvent.pointerUp(canvas, { pointerId: 31, clientX: 50, clientY: 50 });
  });
});
