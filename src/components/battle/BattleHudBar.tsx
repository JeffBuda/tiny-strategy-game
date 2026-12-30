import {
  Crosshair,
  EyeOff,
  Flag,
  Package,
  Rocket,
  Shield,
  Undo2,
  Waves,
  Wrench,
} from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { BattleState } from '@/engine/battle.types';
import type { GameAction } from '@/engine/gameStateMachine.types';
import type { BattleDerivedView, CargoPassengerView } from '@/hooks/useBattleDerived';

export interface BattleHudBarProps {
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly onDispatch: (action: GameAction) => void;
}

function renderDefenseStars(count: number): string {
  return count > 0 ? '★'.repeat(count) : '—';
}

function formatFireButtonLabel(derived: BattleDerivedView): string {
  const forecast = derived.lockedForecast;
  if (!forecast) return 'Fire';
  const minP = Math.round(forecast.preview.minAttackerDamage);
  const maxP = Math.round(forecast.preview.maxAttackerDamage);
  const expP = Math.round(forecast.preview.expectedAttackerDamage);
  const dmg = !forecast.luckEnabled || minP === maxP ? `-${expP}%` : `-${minP}..${maxP}%`;
  const weapon = forecast.preview.attackerWeapon === 'secondary' ? '2nd' : '1st';
  const counter = forecast.preview.willCounter
    ? ` ↩${Math.round(forecast.preview.expectedCounterDamage)}%`
    : '';
  return `Fire ${dmg}${counter} (${weapon})`;
}

function TerrainInfoCard({ derived }: { readonly derived: BattleDerivedView }) {
  return (
    <div
      data-testid="hud-terrain-card"
      className="rounded-xl border border-border bg-muted/60 px-3 py-2"
    >
      <div className="flex items-center gap-1.5 text-label font-semibold text-foreground">
        <Shield className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        <span>{derived.cursorTerrainLabel}</span>
      </div>
      <p className="font-mono text-label text-warning">
        {`DEF ${renderDefenseStars(derived.cursorDefenseStars)}`}
      </p>
      {derived.cursorCapturable && derived.cursorCapturePoints !== null ? (
        <p className="text-label text-muted-foreground">
          {`CAP ${derived.cursorCapturePoints}/${derived.cursorCaptureMax}`}
        </p>
      ) : null}
    </div>
  );
}

function UnitInfoCard({ derived }: { readonly derived: BattleDerivedView }) {
  const unit = derived.inspectedUnit;
  if (!unit) {
    return (
      <div
        data-testid="hud-unit-card"
        className="rounded-xl border border-border bg-muted/60 px-3 py-2"
      >
        <p className="text-label font-semibold text-foreground">No Unit</p>
        <p className="text-label text-muted-foreground">Tap a unit or facility</p>
      </div>
    );
  }
  const ammoText = unit.maxAmmo > 0 ? ` · A ${unit.ammo}/${unit.maxAmmo}` : '';
  return (
    <div
      data-testid="hud-unit-card"
      className="rounded-xl border border-border bg-muted/60 px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-label font-semibold text-foreground">{unit.name}</span>
        {unit.hasActed ? (
          <StatusBadge tone="neutral" compact>
            Wait
          </StatusBadge>
        ) : null}
        {unit.isSubmerged ? (
          <StatusBadge tone="action" compact>
            Submerged
          </StatusBadge>
        ) : null}
        {unit.isStealthed ? (
          <StatusBadge tone="caution" compact>
            Stealth
          </StatusBadge>
        ) : null}
      </div>
      <p className="font-mono text-label text-muted-foreground">
        {`HP ${unit.visualHp}/10 · F ${unit.fuel}/${unit.maxFuel}${ammoText}`}
      </p>
    </div>
  );
}

function CargoUnloadPills({
  passengers,
  onDispatch,
}: {
  readonly passengers: readonly CargoPassengerView[];
  readonly onDispatch: (action: GameAction) => void;
}) {
  if (passengers.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="hud-cargo-bar">
      <span className="inline-flex items-center gap-1 text-label font-semibold text-muted-foreground">
        <Package className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Cargo:</span>
      </span>
      {passengers.map((p) => {
        const nested = p.nestedCount > 0 ? ` (+${p.nestedCount})` : '';
        return (
          <ActionButton
            key={p.unitId}
            size="sm"
            variant={p.selectedForUnload ? 'default' : 'outline'}
            disabled={!p.canUnloadNow}
            data-testid={`btn-unload-${p.unitId}`}
            onClick={() =>
              onDispatch({ type: 'BATTLE_START_UNLOAD', payload: { cargoUnitId: p.unitId } })
            }
          >
            {`Unload ${p.shortName}${nested}`}
          </ActionButton>
        );
      })}
    </div>
  );
}

