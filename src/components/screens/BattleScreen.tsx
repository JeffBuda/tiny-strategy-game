import { useCallback, useState } from 'react';
import {
  ArrowRight,
  Bot,
  CloudRain,
  Download,
  FastForward,
  GraduationCap,
  Grid2x2,
  HelpCircle,
  PenTool,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import { BattleCanvas } from '@/components/battle/BattleCanvas';
import { BattleHudBar } from '@/components/battle/BattleHudBar';
import { ContextHelpModal } from '@/components/battle/ContextHelpModal';
import { MatchSetupSheet } from '@/components/battle/MatchSetupSheet';
import { ProductionSheet } from '@/components/battle/ProductionSheet';
import { SpriteRosterGallery } from '@/components/battle/SpriteRosterGallery';
import { TutorialCampaignModal } from '@/components/battle/TutorialCampaignModal';
import { TutorialObjectiveBar } from '@/components/battle/TutorialObjectiveBar';
import { TutorialBriefingModal, TutorialPopupModal } from '@/components/battle/TutorialOverlays';
import { MapEditorScreen } from '@/components/editor/MapEditorScreen';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import {
  evaluateTutorialObjectives,
  getNextTutorialMissionId,
  getReplayExportText,
  getTutorialMission,
  getTutorialPopupById,
  TUTORIAL_MISSIONS,
  type TutorialEvaluation,
  type TutorialMissionDef,
  type TutorialMissionId,
} from '@/game/tacticsAdapter';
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
  nextTutorialMissionId,
  isTutorialWin,
  onNextMission,
  onOpenCampaign,
  onExportReplay,
  onReset,
}: {
  readonly derived: BattleDerivedView;
  readonly reason: string | null;
  readonly nextTutorialMissionId: TutorialMissionId | null;
  readonly isTutorialWin: boolean;
  readonly onNextMission: (missionId: TutorialMissionId) => void;
  readonly onOpenCampaign: () => void;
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
        {isTutorialWin && nextTutorialMissionId ? (
          <ActionButton
            size="sm"
            variant="default"
            data-testid="btn-tutorial-next"
            onClick={() => onNextMission(nextTutorialMissionId)}
          >
            <span>Next Mission</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </ActionButton>
        ) : null}
        {isTutorialWin && !nextTutorialMissionId ? (
          <ActionButton
            size="sm"
            variant="default"
            data-testid="btn-tutorial-all-clear"
            onClick={onOpenCampaign}
          >
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            <span>Campaign Cleared</span>
          </ActionButton>
        ) : null}
        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-export-replay"
          onClick={onExportReplay}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Export Replay</span>
        </ActionButton>
        <ActionButton size="sm" variant={isTutorialWin ? 'outline' : 'default'} onClick={onReset}>
          Play Again
        </ActionButton>
      </div>
    </section>
  );
}

function FirstVisitWelcomeBanner({
  onStartMissionOne,
  onOpenCampaign,
  onDismiss,
}: {
  readonly onStartMissionOne: () => void;
  readonly onOpenCampaign: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <section
      data-testid="tutorial-welcome-banner"
      className="flex flex-col gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-center gap-2">
        <GraduationCap className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <p className="text-label text-foreground">
          <span className="font-bold">New to Tiny Strategy Game?</span>{' '}
          <span>
            Try the 7-mission Tactical Tutorial covering all 24 units and 15 terrains, or tap Help
            anytime.
          </span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <ActionButton
          size="sm"
          variant="default"
          data-testid="btn-welcome-start-tutorial"
          onClick={onStartMissionOne}
        >
          Start Mission 1
        </ActionButton>
        <ActionButton size="sm" variant="outline" onClick={onOpenCampaign}>
          All 7 Missions
        </ActionButton>
        <ActionButton
          size="sm"
          variant="ghost"
          data-testid="btn-welcome-dismiss"
          aria-label="Dismiss welcome prompt"
          onClick={onDismiss}
        >
          <X className="h-4 w-4" aria-hidden="true" />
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
  tutorialCompletedCount,
  tutorialTotalCount,
  isInTutorial,
  onScale,
  onOpenTutorial,
  onOpenMapEditor,
  onOpenSetup,
  onReset,
  onOpenRoster,
  onOpenDiagnostics,
  onOpenHelp,
  onDispatch,
}: {
  readonly scale: ZoomScale;
  readonly derived: BattleDerivedView;
  readonly isGameOver: boolean;
  readonly tutorialCompletedCount: number;
  readonly tutorialTotalCount: number;
  readonly isInTutorial: boolean;
  readonly onScale: (next: ZoomScale) => void;
  readonly onOpenTutorial: () => void;
  readonly onOpenMapEditor: () => void;
  readonly onOpenSetup: () => void;
  readonly onReset: () => void;
  readonly onOpenRoster: () => void;
  readonly onOpenDiagnostics: () => void;
  readonly onOpenHelp: () => void;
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
        variant={isInTutorial ? 'default' : 'outline'}
        data-testid="btn-open-tutorial"
        aria-label="Open Tutorial Campaign"
        onClick={onOpenTutorial}
      >
        <GraduationCap className="h-4 w-4" aria-hidden="true" />
        <span>{`Tutorial (${tutorialCompletedCount}/${tutorialTotalCount})`}</span>
      </ActionButton>

      <ActionButton
        size="sm"
        variant="outline"
        data-testid="btn-open-map-editor"
        aria-label="Open Map Editor"
        onClick={onOpenMapEditor}
      >
        <PenTool className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Editor</span>
      </ActionButton>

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

      <ActionButton
        size="sm"
        variant="secondary"
        data-testid="btn-battle-help"
        aria-label="Open Context-Sensitive Help and Field Manual"
        className="rounded-full"
        onClick={onOpenHelp}
      >
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
        <span>Help</span>
      </ActionButton>
    </div>
  );
}

