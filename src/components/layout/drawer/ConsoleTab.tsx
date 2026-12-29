import { useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { TextField } from '@/components/elements/InputControls';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { ScrollableList } from '@/components/ui/ScrollableList';
import type { DebugConsoleEntry } from '@/lib/debugConsole/types';

export interface ConsoleTabProps {
  readonly entries: readonly DebugConsoleEntry[];
  readonly history: readonly string[];
  readonly onRunCommand: (line: string) => void;
  readonly onClear: () => void;
}

const QUICK_COMMANDS = ['help', 'version', 'state', 'inc 5', 'roll', 'log ui hello'];

function TranscriptItem({ entry }: { readonly entry: DebugConsoleEntry }) {
  return (
    <div
      data-testid="console-transcript-entry"
      className="rounded-lg border border-border bg-muted/40 p-2.5 text-label"
    >
      <div className="flex items-center justify-between gap-2">
        <code className="font-mono font-semibold text-primary">{`> ${entry.command}`}</code>
        <StatusBadge tone={entry.ok ? 'success' : 'danger'} compact>
          {entry.ok ? 'OK' : 'ERR'}
        </StatusBadge>
      </div>
      {entry.output ? (
        <pre className="mt-1.5 overflow-x-auto font-mono break-words whitespace-pre-wrap text-foreground">
          {entry.output}
        </pre>
      ) : null}
    </div>
  );
}

/** Interactive text input console for debug commands with history navigation and quick presets. */
export function ConsoleTab({ entries, history, onRunCommand, onClear }: ConsoleTabProps) {
  const [input, setInput] = useState('');
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);

  const handleSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (!input.trim()) return;
    onRunCommand(input);
    setInput('');
    setHistoryIndex(null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (history.length === 0) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const next = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(next);
      setInput(history[next] ?? '');
    } else if (event.key === 'ArrowDown' && historyIndex !== null) {
      event.preventDefault();
      const next = historyIndex + 1;
      if (next >= history.length) {
        setHistoryIndex(null);
        setInput('');
      } else {
        setHistoryIndex(next);
        setInput(history[next] ?? '');
      }
    }
  };

  return (
    <div className="space-y-3" data-testid="debug-console-tab">
      <div className="flex flex-wrap gap-1.5" aria-label="Quick commands">
        {QUICK_COMMANDS.map((cmd) => (
          <ActionButton key={cmd} variant="outline" size="sm" onClick={() => onRunCommand(cmd)}>
            {cmd}
          </ActionButton>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <TextField
          ariaLabel="Debug command input"
          testId="debug-console-input"
          value={input}
          onChange={setInput}
          onKeyDown={handleKeyDown}
          placeholder='Type a command (e.g. "help", "inc 5", "state")'
          className="font-mono"
        />
        <ActionButton type="submit" variant="default" data-testid="debug-console-run">
          Run
        </ActionButton>
      </form>

      <div className="flex items-center justify-between">
        <StatusBadge tone="neutral" compact>{`${entries.length} outputs`}</StatusBadge>
        <ActionButton variant="ghost" size="sm" disabled={entries.length === 0} onClick={onClear}>
          Clear
        </ActionButton>
      </div>

      <ScrollableList
        role="log"
        aria-label="Debug console output"
        maxHeight="max-h-[320px]"
        className="space-y-2 pr-1"
      >
        {entries.length === 0 ? (
          <p className="text-body text-muted-foreground">
            Transcript cleared. Run &quot;help&quot; to list available commands.
          </p>
        ) : (
          [...entries].reverse().map((entry) => <TranscriptItem key={entry.id} entry={entry} />)
        )}
      </ScrollableList>
    </div>
  );
}
