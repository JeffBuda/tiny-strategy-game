import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { ScrollableList } from '@/components/ui/ScrollableList';
import { formatDebugTimestamp } from '@/lib/debugLog';
import type { LogEntry } from '@/lib/logStorage';
import { isRecord } from '@/lib/records';
import { ConsoleBufferSection } from './ConsoleBufferPanel';
import { CopyTextButton } from './CopyTextButton';
import { DebugLogSection } from './DebugLogPanel';

export interface LogTabProps {
  readonly stateEntries: readonly LogEntry[];
  readonly onClearStateLogs: () => void;
  readonly getDiagnosticBundle: () => string;
}

function actionLabel(action: unknown): string {
  if (isRecord(action) && typeof action.type === 'string') return action.type;
  return 'ACTION';
}

function StateTransitionRow({ entry }: { readonly entry: LogEntry }) {
  const keys = Object.keys(entry.stateDiff);
  return (
    <div
      data-testid="state-log-entry"
      className="rounded-lg border border-border bg-muted/40 p-2 text-label"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-muted-foreground">
          {`#${entry.seq} ${formatDebugTimestamp(entry.timestampMs)}`}
        </span>
        <StatusBadge tone="action" compact className="font-mono font-bold">
          {actionLabel(entry.action)}
        </StatusBadge>
      </div>
      <p className="mt-1 font-mono text-foreground">
        {entry.fromPhase === entry.toPhase
          ? `Changed: ${keys.join(', ') || '(none)'}`
          : `${entry.fromPhase} -> ${entry.toPhase} (${keys.join(', ')})`}
      </p>
    </div>
  );
}

/** Unified diagnostics tab: State Transition Log + Structured Debug Log + Browser Console Buffer. */
export function LogTab({ stateEntries, onClearStateLogs, getDiagnosticBundle }: LogTabProps) {
  return (
    <div className="space-y-5" data-testid="log-tab">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
        <div>
          <p className="text-body font-medium text-foreground">Diagnostic Report</p>
          <p className="text-label text-muted-foreground">
            Copies version, device, state, transitions, debug log, and console buffer.
          </p>
        </div>
        <CopyTextButton label="Copy Full Report" getText={getDiagnosticBundle} />
      </div>

      <section aria-label="Engine state transitions" className="space-y-2">
        <h3 className="text-label font-semibold tracking-wider text-muted-foreground uppercase">
          Engine State Log
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="neutral" compact>{`${stateEntries.length} transitions`}</StatusBadge>
          <ActionButton
            variant="ghost"
            size="sm"
            disabled={stateEntries.length === 0}
            onClick={onClearStateLogs}
          >
            Clear
          </ActionButton>
        </div>
        {stateEntries.length === 0 ? (
          <p className="text-body text-muted-foreground">No state transitions logged yet</p>
        ) : (
          <ScrollableList
            aria-label="Engine state transition log"
            maxHeight="max-h-[200px]"
            className="space-y-1.5 pr-1"
          >
            {[...stateEntries]
              .slice(-50)
              .reverse()
              .map((entry) => (
                <StateTransitionRow key={`${entry.seq}-${entry.timestampMs}`} entry={entry} />
              ))}
          </ScrollableList>
        )}
      </section>

      <DebugLogSection />
      <ConsoleBufferSection />
    </div>
  );
}
