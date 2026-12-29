import { createBuiltInCommands } from './commands';
import { parseCommandLine } from './parser';
import type { DebugCommandContext, DebugCommandDef, DebugCommandResult } from './types';

export interface DebugConsoleRegistry {
  readonly list: () => readonly DebugCommandDef[];
  readonly execute: (line: string, ctx: DebugCommandContext) => DebugCommandResult;
}

/**
 * Creates a debug console registry with the starter built-ins plus any game-specific commands.
 * Forked games extend the console by passing custom `DebugCommandDef` entries here.
 */
export function createDebugConsoleRegistry(
  customCommands: readonly DebugCommandDef[] = []
): DebugConsoleRegistry {
  const all: DebugCommandDef[] = [];
  const builtins = createBuiltInCommands(() => all);
  all.push(...builtins, ...customCommands);

  const byKey = new Map<string, DebugCommandDef>();
  for (const command of all) {
    byKey.set(command.name.toLowerCase(), command);
    for (const alias of command.aliases ?? []) {
      byKey.set(alias.toLowerCase(), command);
    }
  }

  return {
    list: () => all,
    execute: (line, ctx) => {
      const parsed = parseCommandLine(line);
      if (!parsed) return { ok: false, output: 'Enter a command. Type "help" to list commands.' };
      const command = byKey.get(parsed.name);
      if (!command) {
        return { ok: false, output: `Unknown command "${parsed.name}". Type "help" for a list.` };
      }
      ctx.appendLog('console', `> ${parsed.raw}`, 'console');
      const result = command.run(parsed.args, ctx);
      if (result.ok && parsed.name !== 'reset' && parsed.name !== 'seed') {
        ctx.dispatch({ type: 'DEBUG_RECORD_COMMAND' });
      }
      return result;
    },
  };
}

export const defaultDebugConsoleRegistry = createDebugConsoleRegistry();
