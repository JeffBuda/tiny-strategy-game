import type { PlayableFactionKind, UnitKind } from '@/engine/battle.types';
import { COMMANDS, isCommandType } from '@/engine/commands';
import type { GameAction, GamePhase } from '@/engine/gameStateMachine.types';
import type { DebugLogCategory } from '@/lib/debugLog';
import { isRecord, lookup } from '@/lib/records';
import type { DebugCommandDef, DebugCommandResult } from './types';

const VALID_PHASES: Readonly<Record<string, GamePhase>> = {
  battle: 'BATTLE',
  hello: 'HELLO',
  playground: 'PLAYGROUND',
};

const VALID_FACTIONS: Readonly<Record<string, PlayableFactionKind>> = {
  crimson: 'crimson',
  red: 'crimson',
  p1: 'crimson',
  cobalt: 'cobalt',
  blue: 'cobalt',
  p2: 'cobalt',
  amber: 'amber',
  yellow: 'amber',
  p3: 'amber',
  emerald: 'emerald',
  green: 'emerald',
  p4: 'emerald',
};

const VALID_UNITS: Readonly<Record<string, UnitKind>> = {
  infantry: 'infantry',
  tank: 'tank',
  artillery: 'artillery',
  battleship: 'battleship',
  submarine: 'submarine',
  lander: 'lander',
  copter: 'copter',
  fighter: 'fighter',
  bomber: 'bomber',
};

const VALID_LOG_CATEGORIES: Readonly<Record<string, DebugLogCategory>> = {
  engine: 'engine',
  console: 'console',
  pwa: 'pwa',
  ui: 'ui',
  other: 'other',
};

function parsePayload(
  rawPayload: string | undefined
): { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string } {
  if (rawPayload === undefined) return { ok: true, value: undefined };
  try {
    return { ok: true, value: JSON.parse(rawPayload) };
  } catch {
    return { ok: false, error: `Invalid JSON payload: ${rawPayload}` };
  }
}

const SIMPLE_BATTLE_ACTIONS: Readonly<Record<string, GameAction | undefined>> = {
  BATTLE_END_TURN: { type: 'BATTLE_END_TURN' },
  BATTLE_WAIT: { type: 'BATTLE_WAIT' },
  BATTLE_CAPTURE: { type: 'BATTLE_CAPTURE' },
  BATTLE_CANCEL: { type: 'BATTLE_CANCEL' },
  BATTLE_RESET: { type: 'BATTLE_RESET' },
  BATTLE_ACTIVATE_CO_POWER: { type: 'BATTLE_ACTIVATE_CO_POWER' },
};

function buildActionForType(type: GameAction['type'], parsed: unknown): GameAction | string {
  const simpleBattle = SIMPLE_BATTLE_ACTIONS[type];
  if (simpleBattle) return simpleBattle;
  const payload = isRecord(parsed) ? parsed : {};
  switch (type) {
    case 'INCREMENT_COUNTER':
      return {
        type: 'INCREMENT_COUNTER',
        payload: { amount: typeof payload.amount === 'number' ? payload.amount : 1 },
      };
    case 'ROLL_RANDOM':
      return { type: 'ROLL_RANDOM' };
    case 'SET_GREETING': {
      const greeting = typeof payload.greeting === 'string' ? payload.greeting : '';
      return greeting.trim()
        ? { type: 'SET_GREETING', payload: { greeting } }
        : 'SET_GREETING requires {"greeting": "..."}.';
    }
    case 'SET_PHASE': {
      const raw = typeof payload.phase === 'string' ? payload.phase.toLowerCase() : '';
      const phase = lookup(VALID_PHASES, raw);
      return phase
        ? { type: 'SET_PHASE', payload: { phase } }
        : 'SET_PHASE requires {"phase": "BATTLE" | "HELLO" | "PLAYGROUND"}.';
    }
    case 'MINIGAME_START':
      return { type: 'MINIGAME_START', payload: { kind: 'TAP_COUNTER' } };
    case 'MINIGAME_CANCEL':
      return { type: 'MINIGAME_CANCEL' };
    case 'RESET_RUN':
      return typeof payload.seed === 'string'
        ? { type: 'RESET_RUN', payload: { seed: payload.seed } }
        : { type: 'RESET_RUN' };
    case 'DEBUG_SET_COUNTER':
      return typeof payload.value === 'number' && Number.isFinite(payload.value)
        ? { type: 'DEBUG_SET_COUNTER', payload: { value: payload.value } }
        : 'DEBUG_SET_COUNTER requires {"value": number}.';
    case 'DEBUG_RECORD_COMMAND':
      return { type: 'DEBUG_RECORD_COMMAND' };
    default:
      return `Action "${type}" is not supported via console dispatch.`;
  }
}

