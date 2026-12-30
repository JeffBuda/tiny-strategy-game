// @vitest-environment jsdom
import { useReducer } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { BattleScreen } from '@/components/screens/BattleScreen';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import { createStarterCustomMap, serializeCustomMapJson } from '@/game/tacticsAdapter';
import {
  clearCustomMapMemoryFallback,
  deleteCustomMapRecord,
  listCustomMaps,
} from '@/hooks/customMapStorage';

const reducer = createGameReducer();

function EditorBattleHarness() {
  const [state, dispatch] = useReducer(reducer, undefined, () =>
    createInitialGameState('map-editor-ui-seed')
  );
  return <BattleScreen state={state} showWipFeatures={false} onDispatch={dispatch} />;
}

describe('Map Editor UI, Library, JSON Import/Export, and Play Now flow', () => {
  beforeEach(() => {
    clearCustomMapMemoryFallback();
  });

  it('opens Map Editor, edits terrain & properties with symmetry/undo/redo, saves, imports JSON, and launches Play Now', async () => {
    render(<EditorBattleHarness />);

    // Open Map Editor from BattleScreen top bar
    fireEvent.click(screen.getByTestId('btn-open-map-editor'));
    expect(screen.getByTestId('map-editor-screen')).toBeTruthy();
    expect(screen.getByTestId('editor-validation-ok')).toBeTruthy();

    // Rename map
    fireEvent.change(screen.getByTestId('input-editor-map-name'), {
      target: { value: 'Iron Bridge' },
    });

    // Clear triggers validation errors -> Play Now disabled; Undo restores valid map!
    fireEvent.click(screen.getByTestId('btn-editor-clear'));
    expect(screen.getByTestId('editor-validation-errors')).toBeTruthy();
    expect(screen.getByTestId('btn-editor-play').hasAttribute('disabled')).toBe(true);

    fireEvent.click(screen.getByTestId('btn-editor-undo'));
    expect(screen.getByTestId('editor-validation-ok')).toBeTruthy();

    fireEvent.click(screen.getByTestId('btn-editor-redo'));
    expect(screen.getByTestId('editor-validation-errors')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-editor-undo'));

    // Toggle tools, symmetry, terrain, owner, and pointer-paint on canvas
    fireEvent.click(screen.getByTestId('btn-tool-fill'));
    fireEvent.click(screen.getByTestId('btn-tool-eraser'));
    fireEvent.click(screen.getByTestId('btn-tool-brush'));
    fireEvent.click(screen.getByTestId('btn-sym-rotational'));
    fireEvent.click(screen.getByTestId('btn-owner-p2'));
    fireEvent.click(screen.getByTestId('btn-terrain-city'));

    const canvas = screen.getByTestId('map-editor-canvas');
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 768, height: 512, right: 768, bottom: 512 }),
    });
    fireEvent.pointerDown(canvas, { clientX: 80, clientY: 80 });
    fireEvent.pointerMove(canvas, { clientX: 160, clientY: 80 });
    fireEvent.pointerUp(canvas);

    // Save to IndexedDB / fallback library
    fireEvent.click(screen.getByTestId('btn-editor-save'));
    await waitFor(() => {
      expect(screen.getByTestId('editor-notice').textContent).toContain('Saved "Iron Bridge"');
    });

    // Open Library modal, test invalid JSON error, valid JSON import, and clone built-in
    fireEvent.click(screen.getByTestId('btn-editor-library'));
    expect(screen.getByTestId('map-library-modal')).toBeTruthy();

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

    // Play Now launches the custom map immediately into BattleScreen!
    fireEvent.click(screen.getByTestId('btn-editor-play'));
    await waitFor(() => {
      expect(screen.queryByTestId('map-editor-screen')).toBeNull();
      expect(screen.getByTestId('battle-canvas')).toBeTruthy();
    });

    // Verify customMapStorage list & delete lifecycle
    const stored = await listCustomMaps();
    expect(stored.length).toBeGreaterThanOrEqual(1);
    for (const item of stored) {
      await deleteCustomMapRecord(item.id);
    }
    expect(await listCustomMaps()).toHaveLength(0);
  });
});
