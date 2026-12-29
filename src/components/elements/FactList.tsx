export interface Fact {
  readonly label: string;
  readonly value: string;
}

export interface FactListProps {
  readonly facts: readonly Fact[];
  readonly ariaLabel: string;
}

export function FactList({ facts, ariaLabel }: FactListProps) {
  return (
    <dl aria-label={ariaLabel} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {facts.map((fact) => (
        <div key={fact.label} className="rounded-lg border border-border bg-muted/40 px-3 py-2">
          <dt className="text-label text-muted-foreground">{fact.label}</dt>
          <dd className="font-mono text-body font-medium text-foreground">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
