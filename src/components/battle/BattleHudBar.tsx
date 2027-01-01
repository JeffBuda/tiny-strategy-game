import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  EyeOff,
  FastForward,
  Flag,
  Package,
  Rocket,
  Shield,
  SkipForward,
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
  readonly onFocusNextUnit: () => void;
  readonly onFocusPrevUnit: () => void;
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
      className="flex min-w-0 items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2 py-1 text-label"
    >
      <Shield className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span className="truncate font-semibold text-foreground">{derived.cursorTerrainLabel}</span>
      <span className="shrink-0 font-mono text-warning">
        {renderDefenseStars(derived.cursorDefenseStars)}
      </span>
      {derived.cursorCapturable && derived.cursorCapturePoints !== null ? (
        <span className="shrink-0 font-mono text-muted-foreground">
          {`${derived.cursorCapturePoints}/${derived.cursorCaptureMax}`}
        </span>
      ) : null}
    </div>
  );
}

function UnitInfoCard({
  derived,
  pendingUnitId,
}: {
  readonly derived: BattleDerivedView;
  readonly pendingUnitId: string | null;
}) {
  const unit = derived.inspectedUnit;
  if (!unit) {
    return (
      <div
        data-testid="hud-unit-card"
        className="flex min-w-0 items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2 py-1 text-label"
      >
        <span className="truncate font-semibold text-muted-foreground">Tap unit or facility</span>
      </div>
    );
  }
  const ammoText = unit.maxAmmo > 0 ? ` · A${unit.ammo}/${unit.maxAmmo}` : '';
  return (
    <div
      data-testid="hud-unit-card"
      className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2 py-1 text-label"
    >
      <span className="truncate font-semibold text-foreground">{unit.name}</span>
      <span className="shrink-0 font-mono text-muted-foreground">
        {`HP${unit.visualHp} · F${unit.fuel}/${unit.maxFuel}${ammoText}`}
      </span>
      {unit.fuelStatus === 'empty' ? (
        <StatusBadge tone="danger" compact testId="hud-unit-fuel-badge">
          No fuel
        </StatusBadge>
      ) : null}
      {unit.fuelStatus === 'low' ? (
        <StatusBadge tone="caution" compact testId="hud-unit-fuel-badge">
          Low fuel
        </StatusBadge>
      ) : null}
      {unit.ammoStatus === 'empty' ? (
        <StatusBadge tone="danger" compact testId="hud-unit-ammo-badge">
          No ammo
        </StatusBadge>
      ) : null}
      {pendingUnitId === unit.id ? (
        <StatusBadge tone="caution" compact testId="hud-unit-moved-badge">
          Moved
        </StatusBadge>
      ) : null}
      {unit.hasActed ? (
        <StatusBadge tone="neutral" compact>
          Wait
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
    </div>
  );
}

const CTA_PRIMARY_CLASS =
  'h-12 min-h-[48px] flex-1 rounded-xl px-4 text-body font-bold shadow-md shadow-primary/30 ring-1 ring-primary/40 sm:h-11 sm:min-h-[44px] sm:flex-none sm:px-5';
const CTA_DESTRUCTIVE_CLASS =
  'h-12 min-h-[48px] flex-1 rounded-xl px-4 text-body font-bold shadow-md shadow-destructive/30 ring-1 ring-destructive/40 sm:h-11 sm:min-h-[44px] sm:flex-none sm:px-5';
const CTA_SECONDARY_CLASS =
  'h-12 min-h-[48px] flex-1 rounded-xl border border-border/90 bg-secondary/85 px-3.5 text-body font-semibold text-foreground shadow-xs hover:bg-accent sm:h-11 sm:min-h-[44px] sm:flex-none';
const CTA_OUTLINE_CLASS =
  'h-12 min-h-[48px] flex-1 rounded-xl border border-border/90 bg-card/90 px-3.5 text-body font-semibold text-foreground shadow-xs hover:bg-accent sm:h-11 sm:min-h-[44px] sm:flex-none';
const CTA_NAV_CLASS =
  'h-12 min-h-[48px] w-full gap-1 rounded-xl border border-border/90 bg-secondary/80 px-2 text-[13px] font-semibold text-foreground shadow-xs hover:bg-accent sm:h-11 sm:min-h-[44px] sm:w-auto sm:px-3.5 sm:text-body';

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
            size="default"
            variant={p.selectedForUnload ? 'default' : 'outline'}
            disabled={!p.canUnloadNow}
            data-testid={`btn-unload-${p.unitId}`}
            className="h-11 min-h-[44px] rounded-xl px-3.5 text-body font-semibold"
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
          size="lg"
          variant="default"
          data-testid="btn-battle-capture"
          className={CTA_PRIMARY_CLASS}
          onClick={() => onDispatch({ type: 'BATTLE_CAPTURE' })}
        >
          <Flag className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Capture</span>
        </ActionButton>
      ) : null}

      {derived.canFireSilo && !derived.isSiloTargeting ? (
        <ActionButton
          size="lg"
          variant="destructive"
          data-testid="btn-battle-silo"
          className={CTA_DESTRUCTIVE_CLASS}
          onClick={() => onDispatch({ type: 'BATTLE_START_SILO' })}
        >
          <Rocket className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Fire Silo</span>
        </ActionButton>
      ) : null}

      {derived.canConfirmSilo ? (
        <ActionButton
          size="lg"
          variant="destructive"
          data-testid="btn-battle-confirm-silo"
          className={CTA_DESTRUCTIVE_CLASS}
          onClick={() => onDispatch({ type: 'BATTLE_CONFIRM_SILO' })}
        >
          <Rocket className="h-4 w-4 shrink-0" aria-hidden="true" />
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
          size="lg"
          variant="secondary"
          data-testid="btn-battle-supply"
          className={CTA_SECONDARY_CLASS}
          onClick={() => onDispatch({ type: 'BATTLE_SUPPLY' })}
        >
          <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Supply</span>
        </ActionButton>
      ) : null}

      {derived.canSubmergeToggle ? (
        <ActionButton
          size="lg"
          variant="secondary"
          data-testid="btn-battle-dive"
          className={CTA_SECONDARY_CLASS}
          onClick={() => onDispatch({ type: 'BATTLE_TOGGLE_SUBMERGE' })}
        >
          <Waves className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{derived.selectedUnit?.isSubmerged ? 'Surface' : 'Dive'}</span>
        </ActionButton>
      ) : null}

      {derived.canStealthToggle ? (
        <ActionButton
          size="lg"
          variant="secondary"
          data-testid="btn-battle-stealth"
          className={CTA_SECONDARY_CLASS}
          onClick={() => onDispatch({ type: 'BATTLE_TOGGLE_STEALTH' })}
        >
          <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{derived.selectedUnit?.isStealthed ? 'Uncloak' : 'Stealth'}</span>
        </ActionButton>
      ) : null}
    </>
  );
}

