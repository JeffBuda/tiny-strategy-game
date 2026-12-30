import { useCallback, useState } from 'react';
import { ArrowRight, Download, GraduationCap, X } from 'lucide-react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import {
  BattleBottomDrawerNav,
  BattleBottomDrawerSheet,
  type BattleDrawerTabId,
} from '@/components/battle/BattleBottomDrawer';
import { BattleCanvas, type MapFocusRequest } from '@/components/battle/BattleCanvas';
import { BattleHudBar } from '@/components/battle/BattleHudBar';
import { BattleTopHud } from '@/components/battle/BattleTopHud';
import { ContextHelpModal } from '@/components/battle/ContextHelpModal';
import { DebugDrawerTab } from '@/components/battle/drawer/DebugDrawerTab';
import { GameDrawerTab } from '@/components/battle/drawer/GameDrawerTab';
import { LogDrawerTab } from '@/components/battle/drawer/LogDrawerTab';
import { UnitsDrawerTab } from '@/components/battle/drawer/UnitsDrawerTab';
import { MatchSetupSheet } from '@/components/battle/MatchSetupSheet';
import { ProductionSheet } from '@/components/battle/ProductionSheet';
import { SpriteRosterGallery } from '@/components/battle/SpriteRosterGallery';
import { TutorialCampaignModal } from '@/components/battle/TutorialCampaignModal';
import { TutorialObjectiveBar } from '@/components/battle/TutorialObjectiveBar';
import { TutorialBriefingModal, TutorialPopupModal } from '@/components/battle/TutorialOverlays';
import { MapEditorScreen } from '@/components/editor/MapEditorScreen';
import { ActionButton } from '@/components/elements/ActionButton';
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
import {
  useBattleDerived,
  type BattleDerivedView,
  type BattleUnitListItemView,
} from '@/hooks/useBattleDerived';
import { APP_CONFIG } from '@/lib/appConfig';
import { APP_VERSION } from '@/lib/appVersion';
import type { DebugConsoleEntry } from '@/lib/debugConsole/types';
import type { LogEntry } from '@/lib/logStorage';
import { noop } from '@/lib/noop';
import { shareOrDownload } from '@/lib/shareOrDownload';

export interface BattleDrawerDiagnostics {
  readonly appVersion: string;
  readonly consoleEntries: readonly DebugConsoleEntry[];
  readonly consoleHistory: readonly string[];
  readonly onRunCommand: (line: string) => void;
  readonly onClearConsole: () => void;
  readonly stateEntries: readonly LogEntry[];
  readonly onClearStateLogs: () => void;
  readonly getDiagnosticBundle: () => string;
  readonly onToggleShowWipFeatures: () => void;
  readonly onExportSave: () => void;
  readonly onImportSave: (json: string) => boolean;
  readonly onNewRun: () => void;
  readonly onOpenIosGuide: () => void;
}

export interface BattleScreenProps {
  readonly state: GameState;
  readonly showWipFeatures: boolean;
  readonly onDispatch: (action: GameAction) => void;
  readonly diagnostics?: BattleDrawerDiagnostics;
}

