import { useCallback, useState } from 'react';
import {
  Bot,
  CloudRain,
  Download,
  FastForward,
  Grid2x2,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import { BattleCanvas } from '@/components/battle/BattleCanvas';
import { BattleHudBar } from '@/components/battle/BattleHudBar';
import { MatchSetupSheet } from '@/components/battle/MatchSetupSheet';
import { ProductionSheet } from '@/components/battle/ProductionSheet';
import { SpriteRosterGallery } from '@/components/battle/SpriteRosterGallery';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import { getReplayExportText } from '@/game/tacticsAdapter';
import { useAtlasBitmaps } from '@/hooks/useAtlasBitmaps';
import { useBattleDerived, type BattleDerivedView } from '@/hooks/useBattleDerived';
import { APP_CONFIG } from '@/lib/appConfig';
import { isControlEnabled } from '@/lib/featureFlags';
import { shareOrDownload } from '@/lib/shareOrDownload';

export interface BattleScreenProps {
  readonly state: GameState;
  readonly showWipFeatures: boolean;
  readonly onDispatch: (action: GameAction) => void;
}

function StatusBadgesStrip({
  state,
  derived,
  showWipFeatures,
}: {
  readonly state: GameState;
  readonly derived: BattleDerivedView;
  readonly showWipFeatures: boolean;
}) {
  const { battle } = state;
  const factionTone = derived.activePlayerId === 'p1' ? 'danger' : 'action';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge tone={factionTone} compact testId="battle-faction-badge">
        {`Day ${battle.tactical.turn} · ${derived.activeFactionLabel}`}
      </StatusBadge>
      <StatusBadge tone="neutral" compact testId="battle-funds-badge" className="font-mono">
        {`${derived.activeFunds}G`}
      </StatusBadge>
      <StatusBadge tone="neutral" compact testId="battle-weather-badge">
        <CloudRain className="mr-1 inline h-3 w-3" aria-hidden="true" />
        {derived.weatherLabel}
      </StatusBadge>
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
          WIP Mode Active
        </StatusBadge>
      ) : null}
    </div>
  );
}

function VictorySummaryBanner({
  derived,
  reason,
  onExportReplay,
  onReset,
}: {
  readonly derived: BattleDerivedView;
  readonly reason: string | null;
  readonly onExportReplay: () => void;
  readonly onReset: () => void;
}) {
  return (
    <section
      data-testid="battle-winner-banner"
      className="flex flex-col gap-2 rounded-2xl border border-success-border bg-success-bg p-3 text-success sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <p className="text-title font-bold">
          {`${derived.winnerLabel ?? 'Match'} Victory${reason ? ` — ${reason}` : ''}`}
        </p>
        <p className="font-mono text-label">
          {derived.playerScores
            .map((p) => `${p.label}: ${p.score}${p.eliminated ? ' (Out)' : ''}`)
            .join(' · ')}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-export-replay"
          onClick={onExportReplay}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Export Replay</span>
        </ActionButton>
        <ActionButton size="sm" variant="default" onClick={onReset}>
          Play Again
        </ActionButton>
      </div>
    </section>
  );
}

function AiTurnControls({
  derived,
  onDispatch,
}: {
  readonly derived: BattleDerivedView;
  readonly onDispatch: (action: GameAction) => void;
}) {
  if (!derived.isActivePlayerAi) return null;
  const nextSpeed = derived.aiSpeed === 'normal' ? 'fast' : 'normal';
  return (
    <div className="flex items-center gap-1.5">
      <ActionButton
        size="sm"
        variant={derived.aiSpeed === 'fast' ? 'default' : 'outline'}
        data-testid="btn-ai-speed"
        onClick={() => onDispatch({ type: 'BATTLE_SET_AI_SPEED', payload: { speed: nextSpeed } })}
      >
        <FastForward className="h-4 w-4" aria-hidden="true" />
        <span>{derived.aiSpeed === 'fast' ? '2×' : '1×'}</span>
      </ActionButton>
      <ActionButton
        size="sm"
        variant="secondary"
        data-testid="btn-ai-skip"
        onClick={() => onDispatch({ type: 'BATTLE_SKIP_AI_TURN' })}
      >
        <SkipForward className="h-4 w-4" aria-hidden="true" />
        <span>Skip AI</span>
      </ActionButton>
    </div>
  );
}

