import { Crosshair, Flag, Shield, Undo2, Waves } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { BattleState } from '@/engine/battle.types';
import type { GameAction } from '@/engine/gameStateMachine.types';
import type { BattleDerivedView } from '@/hooks/useBattleDerived';

export interface BattleHudBarProps {
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly onDispatch: (action: GameAction) => void;
}

function renderDefenseStars(count: number): string {
  return count > 0 ? '★'.repeat(count) : '—';
}

function TerrainInfoCard({ derived }: { readonly derived: BattleDerivedView }) {
  const { cursorTile, cursorTerrain } = derived;
  return (
    <div
      data-testid="hud-terrain-card"
      className="rounded-xl border border-border bg-muted/60 px-3 py-2"
    >
      <div className="flex items-center gap-1.5 text-label font-semibold text-foreground">
        <Shield className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        <span>{cursorTerrain?.label ?? 'Terrain'}</span>
      </div>
      <p className="font-mono text-label text-warning">
        {`DEF ${renderDefenseStars(cursorTerrain?.defense ?? 0)}`}
      </p>
      {cursorTile && cursorTerrain?.capturable ? (
        <p className="text-label text-muted-foreground">{`CAP ${cursorTile.capturePoints}/20`}</p>
      ) : null}
    </div>
  );
}

function UnitInfoCard({ derived }: { readonly derived: BattleDerivedView }) {
  const { inspectedUnit, inspectedUnitSpec } = derived;
  if (!inspectedUnit || !inspectedUnitSpec) {
    return (
      <div
        data-testid="hud-unit-card"
        className="rounded-xl border border-border bg-muted/60 px-3 py-2"
      >
        <p className="text-label font-semibold text-foreground">No Unit</p>
        <p className="text-label text-muted-foreground">Tap a friendly unit</p>
      </div>
    );
  }
  return (
    <div
      data-testid="hud-unit-card"
      className="rounded-xl border border-border bg-muted/60 px-3 py-2"
    >
      <div className="flex items-center gap-1.5">
        <span className="text-label font-semibold text-foreground">{inspectedUnitSpec.label}</span>
        {inspectedUnit.acted ? (
          <StatusBadge tone="neutral" compact>
            Wait
          </StatusBadge>
        ) : null}
      </div>
      <p className="font-mono text-label text-muted-foreground">
        {`HP ${inspectedUnit.hp}/10 · F ${inspectedUnit.fuel} · A ${inspectedUnit.ammo}`}
      </p>
    </div>
  );
}

function TacticalActions({ battle, derived, onDispatch }: BattleHudBarProps) {
  const { lockedForecast } = derived;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {derived.canFire && lockedForecast ? (
        <ActionButton
          variant="destructive"
          data-testid="btn-battle-fire"
          onClick={() => onDispatch({ type: 'BATTLE_ATTACK' })}
        >
          <Crosshair className="h-4 w-4" aria-hidden="true" />
          <span>{`Fire (-${lockedForecast.damagePercent}%)`}</span>
        </ActionButton>
      ) : null}

      {derived.canCapture ? (
        <ActionButton
          variant="default"
          data-testid="btn-battle-capture"
          onClick={() => onDispatch({ type: 'BATTLE_CAPTURE' })}
        >
          <Flag className="h-4 w-4" aria-hidden="true" />
          <span>Capture</span>
        </ActionButton>
      ) : null}

      {derived.canDive ? (
        <ActionButton
          variant="secondary"
          data-testid="btn-battle-dive"
          onClick={() => onDispatch({ type: 'BATTLE_TOGGLE_DIVE' })}
        >
          <Waves className="h-4 w-4" aria-hidden="true" />
          <span>{derived.selectedUnit?.submerged ? 'Surface' : 'Dive'}</span>
        </ActionButton>
      ) : null}

      {derived.canWait ? (
        <ActionButton
          variant="secondary"
          data-testid="btn-battle-wait"
          onClick={() => onDispatch({ type: 'BATTLE_WAIT' })}
        >
          Wait
        </ActionButton>
      ) : null}

      {derived.canCancel ? (
        <ActionButton
          variant="outline"
          data-testid="btn-battle-cancel"
          onClick={() => onDispatch({ type: 'BATTLE_CANCEL' })}
        >
          <Undo2 className="h-4 w-4" aria-hidden="true" />
          <span>Undo</span>
        </ActionButton>
      ) : null}

      <ActionButton
        variant="default"
        data-testid="btn-battle-end-turn"
        disabled={battle.winner !== null}
        onClick={() => onDispatch({ type: 'BATTLE_END_TURN' })}
      >
        End Turn
      </ActionButton>
    </div>
  );
}

export function BattleHudBar({ battle, derived, onDispatch }: BattleHudBarProps) {
  return (
    <section
      aria-label="Tactical unit and terrain HUD"
      data-testid="battle-hud-bar"
      className="rounded-2xl border border-border bg-card/95 p-3 shadow-sm"
      style={{ paddingBottom: 'calc(var(--sab) + 0.75rem)' }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-4">
          <TerrainInfoCard derived={derived} />
          <UnitInfoCard derived={derived} />
        </div>
        <TacticalActions battle={battle} derived={derived} onDispatch={onDispatch} />
      </div>

      <p
        data-testid="battle-status-line"
        className="mt-2 truncate text-label text-muted-foreground"
      >
        {battle.statusMessage}
      </p>
    </section>
  );
}
