import { StatusBadge } from '@/components/elements/StatusBadge';
import { ScrollableList } from '@/components/ui/ScrollableList';
import type { BattleLogCategory, BattleLogEntryView } from '@/hooks/useBattleDerived';

export interface BattleLogPanelProps {
  readonly entries: readonly BattleLogEntryView[];
}

function categoryTone(category: BattleLogCategory) {
  switch (category) {
    case 'combat':
      return 'danger' as const;
    case 'capture':
      return 'success' as const;
    case 'production':
      return 'action' as const;
    case 'turn':
      return 'caution' as const;
    case 'move':
    case 'utility':
      return 'neutral' as const;
  }
}

function categoryLabel(category: BattleLogCategory): string {
  switch (category) {
    case 'combat':
      return 'Combat';
    case 'capture':
      return 'Capture';
    case 'production':
      return 'Deploy';
    case 'turn':
      return 'Turn';
    case 'move':
      return 'Move';
    case 'utility':
      return 'Action';
  }
}

export function BattleLogPanel({ entries }: BattleLogPanelProps) {
  if (entries.length === 0) {
    return (
      <div
        data-testid="battle-log-panel"
        className="rounded-xl border border-border bg-muted/30 p-3 text-label text-muted-foreground"
      >
        No battle actions yet. Move a unit, capture a property, or end your turn to record history.
      </div>
    );
  }

  return (
    <div data-testid="battle-log-panel" className="space-y-2">
      <div className="flex items-center justify-between">
        <StatusBadge tone="neutral" compact>{`${entries.length} events`}</StatusBadge>
      </div>
      <ScrollableList
        aria-label="Battle action history"
        maxHeight="max-h-[38dvh]"
        className="space-y-1.5 pr-1"
      >
        {[...entries].reverse().map((entry) => (
          <div
            key={entry.id}
            data-testid="battle-log-entry"
            className="flex items-start justify-between gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2 text-label"
          >
            <div className="min-w-0">
              <p className="font-medium text-foreground">{entry.text}</p>
              <p className="font-mono text-muted-foreground">
                {`Day ${entry.turn} · ${entry.actorLabel}`}
              </p>
            </div>
            <StatusBadge tone={categoryTone(entry.category)} compact className="shrink-0">
              {categoryLabel(entry.category)}
            </StatusBadge>
          </div>
        ))}
      </ScrollableList>
    </div>
  );
}
