export interface StatTile {
  readonly label: string;
  readonly value: string;
  readonly testId?: string;
}

export interface StatTilesProps {
  readonly items: readonly StatTile[];
  readonly ariaLabel: string;
}

export function StatTiles({ items, ariaLabel }: StatTilesProps) {
  return (
    <div role="list" aria-label={ariaLabel} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.label}
          role="listitem"
          className="rounded-xl border border-border bg-muted/40 p-3"
        >
          <p className="text-label text-muted-foreground">{item.label}</p>
          <p
            data-testid={item.testId}
            className="mt-1 font-mono text-title font-semibold text-foreground tabular-nums"
          >
            {item.value}
          </p>
        </div>
      ))}
    </div>
  );
}