function ObjectiveActions({
  derived,
  onDispatch,
}: {
  readonly derived: BattleDerivedView;
  readonly onDispatch: (action: GameAction) => void;
}) {
  return (
    <>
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

      {derived.canFireSilo && !derived.isSiloTargeting ? (
        <ActionButton
          variant="destructive"
          data-testid="btn-battle-silo"
          onClick={() => onDispatch({ type: 'BATTLE_START_SILO' })}
        >
          <Rocket className="h-4 w-4" aria-hidden="true" />
          <span>Fire Silo</span>
        </ActionButton>
      ) : null}

      {derived.canConfirmSilo ? (
        <ActionButton
          variant="destructive"
          data-testid="btn-battle-confirm-silo"
          onClick={() => onDispatch({ type: 'BATTLE_CONFIRM_SILO' })}
        >
          <Rocket className="h-4 w-4" aria-hidden="true" />
          <span>Confirm Launch</span>
        </ActionButton>
      ) : null}
    </>
  );
}

function UtilityActions({
  derived,
  onDispatch,
}: {
  readonly derived: BattleDerivedView;
  readonly onDispatch: (action: GameAction) => void;
}) {
  return (
    <>
      {derived.canSupply ? (
        <ActionButton
          variant="secondary"
          data-testid="btn-battle-supply"
          onClick={() => onDispatch({ type: 'BATTLE_SUPPLY' })}
        >
          <Wrench className="h-4 w-4" aria-hidden="true" />
          <span>Supply</span>
        </ActionButton>
      ) : null}

      {derived.canSubmergeToggle ? (
        <ActionButton
          variant="secondary"
          data-testid="btn-battle-dive"
          onClick={() => onDispatch({ type: 'BATTLE_TOGGLE_SUBMERGE' })}
        >
          <Waves className="h-4 w-4" aria-hidden="true" />
          <span>{derived.selectedUnit?.isSubmerged ? 'Surface' : 'Dive'}</span>
        </ActionButton>
      ) : null}

      {derived.canStealthToggle ? (
        <ActionButton
          variant="secondary"
          data-testid="btn-battle-stealth"
          onClick={() => onDispatch({ type: 'BATTLE_TOGGLE_STEALTH' })}
        >
          <EyeOff className="h-4 w-4" aria-hidden="true" />
          <span>{derived.selectedUnit?.isStealthed ? 'Uncloak' : 'Stealth'}</span>
        </ActionButton>
      ) : null}
    </>
  );
}

function TacticalActions({ battle, derived, onDispatch }: BattleHudBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {derived.canFire ? (
        <ActionButton
          variant="destructive"
          data-testid="btn-battle-fire"
          onClick={() => onDispatch({ type: 'BATTLE_ATTACK' })}
        >
          <Crosshair className="h-4 w-4" aria-hidden="true" />
          <span>{formatFireButtonLabel(derived)}</span>
        </ActionButton>
      ) : null}

      <ObjectiveActions derived={derived} onDispatch={onDispatch} />
      <UtilityActions derived={derived} onDispatch={onDispatch} />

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
          <span>{derived.canUndo ? 'Undo' : 'Cancel'}</span>
        </ActionButton>
      ) : null}

      <ActionButton
        variant="default"
        data-testid="btn-battle-end-turn"
        disabled={battle.tactical.winState.isGameOver || derived.isActivePlayerAi}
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

      {derived.cargoPassengers.length > 0 ? (
        <div className="mt-2 border-t border-border pt-2">
          <CargoUnloadPills passengers={derived.cargoPassengers} onDispatch={onDispatch} />
        </div>
      ) : null}

      <p
        data-testid="battle-status-line"
        className="mt-2 truncate text-label text-muted-foreground"
      >
        {battle.statusMessage}
      </p>
    </section>
  );
}
