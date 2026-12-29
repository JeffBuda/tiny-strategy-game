import { useState } from 'react';
import { Flame, Grid2x2, RotateCcw, Wrench } from 'lucide-react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import { BattleCanvas } from '@/components/battle/BattleCanvas';
import { BattleHudBar } from '@/components/battle/BattleHudBar';
import { SpriteRosterGallery } from '@/components/battle/SpriteRosterGallery';
import { ActionButton } from '@/components/elements/ActionButton';
import { ProgressMeter } from '@/components/elements/ProgressMeter';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import { useAtlasBitmaps } from '@/hooks/useAtlasBitmaps';
import { useBattleDerived } from '@/hooks/useBattleDerived';
import { isControlEnabled } from '@/lib/featureFlags';

export interface BattleScreenProps {
  readonly state: GameState;
  readonly showWipFeatures: boolean;
  readonly onDispatch: (action: GameAction) => void;
}

const FACTION_LABELS: Readonly<Record<string, string>> = {
  crimson: 'Crimson',
  cobalt: 'Cobalt',
  amber: 'Amber',
  emerald: 'Emerald',
};

export function BattleScreen({ state, showWipFeatures, onDispatch }: BattleScreenProps) {
  const [scale, setScale] = useState<ZoomScale>(STATE_VISUALS.defaultScale);
  const [showRoster, setShowRoster] = useState(false);
  const { battle } = state;
  const atlasState = useAtlasBitmaps();
  const derived = useBattleDerived(battle);
  const activeEco = battle.economies[battle.activeFaction];
  const factionLabel = FACTION_LABELS[battle.activeFaction] ?? battle.activeFaction;

  if (showRoster) {
    return <SpriteRosterGallery onClose={() => setShowRoster(false)} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3">
      {/* Top Tactical Command Strip */}
      <section
        aria-label="Turn status and integer zoom controls"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            tone={battle.activeFaction === 'crimson' ? 'danger' : 'action'}
            compact
            testId="battle-faction-badge"
          >
            {`Day ${battle.day} · ${factionLabel}`}
          </StatusBadge>
          <StatusBadge tone="neutral" compact testId="battle-funds-badge" className="font-mono">
            {`${activeEco.funds}G`}
          </StatusBadge>
          {activeEco.coPowerActive ? (
            <StatusBadge tone="caution" compact testId="battle-firedup-badge">
              {'FIRED UP!'}
            </StatusBadge>
          ) : null}
          {isControlEnabled('dev.experimental-banner', showWipFeatures) ? (
            <StatusBadge tone="caution" compact testId="wip-feature-badge">
              WIP Mode Active
            </StatusBadge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* CO Power meter or trigger */}
          <div className="flex items-center gap-2">
            {derived.canActivateCoPower ? (
              <ActionButton
                size="sm"
                variant="default"
                data-testid="btn-co-power"
                onClick={() => onDispatch({ type: 'BATTLE_ACTIVATE_CO_POWER' })}
              >
                <Flame className="h-4 w-4" aria-hidden="true" />
                <span>{'CO Power!'}</span>
              </ActionButton>
            ) : (
              <div className="w-28">
                <ProgressMeter label="CO" value={derived.coMeterPercent} max={100} />
              </div>
            )}
          </div>

          {/* 1x / 2x / 3x Integer Zoom Toggles */}
          <div className="flex items-center gap-1" role="group" aria-label="Integer zoom scale">
            {STATE_VISUALS.allowedScales.map((z) => (
              <ActionButton
                key={z}
                size="sm"
                variant={scale === z ? 'default' : 'outline'}
                data-testid={`btn-zoom-${z}x`}
                aria-pressed={scale === z}
                onClick={() => setScale(z)}
              >
                {`${z}×`}
              </ActionButton>
            ))}
          </div>

          <ActionButton
            size="sm"
            variant="outline"
            data-testid="btn-battle-reset"
            aria-label="Reset skirmish"
            onClick={() => onDispatch({ type: 'BATTLE_RESET' })}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </ActionButton>

          <ActionButton
            size="sm"
            variant="outline"
            data-testid="btn-open-roster"
            aria-label="Open Sprite and Terrain Roster"
            onClick={() => setShowRoster(true)}
          >
            <Grid2x2 className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Roster</span>
          </ActionButton>

          <ActionButton
            size="sm"
            variant="outline"
            data-testid="btn-open-diagnostics"
            aria-label="Open Diagnostics Hub"
            onClick={() => onDispatch({ type: 'SET_PHASE', payload: { phase: 'HELLO' } })}
          >
            <Wrench className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Diagnostics</span>
          </ActionButton>
        </div>
      </section>

      {/* Victory Banner */}
      {battle.winner ? (
        <section
          data-testid="battle-winner-banner"
          className="flex items-center justify-between gap-3 rounded-2xl border border-success-border bg-success-bg p-3 text-success"
        >
          <p className="text-title font-bold">
            {`${FACTION_LABELS[battle.winner] ?? battle.winner} Victory!`}
          </p>
          <ActionButton
            size="sm"
            variant="default"
            onClick={() => onDispatch({ type: 'BATTLE_RESET' })}
          >
            Play Again
          </ActionButton>
        </section>
      ) : null}

      {/* 6-Layer Animated Integer-Scaled Canvas */}
      <BattleCanvas
        battle={battle}
        derived={derived}
        atlas={atlasState.atlas}
        scale={scale}
        onDispatch={onDispatch}
      />

      {/* Safe-Area Bottom Unit / Terrain / Action HUD */}
      <BattleHudBar battle={battle} derived={derived} onDispatch={onDispatch} />
    </div>
  );
}