function AiTurnButtons({
  derived,
  isGameOver,
  onDispatch,
}: {
  readonly derived: BattleDerivedView;
  readonly isGameOver: boolean;
  readonly onDispatch: (action: GameAction) => void;
}) {
  if (!derived.isActivePlayerAi || isGameOver) return null;
  const nextSpeed = derived.aiSpeed === 'normal' ? 'fast' : 'normal';
  return (
    <>
      <ActionButton
        size="lg"
        variant={derived.aiSpeed === 'fast' ? 'default' : 'outline'}
        data-testid="btn-ai-speed"
        className={derived.aiSpeed === 'fast' ? CTA_PRIMARY_CLASS : CTA_OUTLINE_CLASS}
        onClick={() => onDispatch({ type: 'BATTLE_SET_AI_SPEED', payload: { speed: nextSpeed } })}
      >
        <FastForward className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{derived.aiSpeed === 'fast' ? '2×' : '1×'}</span>
      </ActionButton>
      <ActionButton
        size="lg"
        variant="secondary"
        data-testid="btn-ai-skip"
        className={CTA_SECONDARY_CLASS}
        onClick={() => onDispatch({ type: 'BATTLE_SKIP_AI_TURN' })}
      >
        <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Skip AI</span>
      </ActionButton>
    </>
  );
}

function shouldEmphasizeWait(battle: BattleState, derived: BattleDerivedView): boolean {
  return (
    battle.tactical.pendingAction !== null &&
    !derived.canFire &&
    !derived.canCapture &&
    !derived.canFireSilo &&
    !derived.canConfirmSilo
  );
}

function hasContextActions(derived: BattleDerivedView, isGameOver: boolean): boolean {
  const flags: readonly boolean[] = [
    derived.isActivePlayerAi && !isGameOver,
    derived.canFire,
    derived.canCapture,
    derived.canFireSilo && !derived.isSiloTargeting,
    derived.canConfirmSilo,
    derived.canSupply,
    derived.canSubmergeToggle,
    derived.canStealthToggle,
    derived.canWait,
    derived.canCancel,
  ];
  return flags.some(Boolean);
}