function BattleScreenModals({
  state,
  derived,
  activeMission,
  tutorialEval,
  showSetup,
  showCampaign,
  showHelp,
  onCloseSetup,
  onCloseCampaign,
  onOpenCampaign,
  onCloseHelp,
  onDispatch,
}: {
  readonly state: GameState;
  readonly derived: BattleDerivedView;
  readonly activeMission: TutorialMissionDef | null;
  readonly tutorialEval: TutorialEvaluation | null;
  readonly showSetup: boolean;
  readonly showCampaign: boolean;
  readonly showHelp: boolean;
  readonly onCloseSetup: () => void;
  readonly onCloseCampaign: () => void;
  readonly onOpenCampaign: () => void;
  readonly onCloseHelp: () => void;
  readonly onDispatch: (action: GameAction) => void;
}) {
  const { battle, tutorial } = state;
  const activePopup = activeMission
    ? getTutorialPopupById(activeMission, tutorial.activePopupId)
    : null;

  return (
    <>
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
        onStartCustomMap={(map, options) =>
          onDispatch({ type: 'BATTLE_START_CUSTOM_MAP', payload: { map, options } })
        }
        onClose={onCloseSetup}
      />

      <TutorialCampaignModal
        open={showCampaign}
        themeId={battle.themeId}
        completedMissionIds={tutorial.completedMissionIds}
        activeMissionId={tutorial.activeMissionId}
        onSelectMission={(missionId) =>
          onDispatch({ type: 'TUTORIAL_START_MISSION', payload: { missionId } })
        }
        onExitTutorial={() => onDispatch({ type: 'TUTORIAL_EXIT_TO_SKIRMISH' })}
        onClose={onCloseCampaign}
      />

      {activeMission ? (
        <TutorialBriefingModal
          open={tutorial.briefingOpen}
          mission={activeMission}
          themeId={battle.themeId}
          onDeploy={() => onDispatch({ type: 'TUTORIAL_DISMISS_BRIEFING' })}
        />
      ) : null}

      <TutorialPopupModal
        popup={tutorial.briefingOpen ? null : activePopup}
        themeId={battle.themeId}
        onDismiss={() => onDispatch({ type: 'TUTORIAL_DISMISS_POPUP' })}
      />

      <ContextHelpModal
        open={showHelp}
        battle={battle}
        derived={derived}
        activeMission={activeMission}
        tutorialEval={tutorialEval}
        onOpenTutorialCampaign={onOpenCampaign}
        onClose={onCloseHelp}
      />
    </>
  );
}

function BattleMainStage({
  battle,
  derived,
  atlas,
  scale,
  onDispatch,
}: {
  readonly battle: GameState['battle'];
  readonly derived: BattleDerivedView;
  readonly atlas: ReturnType<typeof useAtlasBitmaps>['atlas'];
  readonly scale: ZoomScale;
  readonly onDispatch: (action: GameAction) => void;
}) {
  if (battle.privacyCurtainActive) {
    return (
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
    );
  }
  return (
    <BattleCanvas
      battle={battle}
      derived={derived}
      atlas={atlas}
      scale={scale}
      onDispatch={onDispatch}
    />
  );
}

function resolveBannerFlags(state: GameState, activeMission: TutorialMissionDef | null) {
  const { battle, tutorial } = state;
  const isGameOver = battle.tactical.winState.isGameOver;
  const nextTutorialMissionId = tutorial.activeMissionId
    ? getNextTutorialMissionId(tutorial.activeMissionId)
    : null;
  const isTutorialWin =
    activeMission !== null && isGameOver && battle.tactical.winState.winner === 'p1';
  const showWelcome =
    !activeMission &&
    !tutorial.welcomeDismissed &&
    tutorial.completedMissionIds.length === 0 &&
    !isGameOver;
  return { isGameOver, nextTutorialMissionId, isTutorialWin, showWelcome };
}

