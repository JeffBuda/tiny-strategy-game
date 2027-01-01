import { useState } from 'react';
import { Crosshair, Grid2x2 } from 'lucide-react';
import { SpritePreviewBadge } from '@/components/battle/SpritePreviewBadge';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { ScrollableList } from '@/components/ui/ScrollableList';
import type { BattleDerivedView, BattleUnitListItemView } from '@/hooks/useBattleDerived';

export interface UnitsDrawerTabProps {
  readonly derived: BattleDerivedView;
  readonly onSelectUnit: (unit: BattleUnitListItemView) => void;
  readonly onOpenRoster: () => void;
}

type UnitsFilter = 'ready' | 'own' | 'all';

function resolveReadinessBadge(
  unit: BattleUnitListItemView
): { readonly label: string; readonly tone: 'success' | 'neutral' } | null {
  if (unit.isActivePlayerUnit && !unit.hasActed && !unit.isLoaded) {
    return { label: 'Ready', tone: 'success' };
  }
  if (unit.isLoaded) return { label: 'Loaded', tone: 'neutral' };
  if (unit.hasActed) return { label: 'Acted', tone: 'neutral' };
  return null;
}

function UnitStatusBadges({ unit }: { readonly unit: BattleUnitListItemView }) {
  const readiness = resolveReadinessBadge(unit);

  return (
    <>
      <StatusBadge tone={unit.owner === 'p1' ? 'danger' : 'action'} compact>
        {unit.ownerLabel}
      </StatusBadge>
      {readiness ? (
        <StatusBadge tone={readiness.tone} compact>
          {readiness.label}
        </StatusBadge>
      ) : null}
      {unit.fuelStatus === 'empty' ? (
        <StatusBadge tone="danger" compact>
          No fuel
        </StatusBadge>
      ) : null}
      {unit.fuelStatus === 'low' ? (
        <StatusBadge tone="caution" compact>
          Low fuel
        </StatusBadge>
      ) : null}
      {unit.ammoStatus === 'empty' ? (
        <StatusBadge tone="danger" compact>
          No ammo
        </StatusBadge>
      ) : null}
      {unit.isSubmerged ? (
        <StatusBadge tone="action" compact>
          Sub
        </StatusBadge>
      ) : null}
      {unit.isStealthed ? (
        <StatusBadge tone="caution" compact>
          Stealth
        </StatusBadge>
      ) : null}
    </>
  );
}

function UnitRowCard({
  unit,
  onSelectUnit,
}: {
  readonly unit: BattleUnitListItemView;
  readonly onSelectUnit: (unit: BattleUnitListItemView) => void;
}) {
  const ammoText = unit.maxAmmo > 0 ? ` · A ${unit.ammo}/${unit.maxAmmo}` : '';

  return (
    <div
      data-testid={`drawer-unit-row-${unit.id}`}
      className={`flex items-center justify-between gap-2 rounded-xl border p-2 ${
        unit.isSelected ? 'border-primary bg-primary/10' : 'border-border bg-muted/40'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <SpritePreviewBadge
          kind="unit"
          id={unit.type}
          faction={unit.factionKey}
          label={unit.name}
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-label font-bold text-foreground">{unit.name}</span>
            <UnitStatusBadges unit={unit} />
          </div>
          <p className="font-mono text-label text-muted-foreground">
            {`HP ${unit.visualHp}/10 · F ${unit.fuel}/${unit.maxFuel}${ammoText} · (${unit.position.x},${unit.position.y})`}
          </p>
        </div>
      </div>

      <ActionButton
        size="sm"
        variant={unit.isSelected ? 'default' : 'outline'}
        data-testid={`btn-focus-unit-${unit.id}`}
        aria-label={`Focus ${unit.name} at ${unit.position.x}, ${unit.position.y}`}
        disabled={unit.isLoaded}
        className="h-9 min-h-[36px] shrink-0"
        onClick={() => onSelectUnit(unit)}
      >
        <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Focus</span>
      </ActionButton>
    </div>
  );
}

export function UnitsDrawerTab({ derived, onSelectUnit, onOpenRoster }: UnitsDrawerTabProps) {
  const [filter, setFilter] = useState<UnitsFilter>('own');

  const ownUnits = derived.unitsList.filter((u) => u.isActivePlayerUnit);
  const readyUnits = ownUnits.filter((u) => !u.hasActed && !u.isLoaded);
  const visibleUnits =
    filter === 'ready' ? readyUnits : filter === 'own' ? ownUnits : derived.unitsList;

  return (
    <div className="flex flex-col gap-3" data-testid="drawer-units-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Unit filter">
          <ActionButton
            size="sm"
            variant={filter === 'ready' ? 'default' : 'outline'}
            aria-pressed={filter === 'ready'}
            data-testid="btn-units-filter-ready"
            className="h-9 min-h-[36px]"
            onClick={() => setFilter('ready')}
          >
            {`Ready (${readyUnits.length})`}
          </ActionButton>
          <ActionButton
            size="sm"
            variant={filter === 'own' ? 'default' : 'outline'}
            aria-pressed={filter === 'own'}
            data-testid="btn-units-filter-own"
            className="h-9 min-h-[36px]"
            onClick={() => setFilter('own')}
          >
            {`${derived.activeFactionLabel} (${ownUnits.length})`}
          </ActionButton>
          <ActionButton
            size="sm"
            variant={filter === 'all' ? 'default' : 'outline'}
            aria-pressed={filter === 'all'}
            data-testid="btn-units-filter-all"
            className="h-9 min-h-[36px]"
            onClick={() => setFilter('all')}
          >
            {`All (${derived.unitsList.length})`}
          </ActionButton>
        </div>

        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-open-roster"
          aria-label="Unit Roster and Terrain Gallery"
          className="h-9 min-h-[36px]"
          onClick={onOpenRoster}
        >
          <Grid2x2 className="h-4 w-4" aria-hidden="true" />
          <span>Unit Roster</span>
        </ActionButton>
      </div>

      {visibleUnits.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/30 p-3 text-label text-muted-foreground">
          {filter === 'ready'
            ? 'All active units have acted this turn. Tap End Turn when ready.'
            : 'No visible units match this filter.'}
        </p>
      ) : (
        <ScrollableList
          aria-label="Battle units list"
          maxHeight="max-h-[42dvh]"
          className="space-y-1.5 pr-1"
        >
          {visibleUnits.map((unit) => (
            <UnitRowCard key={unit.id} unit={unit} onSelectUnit={onSelectUnit} />
          ))}
        </ScrollableList>
      )}
    </div>
  );
}