function CoreTurnActions({
  derived,
  blocked,
  onDispatch,
  onFocusPrevUnit,
  onFocusNextUnit,
}: {
  readonly derived: BattleDerivedView;
  readonly blocked: boolean;
  readonly onDispatch: (action: GameAction) => void;
  readonly onFocusPrevUnit: () => void;
  readonly onFocusNextUnit: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Turn and unit navigation controls"
      data-testid="battle-core-cta-row"
      className="grid w-full grid-cols-[1fr_1fr_1.3fr] items-stretch gap-2 sm:flex sm:w-auto sm:items-center"
    >
      <ActionButton
        size="lg"
        variant="outline"
        data-testid="btn-prev-unit"
        aria-label="Prev Unit — focus previous assigned unit"
        title="Focus previous assigned unit"
        disabled={blocked || derived.prevAssignedUnit === null}
        className={CTA_NAV_CLASS}
        onClick={onFocusPrevUnit}
      >
        <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">Prev Unit</span>
      </ActionButton>
      <ActionButton
        size="lg"
        variant="outline"
        data-testid="btn-next-unit"
        aria-label="Next Unit — focus next unit to be assigned"
        title="Focus next unit to be assigned"
        disabled={blocked || derived.nextReadyUnit === null}
        className={CTA_NAV_CLASS}
        onClick={onFocusNextUnit}
      >
        <span className="truncate">Next Unit</span>
        <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </ActionButton>
      <ActionButton
        size="lg"
        variant="default"
        data-testid="btn-battle-end-turn"
        className="h-12 min-h-[48px] w-full gap-1.5 rounded-xl px-3.5 text-body font-bold shadow-md ring-1 shadow-primary/30 ring-primary/40 sm:h-11 sm:min-h-[44px] sm:w-auto sm:px-5"
        disabled={blocked}
        onClick={() => onDispatch({ type: 'BATTLE_END_TURN' })}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">End Turn</span>
      </ActionButton>
    </div>
  );
}

function TacticalActions({
  battle,
  derived,
  onDispatch,
  onFocusNextUnit,
  onFocusPrevUnit,
}: BattleHudBarProps) {
  const isGameOver = battle.tactical.winState.isGameOver;
  const emphasizeWait = shouldEmphasizeWait(battle, derived);
  const showContextRow = hasContextActions(derived, isGameOver);
  const blocked = isGameOver || derived.isActivePlayerAi;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      {showContextRow ? (
        <div
          data-testid="battle-context-cta-row"
          className="flex flex-wrap items-stretch gap-2 sm:items-center"
        >
          <AiTurnButtons derived={derived} isGameOver={isGameOver} onDispatch={onDispatch} />

          {derived.canFire ? (
            <ActionButton
              size="lg"
              variant="destructive"
              data-testid="btn-battle-fire"
              className={CTA_DESTRUCTIVE_CLASS}
              onClick={() => onDispatch({ type: 'BATTLE_ATTACK' })}
            >
              <Crosshair className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formatFireButtonLabel(derived)}</span>
            </ActionButton>
          ) : null}

          <ObjectiveActions derived={derived} onDispatch={onDispatch} />
          <UtilityActions derived={derived} onDispatch={onDispatch} />

          {derived.canWait ? (
            <ActionButton
              size="lg"
              variant={emphasizeWait ? 'default' : 'secondary'}
              data-testid="btn-battle-wait"
              className={emphasizeWait ? CTA_PRIMARY_CLASS : CTA_SECONDARY_CLASS}
              onClick={() => onDispatch({ type: 'BATTLE_WAIT' })}
            >
              Wait
            </ActionButton>
          ) : null}

          {derived.canCancel ? (
            <ActionButton
              size="lg"
              variant="outline"
              data-testid="btn-battle-cancel"
              className={CTA_OUTLINE_CLASS}
              onClick={() => onDispatch({ type: 'BATTLE_CANCEL' })}
            >
              <Undo2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{derived.canUndo ? 'Undo' : 'Cancel'}</span>
            </ActionButton>
          ) : null}
        </div>
      ) : null}

      <CoreTurnActions
        derived={derived}
        blocked={blocked}
        onDispatch={onDispatch}
        onFocusPrevUnit={onFocusPrevUnit}
        onFocusNextUnit={onFocusNextUnit}
      />
    </div>
  );
}

export function BattleHudBar({
  battle,
  derived,
  onDispatch,
  onFocusNextUnit,
  onFocusPrevUnit,
}: BattleHudBarProps) {
  return (
    <section
      aria-label="Tactical unit and terrain HUD"
      data-testid="battle-hud-bar"
      className="shrink-0 border-t border-border bg-card/95 px-3 py-2.5 backdrop-blur-xs"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center sm:gap-2">
            <TerrainInfoCard derived={derived} />
            <UnitInfoCard
              derived={derived}
              pendingUnitId={battle.tactical.pendingAction?.unitId ?? null}
            />
          </div>
          <TacticalActions
            battle={battle}
            derived={derived}
            onDispatch={onDispatch}
            onFocusNextUnit={onFocusNextUnit}
            onFocusPrevUnit={onFocusPrevUnit}
          />
        </div>

        {derived.cargoPassengers.length > 0 ? (
          <CargoUnloadPills passengers={derived.cargoPassengers} onDispatch={onDispatch} />
        ) : null}

        <p data-testid="battle-status-line" className="truncate text-label text-muted-foreground">
          {battle.statusMessage}
        </p>
      </div>
    </section>
  );
}
