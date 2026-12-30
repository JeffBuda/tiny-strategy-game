import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { clearConsoleBuffer } from '@/lib/consoleBuffer';
import { clearDebugLog } from '@/lib/debugLog';

describe('App integration (Tiny Strategy Battle, Diagnostics Hub, Console, Logs, Dev, Minigame)', () => {
  beforeEach(() => {
    clearDebugLog();
    clearConsoleBuffer();
  });

  it('boots into Tiny Strategy Battle Screen with integer zoom, turn flow, and tactical console commands', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByTestId('hud-title')).toHaveTextContent('Island Strait Skirmish');
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('width', '1536'); // 12 * 64 * 2x
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('height', '1152'); // 9 * 64 * 2x
    expect(screen.getByTestId('battle-faction-badge')).toHaveTextContent('Day 1 · Crimson');

    // Switch integer zoom to 1x and 3x
    await user.click(screen.getByTestId('btn-zoom-1x'));
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('width', '768');
    await user.click(screen.getByTestId('btn-zoom-3x'));
    expect(screen.getByTestId('battle-canvas')).toHaveAttribute('width', '2304');
    await user.click(screen.getByTestId('btn-zoom-2x'));

    // Trigger weather change via debug console and verify HUD badge
    const input = screen.getByTestId('debug-console-input');
    await user.type(input, 'weather snow{enter}');
    expect(screen.getByTestId('battle-weather-badge')).toHaveTextContent('Snow');

    // Select Crimson Virginia submarine via console (auto-locks adjacent Cobalt submarine), then click Fire
    await user.type(input, 'select 5 4{enter}');
    expect(screen.getByTestId('btn-battle-fire')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-battle-fire'));
    expect(screen.getByTestId('battle-status-line')).toHaveTextContent(/Virginia/i);

    // End turn switches to Cobalt (AI) with AI badge & Skip AI button
    await user.click(screen.getByTestId('btn-battle-end-turn'));
    expect(screen.getByTestId('battle-faction-badge')).toHaveTextContent('Day 1 · Cobalt');
    expect(screen.getByTestId('battle-ai-badge')).toBeInTheDocument();
    await user.click(screen.getByTestId('btn-ai-skip'));
    expect(screen.getByTestId('battle-faction-badge')).toHaveTextContent('Day 2 · Crimson');

    // Reset skirmish returns to Crimson Day 1
    await user.click(screen.getByTestId('btn-battle-reset'));
    expect(screen.getByTestId('battle-faction-badge')).toHaveTextContent('Day 1 · Crimson');
  });

  it('preserves Diagnostics Hub (Hello World), Playground, Minigame, Logs, and Dev/Version controls', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Open Diagnostics Hub from Battle Screen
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
