import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { clearConsoleBuffer } from '@/lib/consoleBuffer';
import { clearDebugLog } from '@/lib/debugLog';

describe('App integration (Tiny Strategy Battle, Bottom Drawer, Console, Logs, Dev, Minigame)', () => {
  beforeEach(() => {
    clearDebugLog();
    clearConsoleBuffer();
  });

  it('boots into viewport-locked Battle Screen with Top HUD stats, floating zoom, bottom drawer tabs, and turn flow', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByTestId('hud-title')).toHaveTextContent('Island Strait Skirmish');
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('width', '1536'); // 12 * 64 * 2x
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('height', '1152'); // 9 * 64 * 2x
    expect(screen.getByTestId('battle-faction-badge')).toHaveTextContent('Day 1 · Crimson');
    expect(screen.getByTestId('battle-funds-badge')).toHaveTextContent(/\d+G/);
    expect(screen.getByTestId('battle-income-badge')).toHaveTextContent(/\+\d+G/);
    expect(screen.getByTestId('battle-units-badge')).toHaveTextContent(/\d+\/\d+ Ready/);
    expect(screen.getByTestId('battle-properties-badge')).toHaveTextContent(/\d+ Prop/);

    // Switch integer zoom via floating controls
    await user.click(screen.getByTestId('btn-zoom-1x'));
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('width', '768');
    await user.click(screen.getByTestId('btn-zoom-in'));
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('width', '1536');
    await user.click(screen.getByTestId('btn-zoom-3x'));
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('width', '2304');
    await user.click(screen.getByTestId('btn-zoom-out'));
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('width', '1536');

    // Open Debug drawer tab to run console commands
    await user.click(screen.getByTestId('drawer-tab-debug'));
    expect(screen.getByTestId('battle-drawer-sheet')).toBeInTheDocument();
    const input = screen.getByTestId('debug-console-input');
    await user.type(input, 'weather snow{enter}');
    expect(screen.getByTestId('battle-weather-badge')).toHaveTextContent('Snow');

    // Select Crimson Virginia submarine via console, close drawer, and fire from docked action bar
    await user.type(input, 'select 5 4{enter}');
    await user.click(screen.getByTestId('btn-drawer-collapse'));
    expect(screen.queryByTestId('battle-drawer-sheet')).not.toBeInTheDocument();
    expect(screen.getByTestId('btn-battle-fire')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-battle-fire'));
    expect(screen.getByTestId('battle-status-line')).toHaveTextContent(/Virginia/i);

    // Open Log drawer tab and check both Battle and Diagnostics sub-tabs
    await user.click(screen.getByTestId('drawer-tab-log'));
    expect(screen.getByTestId('battle-log-panel')).toBeInTheDocument();
    expect(screen.getAllByTestId('battle-log-entry').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('tab', { name: 'Diagnostics' }));
    expect(screen.getByTestId('log-tab')).toBeInTheDocument();

    // Switch to Units drawer tab, filter ready units, and focus a unit
    await user.click(screen.getByTestId('drawer-tab-units'));
    expect(screen.getByTestId('drawer-units-tab')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-units-filter-ready'));
    await user.click(screen.getByTestId('btn-units-filter-all'));
    await user.click(screen.getByTestId('btn-units-filter-own'));
    await user.click(screen.getByTestId('btn-focus-unit-p1-tank-1'));
    expect(screen.queryByTestId('battle-drawer-sheet')).not.toBeInTheDocument();
    expect(screen.getByTestId('hud-unit-card')).toHaveTextContent('M1A2 Abrams');

    // End turn switches to Cobalt (AI) with AI badge & Skip AI button in action dock
    await user.click(screen.getByTestId('btn-battle-end-turn'));
    expect(screen.getByTestId('battle-faction-badge')).toHaveTextContent('Day 1 · Cobalt');
    expect(screen.getByTestId('battle-ai-badge')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-ai-skip'));
    expect(screen.getByTestId('battle-faction-badge')).toHaveTextContent('Day 2 · Crimson');

    // Reset skirmish via Game drawer tab returns to Crimson Day 1
    await user.click(screen.getByTestId('drawer-tab-game'));
    await user.click(screen.getByTestId('btn-battle-reset'));
    expect(screen.getByTestId('battle-faction-badge')).toHaveTextContent('Day 1 · Crimson');
  });

  it('exposes Console, Logs, Dev/Version controls, WIP toggle, iOS guide, and Minigame host without starter screens', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Open Debug -> Dev / App tab and confirm the legacy starter Diagnostics Hub button is removed
    await user.click(screen.getByTestId('drawer-tab-debug'));
    await user.click(screen.getByRole('tab', { name: 'Dev / App' }));
    expect(screen.queryByTestId('btn-open-diagnostics')).not.toBeInTheDocument();
    expect(screen.getByTestId('dev-tab')).toBeInTheDocument();
    expect(screen.getByTestId('version-picker-link')).toHaveAttribute(
      'href',
      expect.stringContaining('versions/')
    );

    await user.click(screen.getByRole('switch', { name: 'Show WIP Features' }));
    expect(screen.getByTestId('wip-feature-badge')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'iOS Install Guide' }));
    expect(screen.getByText(/Add to Home Screen/i)).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Emit structured debug log via Debug Console and inspect it in Log -> Diagnostics
    await user.click(screen.getByRole('tab', { name: 'Console' }));
    const input = screen.getByTestId('debug-console-input');
    await user.type(input, 'log ui "Battle console log"{enter}');
    await user.click(screen.getByTestId('drawer-tab-log'));
    await user.click(screen.getByRole('tab', { name: 'Diagnostics' }));
    expect(screen.getByTestId('log-tab')).toBeInTheDocument();
    expect(screen.getAllByTestId('debug-log-entry').length).toBeGreaterThan(0);

    // Launching and cancelling the sample minigame returns directly to Battle
    await user.click(screen.getByTestId('drawer-tab-debug'));
    await user.type(screen.getByTestId('debug-console-input'), 'minigame start{enter}');
    expect(await screen.findByText('Tap Counter')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByTestId('battle-canvas')).toBeInTheDocument();
  });
});