function parseDispatchAction(rawType: string, rawPayload: string | undefined): GameAction | string {
  const type = rawType.toUpperCase();
  if (!isCommandType(type)) return `Unknown action "${rawType}".`;
  if (!COMMANDS[type].callers.includes('console')) {
    return `Action "${type}" cannot be dispatched from the console.`;
  }
  const parsed = parsePayload(rawPayload);
  if (!parsed.ok) return parsed.error;
  return buildActionForType(type, parsed.value);
}

function createTacticalDebugCommands(): readonly DebugCommandDef[] {
  return [
    {
      name: 'firedup',
      usage: 'firedup [faction] [on|off]',
      description: 'Toggle Fired Up CO Power sheen & sparks for a faction.',
      run: (args, ctx) => {
        const rawFaction = (args[0] ?? ctx.state.battle.activeFaction).toLowerCase();
        const faction = lookup(VALID_FACTIONS, rawFaction) ?? ctx.state.battle.activeFaction;
        const flagArg = args[1]?.toLowerCase();
        const active =
          flagArg === 'off'
            ? false
            : flagArg === 'on'
              ? true
              : !ctx.state.battle.economies[faction].coPowerActive;
        ctx.dispatch({ type: 'BATTLE_DEBUG_FIRED_UP', payload: { faction, active } });
        return { ok: true, output: `Fired Up ${active ? 'enabled' : 'disabled'} for ${faction}.` };
      },
    },
    {
      name: 'hp',
      usage: 'hp <unitId> <1-10>',
      description: 'Set a unit HP (e.g. "hp os-tank-1 3" to preview Low-HP smoke & badge).',
      run: (args, ctx) => {
        const unitId = args[0]?.trim();
        const hp = Number(args[1]);
        if (!unitId || !Number.isFinite(hp))
          return { ok: false, output: 'Usage: hp <unitId> <1-10>' };
        ctx.dispatch({ type: 'BATTLE_DEBUG_SET_HP', payload: { unitId, hp } });
        return {
          ok: true,
          output: `Set ${unitId} HP to ${Math.max(1, Math.min(10, Math.trunc(hp)))}.`,
        };
      },
    },
    {
      name: 'spawn',
      usage: 'spawn <unit> <faction> <x> <y>',
      description: 'Spawn any of the 9 units for orange/blue/yellow/green at tile (x,y).',
      run: (args, ctx) => {
        const unitType = lookup(VALID_UNITS, (args[0] ?? '').toLowerCase());
        const faction = lookup(VALID_FACTIONS, (args[1] ?? '').toLowerCase());
        const x = Number(args[2]);
        const y = Number(args[3]);
        if (!unitType || !faction || !Number.isInteger(x) || !Number.isInteger(y)) {
          return { ok: false, output: 'Usage: spawn <unit> <orange|blue|yellow|green> <x> <y>' };
        }
        ctx.dispatch({ type: 'BATTLE_DEBUG_SPAWN', payload: { unitType, faction, x, y } });
        return { ok: true, output: `Spawned ${faction} ${unitType} at (${x},${y}).` };
      },
    },
    {
      name: 'select',
      usage: 'select <x> <y>',
      description: 'Select tactical map tile (x, y).',
      run: (args, ctx) => {
        const x = Number(args[0]);
        const y = Number(args[1]);
        if (!Number.isInteger(x) || !Number.isInteger(y)) {
          return { ok: false, output: 'Usage: select <x> <y>' };
        }
        ctx.dispatch({ type: 'BATTLE_SELECT_TILE', payload: { x, y } });
        return { ok: true, output: `Selected tile (${x},${y}).` };
      },
    },
    {
      name: 'endturn',
      usage: 'endturn',
      description: 'End the active tactical faction turn.',
      run: (_args, ctx) => {
        ctx.dispatch({ type: 'BATTLE_END_TURN' });
        return { ok: true, output: 'Ended tactical turn.' };
      },
    },
    {
      name: 'battlereset',
      usage: 'battlereset',
      description: 'Reset the Island Strait skirmish map to Day 1.',
      run: (_args, ctx) => {
        ctx.dispatch({ type: 'BATTLE_RESET' });
        return { ok: true, output: 'Reset Island Strait skirmish.' };
      },
    },
  ];
}

