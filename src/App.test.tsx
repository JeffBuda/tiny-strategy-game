import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { clearConsoleBuffer } from '@/lib/consoleBuffer';
import { clearDebugLog } from '@/lib/debugLog';

describe('App integration (Tiny Strategy Battle, Bottom Drawer, Diagnostics Hub, Console, Logs, Dev, Minigame)', () => {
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

  it('preserves Diagnostics Hub (Hello World), Playground, Minigame, Logs, and Dev/Version controls', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Open Diagnostics Hub from Debug -> Dev / App tab
    await user.click(screen.getByTestId('drawer-tab-debug'));
    await user.click(screen.getByRole('tab', { name: 'Dev / App' }));
    await user.click(screen.getByTestId('btn-open-diagnostics'));
    expect(screen.getByTestId('hello-greeting')).toHaveTextContent('Hello, World!');
    expect(screen.getByTestId('stat-counter')).toHaveTextContent('0');

    await user.click(screen.getByTestId('btn-increment'));
    expect(screen.getByTestId('stat-counter')).toHaveTextContent('1');

    await user.click(screen.getByTestId('btn-roll'));
    expect(screen.getByTestId('stat-roll')).not.toHaveTextContent('—');

    await user.click(screen.getByTestId('btn-open-playground'));
    expect(screen.getByTestId('hud-title')).toHaveTextContent('Engine Playground');

    const greetingInput = screen.getByTestId('playground-greeting-input');
    await user.clear(greetingInput);
    await user.type(greetingInput, 'Tiny Strategy HQ');
    await user.click(screen.getByTestId('playground-greeting-save'));
    await user.click(screen.getByTestId('btn-back-hello'));
    expect(screen.getByTestId('hello-greeting')).toHaveTextContent('Tiny Strategy HQ');

    await user.click(screen.getByTestId('btn-launch-minigame'));
    expect(await screen.findByText('Tap Counter')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByTestId('hello-greeting')).toBeInTheDocument();

    await user.click(screen.getByTestId('btn-emit-debug'));
    await user.click(screen.getByRole('tab', { name: 'Logs' }));
    expect(screen.getByTestId('log-tab')).toBeInTheDocument();
    expect(screen.getAllByTestId('debug-log-entry').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Dev / App' }));
    expect(screen.getByTestId('dev-tab')).toBeInTheDocument();
    expect(screen.getByTestId('version-picker-link')).toHaveAttribute(
      'href',
      expect.stringContaining('versions/')
    );

    await user.click(screen.getByRole('switch', { name: 'Show WIP Features' }));
    expect(screen.getByTestId('wip-feature-badge')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'iOS Install Guide' }));
    expect(screen.getByText(/Add to Home Screen/i)).toBeInTheDocument();
  });
});
