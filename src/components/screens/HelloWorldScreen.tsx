import { ActionButton } from '@/components/elements/ActionButton';
import { StatTiles } from '@/components/elements/StatTiles';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import { APP_CONFIG } from '@/lib/appConfig';
import { isControlEnabled } from '@/lib/featureFlags';

export interface HelloWorldScreenProps {
  readonly state: GameState;
  readonly showWipFeatures: boolean;
  readonly onDispatch: (action: GameAction) => void;
  readonly onEmitDebugLog: () => void;
  readonly onEmitConsoleWarn: () => void;
  readonly onEmitConsoleError: () => void;
}

/**
 * Blank-canvas Hello World screen demonstrating the deterministic engine,
 * debug logging, console buffer capture, feature flags, and minigame plugin host.
 * Replace this screen with your own game UI after forking.
 */
export function HelloWorldScreen({
  state,
  showWipFeatures,
  onDispatch,
  onEmitDebugLog,
  onEmitConsoleWarn,
  onEmitConsoleError,
}: HelloWorldScreenProps) {
  const tiles = [
    { label: 'Counter', value: String(state.counter), testId: 'stat-counter' },
    {
      label: 'Last Roll (1-100)',
      value: state.lastRoll === null ? '—' : String(state.lastRoll),
      testId: 'stat-roll',
    },
    { label: 'Seed', value: state.seed, testId: 'stat-seed' },
    { label: 'Elapsed', value: `${Math.floor(state.elapsedSeconds)}s`, testId: 'stat-elapsed' },
    { label: 'Console Cmds', value: String(state.debugCommandsRun), testId: 'stat-commands' },
    {
      label: 'Minigames Won',
      value: String(state.minigames.completedCount),
      testId: 'stat-minigames',
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge tone="action" compact>
            Blank Canvas Starter
          </StatusBadge>
          {isControlEnabled('dev.experimental-banner', showWipFeatures) ? (
            <StatusBadge tone="caution" compact testId="wip-feature-badge">
              WIP Mode Active
            </StatusBadge>
          ) : null}
        </div>
        <h2 data-testid="hello-greeting" className="text-display font-bold text-foreground">
          {state.greeting}
        </h2>
        <p className="text-body text-muted-foreground">
          {APP_CONFIG.description} Use the demo controls below or the Dev Tools drawer to verify the
          deterministic engine, debug console, structured/console logging, version picker, and PWA
          update lifecycle.
        </p>
      </section>

      <StatTiles items={tiles} ariaLabel="Deterministic engine state" />

      <section
        aria-label="Engine demo actions"
        className="space-y-3 rounded-2xl border border-border bg-card p-4"
      >
        <h3 className="text-label font-semibold tracking-wider text-muted-foreground uppercase">
          Engine & Minigame Demo
        </h3>
        <div className="flex flex-wrap gap-2">
          <ActionButton
            variant="default"
            data-testid="btn-open-battle"
            onClick={() => onDispatch({ type: 'SET_PHASE', payload: { phase: 'BATTLE' } })}
          >
            Back to Battle
          </ActionButton>
          <ActionButton
            variant="default"
            data-testid="btn-increment"
            onClick={() => onDispatch({ type: 'INCREMENT_COUNTER' })}
          >
            +1 Counter
          </ActionButton>
          <ActionButton
            variant="secondary"
            data-testid="btn-roll"
            onClick={() => onDispatch({ type: 'ROLL_RANDOM' })}
          >
            Roll Seeded RNG
          </ActionButton>
          <ActionButton
            variant="outline"
            data-testid="btn-open-playground"
            onClick={() => onDispatch({ type: 'SET_PHASE', payload: { phase: 'PLAYGROUND' } })}
          >
            Open Playground
          </ActionButton>
          <ActionButton
            variant="outline"
            data-testid="btn-launch-minigame"
            onClick={() => onDispatch({ type: 'MINIGAME_START', payload: { kind: 'TAP_COUNTER' } })}
          >
            Launch Sample Minigame
          </ActionButton>
        </div>
        {state.minigames.lastOutcome ? (
          <p data-testid="minigame-last-outcome" className="text-label text-success">
            {`Last minigame: ${state.minigames.lastOutcome.status.toUpperCase()} — ${state.minigames.lastOutcome.summary} (+${state.minigames.lastOutcome.score})`}
          </p>
        ) : null}
      </section>

      <section
        aria-label="Diagnostics demo actions"
        className="space-y-3 rounded-2xl border border-border bg-card p-4"
      >
        <h3 className="text-label font-semibold tracking-wider text-muted-foreground uppercase">
          Debug Logging & Console Buffer Demo
        </h3>
        <p className="text-label text-muted-foreground">
          Emit sample entries and inspect them in the Logs tab. Warnings and errors persist across
          page reloads.
        </p>
        <div className="flex flex-wrap gap-2">
          <ActionButton variant="outline" data-testid="btn-emit-debug" onClick={onEmitDebugLog}>
            Emit Debug Log
          </ActionButton>
          <ActionButton variant="outline" data-testid="btn-emit-warn" onClick={onEmitConsoleWarn}>
            Emit console.warn
          </ActionButton>
          <ActionButton variant="outline" data-testid="btn-emit-error" onClick={onEmitConsoleError}>
            Emit console.error
          </ActionButton>
        </div>
      </section>
    </div>
  );
}