export function createBuiltInCommands(
  listCommands: () => readonly DebugCommandDef[]
): readonly DebugCommandDef[] {
  return [
    {
      name: 'help',
      aliases: ['?'],
      usage: 'help [command]',
      description: 'List all available debug commands or inspect one command.',
      run: (args): DebugCommandResult => {
        const query = args[0]?.toLowerCase();
        const commands = listCommands();
        if (query) {
          const match = commands.find(
            (cmd) => cmd.name === query || Boolean(cmd.aliases?.includes(query))
          );
          if (!match) return { ok: false, output: `Unknown command "${query}". Run "help".` };
          return { ok: true, output: `${match.usage}\n${match.description}` };
        }
        const lines = commands.map((cmd) => `${cmd.usage.padEnd(28)} ${cmd.description}`);
        return { ok: true, output: lines.join('\n') };
      },
    },
    {
      name: 'version',
      aliases: ['ver'],
      usage: 'version',
      description: 'Print the running app version and deploy channel.',
      run: (_args, ctx) => ({
        ok: true,
        output: `v${ctx.version} (${ctx.channelLabel})`,
      }),
    },
    {
      name: 'state',
      usage: 'state [field]',
      description: 'Print the full deterministic engine state or a single field.',
      run: (args, ctx) => {
        const field = args[0];
        if (!field) return { ok: true, output: JSON.stringify(ctx.state, null, 2) };
        const entries = new Map<string, unknown>(Object.entries(ctx.state));
        if (!entries.has(field)) return { ok: false, output: `Unknown state field "${field}".` };
        return { ok: true, output: JSON.stringify(entries.get(field), null, 2) };
      },
    },
    {
      name: 'dispatch',
      usage: 'dispatch <ACTION> [json]',
      description: 'Dispatch an allowed engine action directly through the reducer.',
      run: (args, ctx) => {
        const [rawType, ...rest] = args;
        if (!rawType) return { ok: false, output: 'Usage: dispatch <ACTION_TYPE> [jsonPayload]' };
        const actionOrError = parseDispatchAction(
          rawType,
          rest.length > 0 ? rest.join(' ') : undefined
        );
        if (typeof actionOrError === 'string') return { ok: false, output: actionOrError };
        ctx.dispatch(actionOrError);
        return { ok: true, output: `Dispatched ${actionOrError.type}` };
      },
    },
    {
      name: 'inc',
      aliases: ['add'],
      usage: 'inc [amount]',
      description: 'Increment the demo counter by amount (default 1).',
      run: (args, ctx) => {
        const rawAmount = args.at(0);
        const amount = rawAmount !== undefined && rawAmount !== '' ? Number(rawAmount) : 1;
        if (!Number.isFinite(amount)) return { ok: false, output: 'Amount must be a number.' };
        ctx.dispatch({ type: 'INCREMENT_COUNTER', payload: { amount } });
        return { ok: true, output: `Counter incremented by ${Math.trunc(amount)}.` };
      },
    },
    {
      name: 'roll',
      usage: 'roll',
      description: 'Advance the deterministic seeded PRNG (1-100).',
      run: (_args, ctx) => {
        ctx.dispatch({ type: 'ROLL_RANDOM' });
        return { ok: true, output: 'Dispatched ROLL_RANDOM.' };
      },
    },
    {
      name: 'greeting',
      usage: 'greeting <text>',
      description: 'Update the Diagnostics Hub greeting stored in engine state.',
      run: (args, ctx) => {
        const text = args.join(' ').trim();
        if (!text) return { ok: false, output: 'Usage: greeting <text>' };
        ctx.dispatch({ type: 'SET_GREETING', payload: { greeting: text } });
        return { ok: true, output: `Greeting set to "${text}".` };
      },
    },
    {
      name: 'phase',
      usage: 'phase <battle|hello|playground>',
      description: 'Switch the active screen phase.',
      run: (args, ctx) => {
        const key = (args[0] ?? '').toLowerCase();
        const target = lookup(VALID_PHASES, key);
        if (!target) return { ok: false, output: 'Usage: phase <battle|hello|playground>' };
        ctx.dispatch({ type: 'SET_PHASE', payload: { phase: target } });
        return { ok: true, output: `Switched phase to ${target}.` };
      },
    },
    ...createTacticalDebugCommands(),
    {
      name: 'minigame',
      usage: 'minigame [start|cancel]',
      description: 'Launch or cancel the sample game-blind minigame slice.',
      run: (args, ctx) => {
        const sub = (args[0] ?? 'start').toLowerCase();
        if (sub === 'cancel') {
          ctx.dispatch({ type: 'MINIGAME_CANCEL' });
          return { ok: true, output: 'Cancelled active minigame.' };
        }
        ctx.dispatch({ type: 'MINIGAME_START', payload: { kind: 'TAP_COUNTER' } });
        return { ok: true, output: 'Started sample minigame TAP_COUNTER.' };
      },
    },
    {
      name: 'seed',
      usage: 'seed [new-seed]',
      description: 'Show current run seed, or reset the run with a new deterministic seed.',
      run: (args, ctx) => {
        const nextSeed = args[0]?.trim();
        if (!nextSeed) return { ok: true, output: `Current seed: ${ctx.state.seed}` };
        ctx.dispatch({ type: 'RESET_RUN', payload: { seed: nextSeed } });
        return { ok: true, output: `Reset run with seed "${nextSeed}".` };
      },
    },
    {
      name: 'log',
      usage: 'log [category] <message>',
      description: 'Emit a structured entry to the in-app Debug Log.',
      run: (args, ctx) => {
        if (args.length === 0) return { ok: false, output: 'Usage: log [category] <message>' };
        const maybeCat = lookup(VALID_LOG_CATEGORIES, (args[0] ?? '').toLowerCase());
        const category: DebugLogCategory = maybeCat ?? 'console';
        const message = (maybeCat ? args.slice(1) : args).join(' ').trim();
        if (!message) return { ok: false, output: 'Message cannot be empty.' };
        ctx.appendLog('console', message, category);
        return { ok: true, output: `Logged [${category}]: ${message}` };
      },
    },
    {
      name: 'echo',
      usage: 'echo <text>',
      description: 'Echo text back to the console transcript.',
      run: (args) => ({ ok: true, output: args.join(' ') }),
    },
    {
      name: 'reset',
      usage: 'reset [seed]',
      description: 'Reset deterministic engine state to initial values.',
      run: (args, ctx) => {
        const seed = args[0]?.trim();
        ctx.dispatch(seed ? { type: 'RESET_RUN', payload: { seed } } : { type: 'RESET_RUN' });
        return { ok: true, output: seed ? `Run reset with seed "${seed}".` : 'Run reset.' };
      },
    },
    {
      name: 'clear',
      usage: 'clear',
      description: 'Clear the console output transcript.',
      run: () => ({ ok: true, output: '', clearTranscript: true }),
    },
  ];
}