function TopControlBar({
  scale,
  derived,
  isGameOver,
  onScale,
  onOpenSetup,
  onReset,
  onOpenRoster,
  onOpenDiagnostics,
  onDispatch,
}: {
  readonly scale: ZoomScale;
  readonly derived: BattleDerivedView;
  readonly isGameOver: boolean;
  readonly onScale: (next: ZoomScale) => void;
  readonly onOpenSetup: () => void;
  readonly onReset: () => void;
  readonly onOpenRoster: () => void;
  readonly onOpenDiagnostics: () => void;
  readonly onDispatch: (action: GameAction) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!isGameOver ? <AiTurnControls derived={derived} onDispatch={onDispatch} /> : null}

      <div className="flex items-center gap-1" role="group" aria-label="Integer zoom scale">
        {STATE_VISUALS.allowedScales.map((z) => (
          <ActionButton
            key={z}
            size="sm"
            variant={scale === z ? 'default' : 'outline'}
            data-testid={`btn-zoom-${z}x`}
            aria-pressed={scale === z}
            onClick={() => onScale(z)}
          >
            {`${z}×`}
          </ActionButton>
        ))}
      </div>

      <ActionButton
        size="sm"
        variant="outline"
        data-testid="btn-match-setup"
        aria-label="New Match Setup"
        onClick={onOpenSetup}
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Match</span>
      </ActionButton>

      <ActionButton
        size="sm"
        variant="outline"
        data-testid="btn-battle-reset"
        aria-label="Reset skirmish"
        onClick={onReset}
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
      </ActionButton>

      <ActionButton
        size="sm"
        variant="outline"
        data-testid="btn-open-roster"
        aria-label="Open Sprite and Terrain Roster"
        onClick={onOpenRoster}
      >
        <Grid2x2 className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Roster</span>
      </ActionButton>

      <ActionButton
        size="sm"
        variant="outline"
        data-testid="btn-open-diagnostics"
        aria-label="Open Diagnostics Hub"
        onClick={onOpenDiagnostics}
      >
        <Wrench className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Diagnostics</span>
      </ActionButton>
    </div>
  );
}

export function BattleScreen({ state, showWipFeatures, onDispatch }: BattleScreenProps) {
  const [scale, setScale] = useState<ZoomScale>(STATE_VISUALS.defaultScale);
  const [showRoster, setShowRoster] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const { battle } = state;
  const atlasState = useAtlasBitmaps();
  const derived = useBattleDerived(battle);

  const handleExportReplay = useCallback((): void => {
    const json = getReplayExportText(battle);
    const file = new File([json], `${APP_CONFIG.slug}-replay.json`, {
      type: 'application/json',
    });
    shareOrDownload(file);
  }, [battle]);

  if (showRoster) {
    return <SpriteRosterGallery onClose={() => setShowRoster(false)} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3">
      <section
        aria-label="Turn status and integer zoom controls"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-3"
      >
        <StatusBadgesStrip state={state} derived={derived} showWipFeatures={showWipFeatures} />
        <TopControlBar
          scale={scale}
          derived={derived}
          isGameOver={battle.tactical.winState.isGameOver}
          onScale={setScale}
          onOpenSetup={() => setShowSetup(true)}
          onReset={() => onDispatch({ type: 'BATTLE_RESET' })}
          onOpenRoster={() => setShowRoster(true)}
          onOpenDiagnostics={() => onDispatch({ type: 'SET_PHASE', payload: { phase: 'HELLO' } })}
          onDispatch={onDispatch}
        />
      </section>

      {derived.eliminatedLabel && !battle.tactical.winState.isGameOver ? (
        <section
          data-testid="battle-eliminated-banner"
          className="rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-label font-semibold text-warning"
        >
          {`${derived.eliminatedLabel} Eliminated`}
        </section>
      ) : null}

      {battle.tactical.winState.isGameOver ? (
        <VictorySummaryBanner
          derived={derived}
          reason={battle.victoryReason}
          onExportReplay={handleExportReplay}
          onReset={() => onDispatch({ type: 'BATTLE_RESET' })}
        />
      ) : null}

      {battle.privacyCurtainActive ? (
        <section
          data-testid="battle-privacy-curtain"
          className="flex min-h-[280px] flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-card p-6 text-center"
        >
          <p className="text-title font-bold text-foreground">
            {`Pass Device to ${derived.activeFactionLabel}`}
          </p>
          <p className="text-body text-muted-foreground">
            Fog of War is active. Tap Ready once the previous commander has looked away.
          </p>
          <ActionButton
            variant="default"
            data-testid="btn-privacy-ready"
            onClick={() => onDispatch({ type: 'BATTLE_DISMISS_PRIVACY' })}
          >
            {`Ready — Start ${derived.activeFactionLabel} Turn`}
          </ActionButton>
        </section>
      ) : (
        <BattleCanvas
          battle={battle}
          derived={derived}
          atlas={atlasState.atlas}
          scale={scale}
          onDispatch={onDispatch}
        />
      )}

      <BattleHudBar battle={battle} derived={derived} onDispatch={onDispatch} />

      {derived.productionSheet ? (
        <ProductionSheet
          open
          propertyId={derived.productionSheet.propertyId}
          propertyLabel={derived.productionSheet.propertyLabel}
          factionKey={derived.productionSheet.factionKey}
          funds={derived.activeFunds}
          options={derived.productionSheet.options}
          onProduce={(factoryId, unitType) =>
            onDispatch({ type: 'BATTLE_PRODUCE_UNIT', payload: { factoryId, unitType } })
          }
          onClose={() => onDispatch({ type: 'BATTLE_CLOSE_PRODUCTION' })}
        />
      ) : null}

      <MatchSetupSheet
        open={showSetup}
        battle={battle}
        derived={derived}
        onStartMatch={(options) => onDispatch({ type: 'BATTLE_NEW_MATCH', payload: { options } })}
        onClose={() => setShowSetup(false)}
      />
    </div>
  );
}
