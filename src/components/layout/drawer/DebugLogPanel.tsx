import { useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { SelectField } from '@/components/elements/InputControls';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { ScrollableList } from '@/components/ui/ScrollableList';
import { useDebugLog } from '@/hooks/useDebugLog';
import {
  DEBUG_LOG_FILTER_OPTIONS,
  clearDebugLog,
  debugLogToText,
  filterDebugLog,
  formatDebugTimestamp,
  type DebugLogEntry,
  type DebugLogFilter,
} from '@/lib/debugLog';
import { CopyTextButton } from './CopyTextButton';

export const MAX_RENDERED_DEBUG_ROWS = 200;

export interface DebugLogPanelProps {
  readonly entries: readonly DebugLogEntry[];
  readonly onClear: () => void;
}

function DebugRow({ entry }: { readonly entry: DebugLogEntry }) {
  return (
    <div
      data-testid="debug-log-entry"
      className="rounded-lg border border-border bg-muted/40 p-2 text-label"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-muted-foreground">
          {formatDebugTimestamp(entry.timestampMs)}
        </span>
        <StatusBadge tone="neutral" compact className="font-bold">
          {entry.label}
        </StatusBadge>
      </div>
      <p className="mt-1 font-mono break-words text-foreground">{entry.text}</p>
    </div>
  );
}

export function DebugLogPanel({ entries, onClear }: DebugLogPanelProps) {
  const [filter, setFilter] = useState<DebugLogFilter>('all');
  const visible = filterDebugLog(entries, filter);
  const handleFilterChange = (next: string): void => {
    const match = DEBUG_LOG_FILTER_OPTIONS.find((option) => option.value === next);
    if (match) setFilter(match.value);
  };

  return (
    <section aria-label="Structured debug log" className="space-y-2" data-testid="debug-log">
      <h3 className="text-label font-semibold tracking-wider text-muted-foreground uppercase">
        Structured Debug Log
      </h3>
      <SelectField
        ariaLabel="Filter debug log by category"
        value={filter}
        onChange={handleFilterChange}
        options={DEBUG_LOG_FILTER_OPTIONS}
      />
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="neutral" compact>
          {`${String(visible.length)} lines`}
        </StatusBadge>
        <CopyTextButton
          label="Copy Debug Log"
          disabled={visible.length === 0}
          getText={() => debugLogToText(visible)}
        />
        <ActionButton variant="ghost" size="sm" disabled={entries.length === 0} onClick={onClear}>
          Clear
        </ActionButton>
      </div>
      {visible.length === 0 ? (
        <p className="text-body text-muted-foreground">No debug lines yet</p>
      ) : (
        <ScrollableList
          aria-label="Debug log lines"
          maxHeight="max-h-[240px]"
          className="space-y-1.5 pr-1"
        >
          {visible
            .slice(-MAX_RENDERED_DEBUG_ROWS)
            .reverse()
            .map((entry) => (
              <DebugRow key={entry.id} entry={entry} />
            ))}
        </ScrollableList>
      )}
    </section>
  );
}

export function DebugLogSection() {
  const entries = useDebugLog();
  return <DebugLogPanel entries={entries} onClear={clearDebugLog} />;
}
