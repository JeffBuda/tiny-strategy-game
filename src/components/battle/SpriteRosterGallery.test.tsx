import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SpriteRosterGallery } from '@/components/battle/SpriteRosterGallery';
import {
  paintPixelGrid,
  resolveUnitFrames,
  ROSTER_TERRAINS,
  ROSTER_UNITS,
} from '@/components/battle/spriteRosterData';
import { BattleScreen } from '@/components/screens/BattleScreen';
import { createInitialGameState } from '@/engine/gameStateMachine';

describe('SpriteRosterGallery & spriteRosterData', () => {
  it('catalogs all 24 units with US chrome labels and 17 terrain variants', () => {
    expect(ROSTER_UNITS).toHaveLength(24);
    expect(ROSTER_TERRAINS).toHaveLength(17);

    const f35 = ROSTER_UNITS.find((u) => u.id === 'stealth_multirole');
    expect(f35?.chromeName).toBe('F-35 Lightning II');
    expect(f35?.specialState).toBe('stealth');
    expect(f35 ? resolveUnitFrames(f35, 'special').activeState : null).toBe('stealth');
    expect(f35 ? resolveUnitFrames(f35, 'wait').exhausted : false).toBe(true);

    const sub = ROSTER_UNITS.find((u) => u.id === 'attack_submarine');
    expect(sub?.specialState).toBe('submerged');
    expect(sub ? resolveUnitFrames(sub, 'special').activeState : null).toBe('submerged');

    const tank = ROSTER_UNITS.find((u) => u.id === 'main_battle_tank');
    expect(tank?.chromeName).toBe('M1A2 Abrams');
    expect(tank ? resolveUnitFrames(tank, 'special').activeState : null).toBe('idle');
    expect(tank ? resolveUnitFrames(tank, 'attack').activeState : null).toBe('attack');
  });

  it('paints a 64x64 pixel grid onto a 2D canvas context with integer scaling', () => {
    const clearRect = vi.fn();
    const fillRect = vi.fn();
    const fakeCtx = {
      imageSmoothingEnabled: true,
      fillStyle: '',
      clearRect,
      fillRect,
    };
    const grid = ROSTER_UNITS[0]?.states.idle?.[0] ?? [];
    paintPixelGrid(fakeCtx, grid, 'cobalt', false, 2);
    expect(fakeCtx.imageSmoothingEnabled).toBe(false);
    expect(clearRect).toHaveBeenCalledWith(0, 0, 128, 128);
    expect(fillRect).toHaveBeenCalled();
  });

  it('supports faction, state, domain, scale, playback, and frame controls', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SpriteRosterGallery onClose={onClose} />);

    expect(screen.getByTestId('roster-unit-main_battle_tank')).toBeInTheDocument();
    expect(screen.getByTestId('roster-unit-stealth_multirole')).toBeInTheDocument();
    expect(screen.getByTestId('roster-terrain-silo')).toBeInTheDocument();
    expect(screen.getByTestId('roster-terrain-silo_spent')).toBeInTheDocument();

    await user.click(screen.getByTestId('roster-faction-emerald'));
    expect(screen.getByTestId('roster-faction-emerald')).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByTestId('roster-state-special'));
    expect(screen.getByTestId('roster-state-special')).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByTestId('roster-domain-air'));
    expect(screen.queryByTestId('roster-unit-main_battle_tank')).not.toBeInTheDocument();
    expect(screen.getByTestId('roster-unit-stealth_multirole')).toBeInTheDocument();

    await user.click(screen.getByTestId('roster-scale-3x'));
    expect(screen.getByTestId('roster-scale-3x')).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByTestId('roster-step-frame'));
    expect(screen.getByTestId('roster-step-frame')).toHaveTextContent('Frame 2');

    await user.click(screen.getByTestId('roster-toggle-play'));
    expect(screen.getByTestId('roster-toggle-play')).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByTestId('roster-toggle-play'));
    expect(screen.getByTestId('roster-toggle-play')).toHaveAttribute('aria-pressed', 'false');

    await user.click(screen.getByTestId('btn-close-roster'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens and closes the roster gallery directly from BattleScreen', async () => {
    const user = userEvent.setup();
    render(
      <BattleScreen
        state={createInitialGameState('roster-screen-test')}
        showWipFeatures={false}
        onDispatch={vi.fn()}
      />
    );

    await user.click(screen.getByTestId('drawer-tab-units'));
    await user.click(screen.getByTestId('btn-open-roster'));
    expect(screen.getByTestId('sprite-roster-gallery')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-close-roster'));
    expect(screen.getByTestId('battle-canvas')).toBeInTheDocument();
  });
});
