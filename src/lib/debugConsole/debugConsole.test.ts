import { describe, expect, it, vi } from 'vitest';
import { createInitialGameState } from '@/engine/gameStateMachine';
import { parseCommandLine, tokenizeCommandLine } from '@/lib/debugConsole/parser';
import { createDebugConsoleRegistry } from '@/lib/debugConsole/registry';
import type { DebugCommandContext } from '@/lib/debugConsole/types';

function makeContext(overrides: Partial<DebugCommandContext> = {}): DebugCommandContext {
  return {
    state: createInitialGameState('console-seed'),
    version: '1.2.3',
    channelLabel: 'Local build',
    dispatch: vi.fn(),
    appendLog: vi.fn(),
    ...overrides,
  };
}

describe('debugConsole parser and registry', () => {
  it('tokenizes quoted arguments and ignores empty lines', () => {
    expect(parseCommandLine('   ')).toBeNull();
    expect(tokenizeCommandLine('greeting "Hello Starter"')).toEqual(['greeting', 'Hello Starter']);
    expect(tokenizeCommandLine("echo 'single quoted' plain")).toEqual([
      'echo',
      'single quoted',
      'plain',
    ]);
  });

  it('executes built-in commands and dispatches engine actions', () => {
    const registry = createDebugConsoleRegistry();
    const ctx = makeContext();

    expect(registry.execute('help', ctx).ok).toBe(true);
    expect(registry.execute('help version', ctx).output).toContain('version');
    expect(registry.execute('version', ctx).output).toContain('v1.2.3');
    expect(registry.execute('state seed', ctx).output).toBe('"console-seed"');
    expect(registry.execute('state unknownField', ctx).ok).toBe(false);

    expect(registry.execute('inc 5', ctx).ok).toBe(true);
    expect(ctx.dispatch).toHaveBeenCalledWith({
      type: 'INCREMENT_COUNTER',
      payload: { amount: 5 },
    });

    expect(registry.execute('roll', ctx).ok).toBe(true);
    expect(registry.execute('greeting "Hi There"', ctx).ok).toBe(true);
    expect(registry.execute('phase playground', ctx).ok).toBe(true);
    expect(registry.execute('minigame start', ctx).ok).toBe(true);
    expect(registry.execute('minigame cancel', ctx).ok).toBe(true);
    expect(registry.execute('seed custom-42', ctx).ok).toBe(true);
    expect(registry.execute('log ui "button tapped"', ctx).ok).toBe(true);
    expect(ctx.appendLog).toHaveBeenCalledWith('console', 'button tapped', 'ui');
    expect(registry.execute('echo hello world', ctx).output).toBe('hello world');
    expect(registry.execute('clear', ctx).clearTranscript).toBe(true);
    expect(registry.execute('dispatch DEBUG_SET_COUNTER {"value":99}', ctx).ok).toBe(true);
    expect(registry.execute('dispatch BATTLE_END_TURN', ctx).ok).toBe(true);
    expect(registry.execute('dispatch TICK {"deltaSeconds":1}', ctx).ok).toBe(false);
    expect(registry.execute('unknowncmd', ctx).ok).toBe(false);

    // Tactical battle debug commands
    expect(registry.execute('phase battle', ctx).ok).toBe(true);
    expect(registry.execute('ai', ctx).ok).toBe(true);
    expect(registry.execute('ai step', ctx).ok).toBe(true);
    expect(registry.execute('ai skip', ctx).ok).toBe(true);
    expect(registry.execute('ai speed fast', ctx).ok).toBe(true);
    expect(registry.execute('ai set p2 blitz commander', ctx).ok).toBe(true);
    expect(registry.execute('ai set p2 human', ctx).ok).toBe(true);
    expect(registry.execute('ai set bad human', ctx).ok).toBe(false);
    expect(registry.execute('highlight p1-tank-1', ctx).ok).toBe(true);
    expect(registry.execute('highlight clear', ctx).ok).toBe(true);
    expect(registry.execute('hp p1-tank-1 3', ctx).ok).toBe(true);
    expect(registry.execute('spawn stealth_multirole yellow 4 4', ctx).ok).toBe(true);
    expect(registry.execute('spawn invalid yellow 4 4', ctx).ok).toBe(false);
    expect(registry.execute('weather snow', ctx).ok).toBe(true);
    expect(registry.execute('weather tornado', ctx).ok).toBe(false);
    expect(registry.execute('fow on', ctx).ok).toBe(true);
    expect(registry.execute('funds p1 12000', ctx).ok).toBe(true);
    expect(registry.execute('produce infantry_squad p1-fac-n', ctx).ok).toBe(true);
    expect(registry.execute('silo 5 5', ctx).ok).toBe(true);
    expect(registry.execute('hash', ctx).output).toMatch(/^[0-9a-f]{64}$/);
    expect(registry.execute('replay', ctx).output).toContain('BEGIN_TURN');
    expect(registry.execute('select 3 2', ctx).ok).toBe(true);
    expect(registry.execute('select bad coord', ctx).ok).toBe(false);
    expect(registry.execute('endturn', ctx).ok).toBe(true);
    expect(registry.execute('battlereset', ctx).ok).toBe(true);
    expect(registry.execute('tutorial', ctx).output).toContain('Tutorial (0/7)');
    expect(registry.execute('tutorial start 1', ctx).ok).toBe(true);
    expect(registry.execute('tutorial complete 1', ctx).ok).toBe(true);
    expect(registry.execute('tutorial exit', ctx).ok).toBe(true);
    expect(registry.execute('tutorial start 99', ctx).ok).toBe(false);
    expect(registry.execute('tutorial bogus', ctx).ok).toBe(false);
  });

  it('supports registering custom game-specific commands', () => {
    const registry = createDebugConsoleRegistry([
      {
        name: 'spawn',
        aliases: ['sp'],
        usage: 'spawn <entity>',
        description: 'Custom game command',
        run: (args) => ({ ok: true, output: `Spawned ${args[0] ?? 'none'}` }),
      },
    ]);
    const ctx = makeContext();
    expect(registry.execute('sp hero', ctx)).toEqual({ ok: true, output: 'Spawned hero' });
  });
});
