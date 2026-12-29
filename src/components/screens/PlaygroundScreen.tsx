import { useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { TextField } from '@/components/elements/InputControls';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';

export interface PlaygroundScreenProps {
  readonly state: GameState;
  readonly onDispatch: (action: GameAction) => void;
}

/** Second screen phase demonstrating exhaustive `GamePhase` wiring across engine and UI. */
export function PlaygroundScreen({ state, onDispatch }: PlaygroundScreenProps) {
  const [greetingDraft, setGreetingDraft] = useState(state.greeting);
  const [seedDraft, setSeedDraft] = useState(state.seed);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <StatusBadge tone="action" compact>
            Phase: PLAYGROUND
          </StatusBadge>
          <ActionButton
            variant="outline"
            size="sm"
            data-testid="btn-back-hello"
            onClick={() => onDispatch({ type: 'SET_PHASE', payload: { phase: 'HELLO' } })}
          >
            Back to Hello World
          </ActionButton>
        </div>

        <div className="space-y-2">
          <p className="text-label font-medium text-muted-foreground">Update Greeting</p>
          <div className="flex gap-2">
            <TextField
              ariaLabel="Greeting text"
              testId="playground-greeting-input"
              value={greetingDraft}
              onChange={setGreetingDraft}
            />
            <ActionButton
              data-testid="playground-greeting-save"
              onClick={() =>
                onDispatch({ type: 'SET_GREETING', payload: { greeting: greetingDraft } })
              }
            >
              Apply
            </ActionButton>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-label font-medium text-muted-foreground">
            Reset with Deterministic Seed
          </p>
          <div className="flex gap-2">
            <TextField
              ariaLabel="Deterministic run seed"
              testId="playground-seed-input"
              value={seedDraft}
              onChange={setSeedDraft}
              className="font-mono"
            />
            <ActionButton
              variant="secondary"
              data-testid="playground-seed-apply"
              onClick={() => onDispatch({ type: 'RESET_RUN', payload: { seed: seedDraft } })}
            >
              Reset Seed
            </ActionButton>
          </div>
        </div>
      </section>
    </div>
  );
}