function BattleStatusBanners({
  state,
  derived,
  activeMission,
  tutorialEval,
  onOpenCampaign,
  onExportReplay,
  onDispatch,
}: {
  readonly state: GameState;
  readonly derived: BattleDerivedView;
  readonly activeMission: TutorialMissionDef | null;
  readonly tutorialEval: TutorialEvaluation | null;
  readonly onOpenCampaign: () => void;
  readonly onExportReplay: () => void;
  readonly onDispatch: (action: GameAction) => void;
}) {
  const { battle } = state;
  const { isGameOver, nextTutorialMissionId, isTutorialWin, showWelcome } = resolveBannerFlags(
    state,
    activeMission
  );
  const showEliminated = Boolean(derived.eliminatedLabel) && !isGameOver;

  return (
    <>
      {showWelcome ? (
        <FirstVisitWelcomeBanner
          onStartMissionOne={() =>
            onDispatch({
              type: 'TUTORIAL_START_MISSION',
              payload: { missionId: 'mission-01-boots-and-steel' },
            })
          }
          onOpenCampaign={onOpenCampaign}
          onDismiss={() => onDispatch({ type: 'TUTORIAL_DISMISS_WELCOME' })}
        />
      ) : null}

      {activeMission && tutorialEval ? (
        <TutorialObjectiveBar
          mission={activeMission}
          evaluation={tutorialEval}
          onOpenBriefing={() => onDispatch({ type: 'TUTORIAL_OPEN_BRIEFING' })}
          onExitTutorial={() => onDispatch({ type: 'TUTORIAL_EXIT_TO_SKIRMISH' })}
        />
      ) : null}

      {showEliminated ? (
        <section
          data-testid="battle-eliminated-banner"
          className="rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-label font-semibold text-warning"
        >
          {`${derived.eliminatedLabel ?? ''} Eliminated`}
        </section>
      ) : null}

      {isGameOver ? (
        <VictorySummaryBanner
          derived={derived}
          reason={battle.victoryReason}
          nextTutorialMissionId={nextTutorialMissionId}
          isTutorialWin={isTutorialWin}
          onNextMission={(missionId) =>
            onDispatch({ type: 'TUTORIAL_START_MISSION', payload: { missionId } })
          }
          onOpenCampaign={onOpenCampaign}
          onExportReplay={onExportReplay}
          onReset={() => onDispatch({ type: 'BATTLE_RESET' })}
        />
      ) : null}
    </>
  );
}

export function BattleScreen({ state, showWipFeatures, onDispatch }: BattleScreenProps) {
  const [scale, setScale] = useState<ZoomScale>(STATE_VISUALS.defaultScale);
  const [showRoster, setShowRoster] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [showCampaign, setShowCampaign] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const { battle, tutorial } = state;
  const atlasState = useAtlasBitmaps();
  const derived = useBattleDerived(battle);
  const activeMission = tutorial.activeMissionId
    ? getTutorialMission(tutorial.activeMissionId)
    : null;
  const tutorialEval = activeMission ? evaluateTutorialObjectives(activeMission, battle) : null;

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

  if (showEditor) {
    return (
      <MapEditorScreen
        themeId={battle.themeId}
        initialMap={battle.customMap}
        onPlayCustomMap={(map) => {
          onDispatch({
            type: 'BATTLE_START_CUSTOM_MAP',
            payload: { map, options: { themeId: battle.themeId } },
          });
          setShowEditor(false);
        }}
        onClose={() => setShowEditor(false)}
      />
    );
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
          tutorialCompletedCount={tutorial.completedMissionIds.length}
          tutorialTotalCount={TUTORIAL_MISSIONS.length}
          isInTutorial={activeMission !== null}
          onScale={setScale}
          onOpenTutorial={() => setShowCampaign(true)}
          onOpenMapEditor={() => setShowEditor(true)}
          onOpenSetup={() => setShowSetup(true)}
          onReset={() => onDispatch({ type: 'BATTLE_RESET' })}
          onOpenRoster={() => setShowRoster(true)}
          onOpenDiagnostics={() => onDispatch({ type: 'SET_PHASE', payload: { phase: 'HELLO' } })}
          onOpenHelp={() => setShowHelp(true)}
          onDispatch={onDispatch}
        />
      </section>

      <BattleStatusBanners
        state={state}
        derived={derived}
        activeMission={activeMission}
        tutorialEval={tutorialEval}
        onOpenCampaign={() => setShowCampaign(true)}
        onExportReplay={handleExportReplay}
        onDispatch={onDispatch}
      />

      <BattleMainStage
        battle={battle}
        derived={derived}
        atlas={atlasState.atlas}
        scale={scale}
        onDispatch={onDispatch}
      />

      <BattleHudBar battle={battle} derived={derived} onDispatch={onDispatch} />

      <BattleScreenModals
        state={state}
        derived={derived}
        activeMission={activeMission}
        tutorialEval={tutorialEval}
        showSetup={showSetup}
        showCampaign={showCampaign}
        showHelp={showHelp}
        onCloseSetup={() => setShowSetup(false)}
        onCloseCampaign={() => setShowCampaign(false)}
        onOpenCampaign={() => setShowCampaign(true)}
        onCloseHelp={() => setShowHelp(false)}
        onDispatch={onDispatch}
      />
    </div>
  );
}