const FALLBACK_DIAGNOSTICS: BattleDrawerDiagnostics = {
  appVersion: APP_VERSION,
  consoleEntries: [],
  consoleHistory: [],
  onRunCommand: noop,
  onClearConsole: noop,
  stateEntries: [],
  onClearStateLogs: noop,
  getDiagnosticBundle: () => '{}',
  onToggleShowWipFeatures: noop,
  onExportSave: noop,
  onImportSave: () => false,
  onNewRun: noop,
  onOpenIosGuide: noop,
};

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
      className="pointer-events-auto flex w-full max-w-2xl flex-col gap-2 rounded-2xl border border-success-border bg-success-bg/95 p-3 text-success shadow-lg backdrop-blur-xs sm:flex-row sm:items-center sm:justify-between"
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
      className="pointer-events-auto flex max-w-md flex-wrap items-center gap-1.5 rounded-full border border-primary/50 bg-card/95 py-1 pr-1.5 pl-3 shadow-md backdrop-blur-xs"
    >
      <GraduationCap className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="text-label font-semibold text-foreground">New? Try the Tutorial</span>
      <ActionButton
        size="sm"
        variant="default"
        data-testid="btn-welcome-start-tutorial"
        className="h-7 min-h-0 rounded-full px-2.5 text-label"
        onClick={onStartMissionOne}
      >
        Mission 1
      </ActionButton>
      <ActionButton
        size="sm"
        variant="outline"
        className="hidden h-7 min-h-0 rounded-full px-2.5 text-label sm:inline-flex"
        onClick={onOpenCampaign}
      >
        All 7
      </ActionButton>
      <ActionButton
        size="sm"
        variant="ghost"
        data-testid="btn-welcome-dismiss"
        aria-label="Dismiss welcome prompt"
        className="h-7 min-h-0 w-7 rounded-full p-0"
        onClick={onDismiss}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </ActionButton>
    </section>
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
  focusRequest,
  onScaleChange,
  onDispatch,
}: {
  readonly battle: GameState['battle'];
  readonly derived: BattleDerivedView;
  readonly atlas: ReturnType<typeof useAtlasBitmaps>['atlas'];
  readonly scale: ZoomScale;
  readonly focusRequest: MapFocusRequest | null;
  readonly onScaleChange: (next: ZoomScale) => void;
  readonly onDispatch: (action: GameAction) => void;
}) {
  if (battle.privacyCurtainActive) {
    return (
      <section
        data-testid="battle-privacy-curtain"
        className="flex flex-1 flex-col items-center justify-center gap-4 bg-card p-6 text-center"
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
      onScaleChange={onScaleChange}
      focusRequest={focusRequest}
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

function BattleOutcomeOverlay({
  derived,
  reason,
  isGameOver,
  nextTutorialMissionId,
  isTutorialWin,
  onOpenCampaign,
  onExportReplay,
  onDispatch,
}: {
  readonly derived: BattleDerivedView;
  readonly reason: string | null;
  readonly isGameOver: boolean;
  readonly nextTutorialMissionId: TutorialMissionId | null;
  readonly isTutorialWin: boolean;
  readonly onOpenCampaign: () => void;
  readonly onExportReplay: () => void;
  readonly onDispatch: (action: GameAction) => void;
}) {
  if (isGameOver) {
    return (
      <VictorySummaryBanner
        derived={derived}
        reason={reason}
        nextTutorialMissionId={nextTutorialMissionId}
        isTutorialWin={isTutorialWin}
        onNextMission={(missionId) =>
          onDispatch({ type: 'TUTORIAL_START_MISSION', payload: { missionId } })
        }
        onOpenCampaign={onOpenCampaign}
        onExportReplay={onExportReplay}
        onReset={() => onDispatch({ type: 'BATTLE_RESET' })}
      />
    );
  }
  if (!derived.eliminatedLabel) return null;
  return (
    <section
      data-testid="battle-eliminated-banner"
      className="pointer-events-auto rounded-full border border-warning/40 bg-card/95 px-3 py-1 text-label font-semibold text-warning shadow-md"
    >
      {`${derived.eliminatedLabel} Eliminated`}
    </section>
  );
}

function BattleStageOverlays({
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
  const showTutorial = activeMission !== null && tutorialEval !== null;
  const hasVisibleOverlay =
    showWelcome || showTutorial || isGameOver || Boolean(derived.eliminatedLabel);
  if (!hasVisibleOverlay) return null;

  return (
    <div className="pointer-events-none absolute top-2 right-2 left-2 z-20 flex flex-col items-start gap-2 pr-40 sm:pr-44">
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

      {showTutorial ? (
        <TutorialObjectiveBar
          mission={activeMission}
          evaluation={tutorialEval}
          onOpenBriefing={() => onDispatch({ type: 'TUTORIAL_OPEN_BRIEFING' })}
          onExitTutorial={() => onDispatch({ type: 'TUTORIAL_EXIT_TO_SKIRMISH' })}
        />
      ) : null}

      <BattleOutcomeOverlay
        derived={derived}
        reason={battle.victoryReason}
        isGameOver={isGameOver}
        nextTutorialMissionId={nextTutorialMissionId}
        isTutorialWin={isTutorialWin}
        onOpenCampaign={onOpenCampaign}
        onExportReplay={onExportReplay}
        onDispatch={onDispatch}
      />
    </div>
  );
}

function BattleDrawerContainer({
  state,
  derived,
  activeTab,
  isInTutorial,
  showWipFeatures,
  diagnostics,
  onCloseDrawer,
  onFocusUnit,
  onOpenRoster,
  onOpenSetup,
  onOpenCampaign,
  onOpenEditor,
  onExportReplay,
  onDispatch,
}: {
  readonly state: GameState;
  readonly derived: BattleDerivedView;
  readonly activeTab: BattleDrawerTabId | null;
  readonly isInTutorial: boolean;
  readonly showWipFeatures: boolean;
  readonly diagnostics: BattleDrawerDiagnostics;
  readonly onCloseDrawer: () => void;
  readonly onFocusUnit: (unit: BattleUnitListItemView) => void;
  readonly onOpenRoster: () => void;
  readonly onOpenSetup: () => void;
  readonly onOpenCampaign: () => void;
  readonly onOpenEditor: () => void;
  readonly onExportReplay: () => void;
  readonly onDispatch: (action: GameAction) => void;
}) {
  return (
    <BattleBottomDrawerSheet
      activeTab={activeTab}
      onClose={onCloseDrawer}
      unitsContent={
        <UnitsDrawerTab
          derived={derived}
          onSelectUnit={onFocusUnit}
          onOpenRoster={() => {
            onCloseDrawer();
            onOpenRoster();
          }}
        />
      }
      gameContent={
        <GameDrawerTab
          battle={state.battle}
          derived={derived}
          tutorialCompletedCount={state.tutorial.completedMissionIds.length}
          tutorialTotalCount={TUTORIAL_MISSIONS.length}
          isInTutorial={isInTutorial}
          onOpenMatchSetup={() => {
            onCloseDrawer();
            onOpenSetup();
          }}
          onOpenTutorial={() => {
            onCloseDrawer();
            onOpenCampaign();
          }}
          onOpenMapEditor={() => {
            onCloseDrawer();
            onOpenEditor();
          }}
          onReset={() => {
            onCloseDrawer();
            onDispatch({ type: 'BATTLE_RESET' });
          }}
          onExportReplay={onExportReplay}
        />
      }
      logContent={
        <LogDrawerTab
          battleEntries={derived.battleLogEntries}
          stateEntries={diagnostics.stateEntries}
          onClearStateLogs={diagnostics.onClearStateLogs}
          getDiagnosticBundle={diagnostics.getDiagnosticBundle}
        />
      }
      debugContent={
        <DebugDrawerTab
          appVersion={diagnostics.appVersion}
          seed={state.seed}
          showWipFeatures={showWipFeatures}
          consoleEntries={diagnostics.consoleEntries}
          consoleHistory={diagnostics.consoleHistory}
          onRunCommand={diagnostics.onRunCommand}
          onClearConsole={diagnostics.onClearConsole}
          onToggleShowWipFeatures={diagnostics.onToggleShowWipFeatures}
          onExportSave={diagnostics.onExportSave}
          onExportReplay={onExportReplay}
          onImportSave={diagnostics.onImportSave}
          onNewRun={diagnostics.onNewRun}
          onOpenIosGuide={diagnostics.onOpenIosGuide}
          onOpenDiagnostics={() => {
            onCloseDrawer();
            onDispatch({ type: 'SET_PHASE', payload: { phase: 'HELLO' } });
          }}
        />
      }
    />
  );
}

function useBattleUnitFocus(
  derived: BattleDerivedView,
  onDispatch: (action: GameAction) => void,
  onCloseDrawer: () => void
) {
  const [focusRequest, setFocusRequest] = useState<MapFocusRequest | null>(null);

  const handleFocusUnit = useCallback(
    (unit: BattleUnitListItemView): void => {
      onDispatch({ type: 'BATTLE_SELECT_TILE', payload: unit.position });
      setFocusRequest((prev) => ({ coord: unit.position, seq: (prev?.seq ?? 0) + 1 }));
      onCloseDrawer();
    },
    [onCloseDrawer, onDispatch]
  );

  const handleFocusNextUnit = useCallback((): void => {
    const target = derived.nextReadyUnit;
    if (!target) return;
    onDispatch({ type: 'BATTLE_FOCUS_NEXT_UNIT' });
    setFocusRequest((prev) => ({ coord: target.position, seq: (prev?.seq ?? 0) + 1 }));
  }, [derived.nextReadyUnit, onDispatch]);

  const handleFocusPrevUnit = useCallback((): void => {
    const target = derived.prevAssignedUnit;
    if (!target) return;
    onDispatch({ type: 'BATTLE_FOCUS_PREV_UNIT' });
    setFocusRequest((prev) => ({ coord: target.position, seq: (prev?.seq ?? 0) + 1 }));
  }, [derived.prevAssignedUnit, onDispatch]);

  return { focusRequest, handleFocusUnit, handleFocusNextUnit, handleFocusPrevUnit };
}

export function BattleScreen({
  state,
  showWipFeatures,
  onDispatch,
  diagnostics = FALLBACK_DIAGNOSTICS,
}: BattleScreenProps) {
  const [scale, setScale] = useState<ZoomScale>(STATE_VISUALS.defaultScale);
  const [drawerTab, setDrawerTab] = useState<BattleDrawerTabId | null>(null);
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
  const handleCloseDrawer = useCallback(() => setDrawerTab(null), []);
  const { focusRequest, handleFocusUnit, handleFocusNextUnit, handleFocusPrevUnit } =
    useBattleUnitFocus(derived, onDispatch, handleCloseDrawer);

  const handleExportReplay = useCallback((): void => {
    const json = getReplayExportText(battle);
    const file = new File([json], `${APP_CONFIG.slug}-replay.json`, {
      type: 'application/json',
    });
    shareOrDownload(file);
  }, [battle]);

  if (showRoster) {
    return (
      <div className="min-h-dvh bg-background p-4 text-foreground sm:p-6">
        <main>
          <SpriteRosterGallery onClose={() => setShowRoster(false)} />
        </main>
      </div>
    );
  }

  if (showEditor) {
    return (
      <div className="min-h-dvh bg-background p-4 text-foreground sm:p-6">
        <main>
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
        </main>
      </div>
    );
  }

  return (
    <div
      data-testid="battle-shell"
      className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground"
    >
      <BattleTopHud
        state={state}
        derived={derived}
        showWipFeatures={showWipFeatures}
        onOpenHelp={() => setShowHelp(true)}
      />

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <BattleStageOverlays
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
            focusRequest={focusRequest}
            onScaleChange={setScale}
            onDispatch={onDispatch}
          />
        </main>

        <BattleHudBar
          battle={battle}
          derived={derived}
          onDispatch={onDispatch}
          onFocusNextUnit={handleFocusNextUnit}
          onFocusPrevUnit={handleFocusPrevUnit}
        />

        <BattleDrawerContainer
          state={state}
          derived={derived}
          activeTab={drawerTab}
          isInTutorial={activeMission !== null}
          showWipFeatures={showWipFeatures}
          diagnostics={diagnostics}
          onCloseDrawer={() => setDrawerTab(null)}
          onFocusUnit={handleFocusUnit}
          onOpenRoster={() => setShowRoster(true)}
          onOpenSetup={() => setShowSetup(true)}
          onOpenCampaign={() => setShowCampaign(true)}
          onOpenEditor={() => setShowEditor(true)}
          onExportReplay={handleExportReplay}
          onDispatch={onDispatch}
        />
      </div>

      <BattleBottomDrawerNav
        activeTab={drawerTab}
        readyUnitCount={derived.activeReadyUnitCount}
        battleLogCount={derived.battleLogEntries.length}
        onSelectTab={setDrawerTab}
      />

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
