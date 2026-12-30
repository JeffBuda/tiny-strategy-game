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

    // Open Map Editor from Game bottom drawer tab
    fireEvent.click(screen.getByTestId('drawer-tab-game'));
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

    // Toggle tools, symmetry, terrain, owner, zoom, resize, funds, export, and pointer-paint on canvas
    fireEvent.click(screen.getByTestId('btn-tool-fill'));
    fireEvent.click(screen.getByTestId('btn-tool-eraser'));
    fireEvent.click(screen.getByTestId('btn-tool-brush'));
    fireEvent.click(screen.getByTestId('btn-sym-rotational'));
    fireEvent.click(screen.getByTestId('btn-owner-p3'));
    fireEvent.click(screen.getByTestId('btn-owner-p4'));
    fireEvent.click(screen.getByTestId('btn-owner-neutral'));
    fireEvent.click(screen.getByTestId('btn-owner-p2'));
    fireEvent.click(screen.getByTestId('btn-terrain-city'));
    fireEvent.change(screen.getByLabelText('Map width'), { target: { value: '14' } });
    fireEvent.change(screen.getByLabelText('Map height'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Starting funds'), { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: '1×' }));
    fireEvent.click(screen.getByTestId('btn-editor-export'));

    const canvas = screen.getByTestId('map-editor-canvas');
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 768, height: 512, right: 768, bottom: 512 }),
    });
    fireEvent.pointerDown(canvas, { clientX: 80, clientY: 80 });
    fireEvent.pointerMove(canvas, { clientX: 160, clientY: 80 });
    fireEvent.pointerUp(canvas);
    fireEvent.pointerLeave(canvas);

    // Save to IndexedDB / fallback library
    fireEvent.click(screen.getByTestId('btn-editor-save'));
    await waitFor(() => {
      expect(screen.getByTestId('editor-notice').textContent).toContain('Saved "Iron Bridge"');
    });

    // Open Library modal, test clone built-in, new starter, load, delete, and JSON import
    fireEvent.click(screen.getByTestId('btn-editor-library'));
    expect(screen.getByTestId('map-library-modal')).toBeTruthy();

    fireEvent.click(screen.getByTestId('btn-clone-island-strait'));
    expect(screen.getByTestId('editor-notice').textContent).toContain(
      'Loaded "Island Strait Skirmish Remix"'
    );

    fireEvent.click(screen.getByTestId('btn-editor-library'));
    fireEvent.click(screen.getByTestId('btn-new-starter-map'));
    expect(screen.getByTestId('editor-notice').textContent).toContain('Loaded "Custom Skirmish"');

    fireEvent.click(screen.getByTestId('btn-editor-library'));
    const savedBefore = await listCustomMaps();
    const firstSaved = savedBefore.at(0);
    expect(firstSaved).toBeDefined();
    if (firstSaved) {
      fireEvent.click(screen.getByLabelText(`Export ${firstSaved.name} JSON`));
      fireEvent.click(screen.getByTestId(`btn-load-map-${firstSaved.id}`));
      fireEvent.click(screen.getByTestId('btn-editor-library'));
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

    // Play Now launches the custom map immediately into BattleScreen!
    fireEvent.click(screen.getByTestId('btn-editor-play'));
    await waitFor(() => {
      expect(screen.queryByTestId('map-editor-screen')).toBeNull();
      expect(screen.getByTestId('battle-canvas')).toBeTruthy();
    });

    // Launch saved custom map directly from Match Setup too
    fireEvent.click(screen.getByTestId('drawer-tab-game'));
    fireEvent.click(screen.getByTestId('btn-match-setup'));
    fireEvent.click(screen.getByTestId('btn-launch-match'));
    expect(screen.getByTestId('battle-canvas')).toBeTruthy();

    // Open Editor and return via Back button
    fireEvent.click(screen.getByTestId('drawer-tab-game'));
    fireEvent.click(screen.getByTestId('btn-open-map-editor'));
    fireEvent.click(screen.getByTestId('btn-editor-back'));
    expect(screen.queryByTestId('map-editor-screen')).toBeNull();

    // Verify customMapStorage list & delete lifecycle
    const stored = await listCustomMaps();
    expect(stored.length).toBeGreaterThanOrEqual(1);
    for (const item of stored) {
      await deleteCustomMapRecord(item.id);
    }
    expect(await listCustomMaps()).toHaveLength(0);
  });
});
