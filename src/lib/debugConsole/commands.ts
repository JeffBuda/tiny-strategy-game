import { isAiDifficultyId, isAiStrategyId } from '@/engine/ai/index';
import type { BattlePlayerId } from '@/engine/battle.types';
import { COMMANDS, isCommandType } from '@/engine/commands';
import type { GameAction, GamePhase } from '@/engine/gameStateMachine.types';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import { computeBattleStateHash, exportBattleReplayJson } from '@/engine/tacticsSession';
import {
  getTutorialMissionByOrder,
  isTutorialMissionId,
  TUTORIAL_MISSIONS,
} from '@/engine/tutorials/index';
import type { DebugLogCategory } from '@/lib/debugLog';
import { isRecord, lookup } from '@/lib/records';
import type { DebugCommandDef, DebugCommandResult } from './types';

const VALID_PHASES: Readonly<Record<string, GamePhase>> = {
  battle: 'BATTLE',
  hello: 'HELLO',
  playground: 'PLAYGROUND',
};

const VALID_PLAYERS: Readonly<Record<string, BattlePlayerId>> = {
  p1: 'p1',
  crimson: 'p1',
  red: 'p1',
  p2: 'p2',
  cobalt: 'p2',
  blue: 'p2',
  p3: 'p3',
  amber: 'p3',
  yellow: 'p3',
  p4: 'p4',
  emerald: 'p4',
  green: 'p4',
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
  BATTLE_STEP_AI: { type: 'BATTLE_STEP_AI' },
  BATTLE_SKIP_AI_TURN: { type: 'BATTLE_SKIP_AI_TURN' },
  BATTLE_WAIT: { type: 'BATTLE_WAIT' },
  BATTLE_CAPTURE: { type: 'BATTLE_CAPTURE' },
  BATTLE_TOGGLE_SUBMERGE: { type: 'BATTLE_TOGGLE_SUBMERGE' },
  BATTLE_TOGGLE_STEALTH: { type: 'BATTLE_TOGGLE_STEALTH' },
  BATTLE_SUPPLY: { type: 'BATTLE_SUPPLY' },
  BATTLE_CANCEL: { type: 'BATTLE_CANCEL' },
  BATTLE_SURRENDER: { type: 'BATTLE_SURRENDER' },
  BATTLE_RESET: { type: 'BATTLE_RESET' },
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

function runAiDebugCommand(
  args: readonly string[],
  ctx: Parameters<DebugCommandDef['run']>[1]
): DebugCommandResult {
  const sub = (args[0] ?? 'status').toLowerCase();
  if (sub === 'step') {
    ctx.dispatch({ type: 'BATTLE_STEP_AI' });
    return { ok: true, output: 'Stepped AI FSM by 1 command.' };
  }
  if (sub === 'skip') {
    ctx.dispatch({ type: 'BATTLE_SKIP_AI_TURN' });
    return { ok: true, output: 'Resolved active AI turn.' };
  }
  if (sub === 'speed') {
    const speed = args[1]?.toLowerCase() === 'fast' ? 'fast' : 'normal';
    ctx.dispatch({ type: 'BATTLE_SET_AI_SPEED', payload: { speed } });
    return { ok: true, output: `AI speed set to ${speed}.` };
  }
  if (sub === 'set') {
    const playerId = lookup(VALID_PLAYERS, (args[1] ?? '').toLowerCase());
    const mode = (args[2] ?? '').toLowerCase();
    if (!playerId)
      return {
        ok: false,
        output:
          'Usage: ai set <p1..p4> <human|balanced|blitz|fortress> [recruit|tactical|commander]',
      };
    if (mode === 'human') {
      ctx.dispatch({
        type: 'BATTLE_SET_CONTROLLER',
        payload: { playerId, controller: { kind: 'human' } },
      });
      return { ok: true, output: `Set ${playerId} to Human.` };
    }
    const strategy = isAiStrategyId(mode) ? mode : 'balanced';
    const rawDiff = (args[3] ?? 'tactical').toLowerCase();
    const difficulty = isAiDifficultyId(rawDiff) ? rawDiff : 'tactical';
    ctx.dispatch({
      type: 'BATTLE_SET_CONTROLLER',
      payload: { playerId, controller: { kind: 'ai', strategy, difficulty } },
    });
    return { ok: true, output: `Set ${playerId} to AI (${strategy} / ${difficulty}).` };
  }
  const active = ctx.state.battle.tactical.activePlayerId;
  const ctrl = ctx.state.battle.controllers[active];
  const mem = ctx.state.battle.aiMemories[active];
  const rememberedCount = Object.keys(mem.lastSeenEnemies).length;
  return {
    ok: true,
    output: `Active ${active}: ${ctrl.kind === 'human' ? 'human' : `${ctrl.strategy}/${ctrl.difficulty}`} | FSM phase=${ctx.state.battle.aiFsm.phase} | rememberedEnemies=${rememberedCount}`,
  };
}

function createTacticalDebugCommands(): readonly DebugCommandDef[] {
  return [
    {
      name: 'ai',
      usage: 'ai [status|step|skip|speed|set]',
      description: 'Inspect or control the standalone AI FSMs and per-faction controllers.',
      run: runAiDebugCommand,
    },
    {
      name: 'highlight',
      usage: 'highlight [unitId...|clear]',
      description: 'Toggle golden objective highlight FX on one or more unit IDs.',
      run: (args, ctx) => {
        if (args.length === 0 || args[0]?.toLowerCase() === 'clear') {
          ctx.dispatch({ type: 'BATTLE_SET_HIGHLIGHTS', payload: { unitIds: [] } });
          return { ok: true, output: 'Cleared unit highlights.' };
        }
        ctx.dispatch({ type: 'BATTLE_SET_HIGHLIGHTS', payload: { unitIds: args } });
        return { ok: true, output: `Highlighted: ${args.join(', ')}` };
      },
    },
    {
      name: 'hp',
      usage: 'hp <unitId> <1-10>',
      description: 'Set a unit visual HP (1-10) to preview Low-HP smoke & badge.',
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
      usage: 'spawn <unitId> <player> <x> <y>',
      description: 'Spawn any of the 24 config unit types at tile (x,y).',
      run: (args, ctx) => {
        const config = getTacticalConfig();
        const unitType = (args[0] ?? '').toLowerCase();
        const playerId = lookup(VALID_PLAYERS, (args[1] ?? '').toLowerCase());
        const x = Number(args[2]);
        const y = Number(args[3]);
        if (!config.units[unitType] || !playerId || !Number.isInteger(x) || !Number.isInteger(y)) {
          return {
            ok: false,
            output: `Usage: spawn <unitId> <p1|p2|p3|p4|crimson|cobalt|amber|emerald> <x> <y>`,
          };
        }
        ctx.dispatch({ type: 'BATTLE_DEBUG_SPAWN', payload: { unitType, playerId, x, y } });
        return { ok: true, output: `Spawned ${playerId} ${unitType} at (${x},${y}).` };
      },
    },
    {
      name: 'weather',
      usage: 'weather <clear|rain|snow>',
      description: 'Switch active battlefield weather.',
      run: (args, ctx) => {
        const config = getTacticalConfig();
        const weather = (args[0] ?? '').toLowerCase();
        if (!config.weather[weather]) {
          return { ok: false, output: `Usage: weather <${config.weatherIds.join('|')}>` };
        }
        ctx.dispatch({ type: 'BATTLE_SET_WEATHER', payload: { weather } });
        return { ok: true, output: `Weather set to ${weather}.` };
      },
    },
    {
      name: 'fow',
      usage: 'fow <on|off>',
      description: 'Toggle Fog of War shroud on the active battle.',
      run: (args, ctx) => {
        const flag = (args[0] ?? '').toLowerCase();
        const enabled =
          flag === 'on' ? true : flag === 'off' ? false : !ctx.state.battle.tactical.fogOfWar;
        ctx.dispatch({ type: 'BATTLE_DEBUG_SET_FOW', payload: { enabled } });
        return { ok: true, output: `Fog of War ${enabled ? 'enabled' : 'disabled'}.` };
      },
    },
    {
      name: 'funds',
      usage: 'funds <player> <amount>',
      description: 'Set faction treasury funds.',
      run: (args, ctx) => {
        const playerId = lookup(VALID_PLAYERS, (args[0] ?? '').toLowerCase());
        const amount = Number(args[1]);
        if (!playerId || !Number.isFinite(amount)) {
          return { ok: false, output: 'Usage: funds <p1|p2|p3|p4|crimson|cobalt> <amount>' };
        }
        ctx.dispatch({ type: 'BATTLE_DEBUG_SET_FUNDS', payload: { playerId, amount } });
        return {
          ok: true,
          output: `Set ${playerId} funds to ${Math.max(0, Math.trunc(amount))}G.`,
        };
      },
    },
    {
      name: 'produce',
      usage: 'produce <unitId> <factoryId>',
      description: 'Produce a unit at an owned factory, airport, or port.',
      run: (args, ctx) => {
        const unitType = (args[0] ?? '').toLowerCase();
        const factoryId = args[1]?.trim();
        if (!unitType || !factoryId)
          return { ok: false, output: 'Usage: produce <unitId> <factoryId>' };
        ctx.dispatch({ type: 'BATTLE_PRODUCE_UNIT', payload: { factoryId, unitType } });
        return { ok: true, output: `Dispatched PRODUCE_UNIT ${unitType} at ${factoryId}.` };
      },
    },
    {
      name: 'silo',
      usage: 'silo <x> <y>',
      description: 'Launch Missile Silo with selected capturer at target (x, y).',
      run: (args, ctx) => {
        const x = Number(args[0]);
        const y = Number(args[1]);
        if (!Number.isInteger(x) || !Number.isInteger(y)) {
          return { ok: false, output: 'Usage: silo <x> <y>' };
        }
        ctx.dispatch({ type: 'BATTLE_CONFIRM_SILO', payload: { targetCoord: { x, y } } });
        return { ok: true, output: `Dispatched silo strike at (${x},${y}).` };
      },
    },
    {
      name: 'hash',
      usage: 'hash',
      description: 'Print deterministic SHA-256 state hash of the tactical engine.',
      run: (_args, ctx) => ({
        ok: true,
        output: computeBattleStateHash(ctx.state.battle),
      }),
    },
    {
      name: 'replay',
      usage: 'replay',
      description: 'Print portable replay JSON for the current battle.',
      run: (_args, ctx) => ({
        ok: true,
        output: exportBattleReplayJson(ctx.state.battle),
      }),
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
      description: 'Reset the active skirmish map to Day 1.',
      run: (_args, ctx) => {
        ctx.dispatch({ type: 'BATTLE_RESET' });
        return { ok: true, output: 'Reset skirmish map.' };
      },
    },
  ];
}

function createTutorialDebugCommand(): DebugCommandDef {
  return {
    name: 'tutorial',
    usage: 'tutorial [list|start <1..7|id>|exit|complete <1..7|id>]',
    description: 'Inspect, launch, exit, or mark tutorial campaign missions completed.',
    run: (args, ctx) => {
      const sub = (args[0] ?? 'list').toLowerCase();
      if (sub === 'list') {
        const completed = new Set(ctx.state.tutorial.completedMissionIds);
        const lines = TUTORIAL_MISSIONS.map(
          (m) => `${completed.has(m.id) ? '[x]' : '[ ]'} ${m.order}. ${m.title} (${m.id})`
        );
        return {
          ok: true,
          output: `Tutorial (${completed.size}/${TUTORIAL_MISSIONS.length}):\n${lines.join('\n')}`,
        };
      }
      if (sub === 'exit') {
        ctx.dispatch({ type: 'TUTORIAL_EXIT_TO_SKIRMISH' });
        return { ok: true, output: 'Exited tutorial to skirmish.' };
      }
      if (sub === 'start' || sub === 'complete') {
        const raw = args[1] ?? '';
        const num = Number(raw);
        const mission =
          Number.isInteger(num) && num >= 1
            ? getTutorialMissionByOrder(num)
            : isTutorialMissionId(raw)
              ? (TUTORIAL_MISSIONS.find((m) => m.id === raw) ?? null)
              : null;
        if (!mission) {
          return { ok: false, output: `Unknown tutorial mission "${raw}". Use 1..7.` };
        }
        if (sub === 'complete') {
          ctx.dispatch({ type: 'TUTORIAL_MARK_COMPLETED', payload: { missionId: mission.id } });
          return {
            ok: true,
            output: `Marked Mission ${mission.order} (${mission.title}) complete.`,
          };
        }
        ctx.dispatch({ type: 'TUTORIAL_START_MISSION', payload: { missionId: mission.id } });
        return { ok: true, output: `Started Mission ${mission.order}: ${mission.title}.` };
      }
      return {
        ok: false,
        output: 'Usage: tutorial [list|start <1..7|id>|exit|complete <1..7|id>]',
      };
    },
  };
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
    createTutorialDebugCommand(),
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
