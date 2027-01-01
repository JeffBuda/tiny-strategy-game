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
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5 px-2.5 py-2 sm:px-3">
        <div
          data-testid="top-hud-primary-row"
          className="flex flex-nowrap items-center justify-between gap-2"
        >
          <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden sm:gap-2">
            <StatusBadge
              tone={factionTone}
              compact
              testId="battle-faction-badge"
              className="shrink-0 whitespace-nowrap"
            >
              {`Day ${battle.tactical.turn} · ${derived.activeFactionLabel}`}
            </StatusBadge>
            <h1
              data-testid="hud-title"
              className="min-w-0 truncate text-body font-bold text-foreground sm:text-title"
            >
              {battle.mapName}
            </h1>
            {derived.isActivePlayerAi && !battle.tactical.winState.isGameOver ? (
              <StatusBadge
                tone="caution"
                compact
                testId="battle-ai-badge"
                className="shrink-0 whitespace-nowrap"
              >
                <Bot className="mr-1 inline h-3 w-3" aria-hidden="true" />
                {derived.activeControllerLabel}
              </StatusBadge>
            ) : null}
            {battle.tactical.fogOfWar ? (
              <StatusBadge
                tone="caution"
                compact
                testId="battle-fow-badge"
                className="shrink-0 whitespace-nowrap"
              >
                FoW
              </StatusBadge>
            ) : null}
            {!battle.tactical.luckEnabled ? (
              <StatusBadge
                tone="neutral"
                compact
                testId="battle-chess-badge"
                className="shrink-0 whitespace-nowrap"
              >
                Chess
              </StatusBadge>
            ) : null}
            {isControlEnabled('dev.experimental-banner', showWipFeatures) ? (
              <StatusBadge
                tone="caution"
                compact
                testId="wip-feature-badge"
                className="shrink-0 whitespace-nowrap"
              >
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
          data-testid="top-hud-stats-row"
          aria-label="Key battle statistics"
          className="flex flex-nowrap items-center gap-1 overflow-hidden text-[11px] sm:gap-1.5 sm:text-label"
        >
          <StatusBadge
            tone="neutral"
            compact
            testId="battle-funds-badge"
            className="inline-flex shrink-0 items-center gap-0.5 px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap sm:gap-1 sm:px-2 sm:text-label"
          >
            <Coins className="hidden h-3 w-3 text-warning min-[390px]:inline" aria-hidden="true" />
            <span>{`${derived.activeFunds}G`}</span>
          </StatusBadge>

          <StatusBadge
            tone="success"
            compact
            testId="battle-income-badge"
            className="inline-flex shrink-0 items-center gap-0.5 px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap sm:gap-1 sm:px-2 sm:text-label"
          >
            <TrendingUp className="hidden h-3 w-3 min-[390px]:inline" aria-hidden="true" />
            <span>{`+${derived.activeIncome}G`}</span>
          </StatusBadge>

          <StatusBadge
            tone="neutral"
            compact
            testId="battle-units-badge"
            className="inline-flex shrink-0 items-center gap-0.5 px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap sm:gap-1 sm:px-2 sm:text-label"
          >
            <ShieldCheck
              className="hidden h-3 w-3 text-primary min-[390px]:inline"
              aria-hidden="true"
            />
            <span>{`${derived.activeReadyUnitCount}/${derived.activeUnitCount} Ready`}</span>
          </StatusBadge>

          <StatusBadge
            tone="neutral"
            compact
            testId="battle-properties-badge"
            className="inline-flex shrink-0 items-center gap-0.5 px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap sm:gap-1 sm:px-2 sm:text-label"
          >
            <Building2
              className="hidden h-3 w-3 text-primary min-[390px]:inline"
              aria-hidden="true"
            />
            <span>{`${derived.activePropertyCount} Prop`}</span>
          </StatusBadge>

          <StatusBadge
            tone="neutral"
            compact
            testId="battle-weather-badge"
            className="inline-flex shrink-0 items-center gap-0.5 px-1.5 py-0.5 text-[11px] whitespace-nowrap sm:gap-1 sm:px-2 sm:text-label"
          >
            <CloudRain className="hidden h-3 w-3 min-[390px]:inline" aria-hidden="true" />
            <span>{derived.weatherLabel}</span>
          </StatusBadge>
        </div>
      </div>
    </header>
  );
}
