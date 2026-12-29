import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { clearConsoleBuffer } from '@/lib/consoleBuffer';
import { clearDebugLog } from '@/lib/debugLog';

describe('App integration (Hello World, Console, Logs, Dev, Minigame)', () => {
  beforeEach(() => {
    clearDebugLog();
    clearConsoleBuffer();
  });

  it('runs Hello World engine controls, switches to Playground, and completes the sample minigame', async () => {
    const user = userEvent.setup();
    render(<App />);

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
    await user.type(greetingInput, 'Custom Game Title');
    await user.click(screen.getByTestId('playground-greeting-save'));
    await user.click(screen.getByTestId('btn-back-hello'));
    expect(screen.getByTestId('hello-greeting')).toHaveTextContent('Custom Game Title');

    await user.click(screen.getByTestId('btn-launch-minigame'));
    expect(await screen.findByText('Tap Counter')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByTestId('hello-greeting')).toBeInTheDocument();
  });

  it('executes debug console commands, inspects logs, and displays Dev/Version controls', async () => {
    const user = userEvent.setup();
    render(<App />);

    const input = screen.getByTestId('debug-console-input');
    await user.type(input, 'inc 7{enter}');
    expect(screen.getByTestId('stat-counter')).toHaveTextContent('7');

    await user.type(input, 'version{enter}');
    expect(screen.getByTestId('debug-console-tab')).toHaveTextContent('v');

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
