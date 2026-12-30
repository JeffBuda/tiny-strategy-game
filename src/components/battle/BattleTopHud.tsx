import {
  Bot,
  Building2,
  CloudRain,
  Coins,
  HelpCircle,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { GameState } from '@/engine/gameStateMachine.types';
import type { BattleDerivedView } from '@/hooks/useBattleDerived';
import { isControlEnabled } from '@/lib/featureFlags';

export interface BattleTopHudProps {
  readonly state: GameState;
  readonly derived: BattleDerivedView;
  readonly showWipFeatures: boolean;
  readonly onOpenHelp: () => void;
}

export function BattleTopHud({ state, derived, showWipFeatures, onOpenHelp }: BattleTopHudProps) {
  const { battle } = state;
  const factionTone = derived.activePlayerId === 'p1' ? 'danger' : 'action';

  return (
    <header
      data-testid="top-hud-bar"
      className="z-30 shrink-0 border-b border-border bg-card/95 backdrop-blur-xs"
      style={{ paddingTop: 'var(--sat)' }}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <StatusBadge tone={factionTone} compact testId="battle-faction-badge">
              {`Day ${battle.tactical.turn} · ${derived.activeFactionLabel}`}
            </StatusBadge>
            <h1
              data-testid="hud-title"
              className="truncate text-body font-bold text-foreground sm:text-title"
            >
              {battle.mapName}
            </h1>
            {derived.isActivePlayerAi && !battle.tactical.winState.isGameOver ? (
              <StatusBadge tone="caution" compact testId="battle-ai-badge">
                <Bot className="mr-1 inline h-3 w-3" aria-hidden="true" />
                {derived.activeControllerLabel}
              </StatusBadge>
            ) : null}
            {battle.tactical.fogOfWar ? (
              <StatusBadge tone="caution" compact testId="battle-fow-badge">
                FoW
              </StatusBadge>
            ) : null}
            {!battle.tactical.luckEnabled ? (
              <StatusBadge tone="neutral" compact testId="battle-chess-badge">
                Chess
              </StatusBadge>
            ) : null}
            {isControlEnabled('dev.experimental-banner', showWipFeatures) ? (
              <StatusBadge tone="caution" compact testId="wip-feature-badge">
                WIP
              </StatusBadge>
            ) : null}
          </div>

          <ActionButton
            size="sm"
            variant="secondary"
            data-testid="btn-battle-help"
            aria-label="Open Context-Sensitive Help and Field Manual"
            className="h-9 min-h-[36px] shrink-0 rounded-full px-3"
            onClick={onOpenHelp}
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>Help</span>
          </ActionButton>
        </div>

        <div
          aria-label="Key battle statistics"
          className="flex flex-wrap items-center gap-1.5 text-label"
        >
          <StatusBadge
            tone="neutral"
            compact
            testId="battle-funds-badge"
            className="inline-flex items-center gap-1 font-mono"
          >
            <Coins className="h-3 w-3 text-warning" aria-hidden="true" />
            <span>{`${derived.activeFunds}G`}</span>
          </StatusBadge>

          <StatusBadge
            tone="success"
            compact
            testId="battle-income-badge"
            className="inline-flex items-center gap-1 font-mono"
          >
            <TrendingUp className="h-3 w-3" aria-hidden="true" />
            <span>{`+${derived.activeIncome}G`}</span>
          </StatusBadge>

          <StatusBadge
            tone="neutral"
            compact
            testId="battle-units-badge"
            className="inline-flex items-center gap-1 font-mono"
          >
            <ShieldCheck className="h-3 w-3 text-primary" aria-hidden="true" />
            <span>{`${derived.activeReadyUnitCount}/${derived.activeUnitCount} Ready`}</span>
          </StatusBadge>

          <StatusBadge
            tone="neutral"
            compact
            testId="battle-properties-badge"
            className="inline-flex items-center gap-1 font-mono"
          >
            <Building2 className="h-3 w-3 text-primary" aria-hidden="true" />
            <span>{`${derived.activePropertyCount} Prop`}</span>
          </StatusBadge>

          <StatusBadge
            tone="neutral"
            compact
            testId="battle-weather-badge"
            className="inline-flex items-center gap-1"
          >
            <CloudRain className="h-3 w-3" aria-hidden="true" />
            <span>{derived.weatherLabel}</span>
          </StatusBadge>
        </div>
      </div>
    </header>
  );
}
