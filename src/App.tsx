import { useCallback, useMemo, useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { ModalSheet } from '@/components/elements/ModalSheet';
import { DevDrawerShell } from '@/components/layout/DevDrawerShell';
import { IosInstallModal } from '@/components/layout/IosInstallModal';
import { PwaUpdatePrompt } from '@/components/layout/PwaUpdateBanner';
import { TopStatusBar } from '@/components/layout/TopStatusBar';
import { ConsoleTab } from '@/components/layout/drawer/ConsoleTab';
import { DevTab } from '@/components/layout/drawer/DevTab';
import { LogTab } from '@/components/layout/drawer/LogTab';
import { BattleScreen, type BattleDrawerDiagnostics } from '@/components/screens/BattleScreen';
import { getReplayExportText } from '@/game/tacticsAdapter';
import { useAppInstall } from '@/hooks/useAppInstall';
import { useDebugConsole } from '@/hooks/useDebugConsole';
import { useIosInstallPrompt } from '@/hooks/useIosInstallPrompt';
import { usePersistentGame } from '@/hooks/usePersistentGame';
import { APP_CONFIG } from '@/lib/appConfig';
import { APP_VERSION } from '@/lib/appVersion';
import { resolveHudTitle } from '@/lib/hudTitle';
import { shareOrDownload } from '@/lib/shareOrDownload';
import { MinigameHost } from '@/minigames/host/MinigameHost';

export function App() {
  const game = usePersistentGame();
  const { install } = useAppInstall();
  const ios = useIosInstallPrompt();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showWipFeatures, setShowWipFeatures] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const debugConsole = useDebugConsole({
    state: game.state,
    version: APP_VERSION,
    channelLabel: install.channelLabel,
    dispatch: game.dispatch,
  });

  const handleExportSave = useCallback((): void => {
    const file = new File([game.exportSave()], `${APP_CONFIG.slug}-save.json`, {
      type: 'application/json',
    });
    shareOrDownload(file);
  }, [game]);

  const handleExportReplay = useCallback((): void => {
    const file = new File(
      [getReplayExportText(game.state.battle)],
      `${APP_CONFIG.slug}-replay.json`,
      { type: 'application/json' }
    );
    shareOrDownload(file);
  }, [game.state.battle]);

  const stateEntries = game.getLogSnapshotSync().entries;

  const battleDiagnostics = useMemo<BattleDrawerDiagnostics>(
    () => ({
      appVersion: APP_VERSION,
      consoleEntries: debugConsole.entries,
      consoleHistory: debugConsole.history,
      onRunCommand: debugConsole.runCommand,
      onClearConsole: debugConsole.clear,
      stateEntries,
      onClearStateLogs: game.clearStateLogs,
      getDiagnosticBundle: game.getDiagnosticBundle,
      onToggleShowWipFeatures: () => setShowWipFeatures((prev) => !prev),
      onExportSave: handleExportSave,
      onImportSave: game.importSave,
      onNewRun: () => game.startNewRun(),
      onOpenIosGuide: () => setIosGuideOpen(true),
    }),
    [debugConsole, game, handleExportSave, stateEntries]
  );

  const hudTitle = resolveHudTitle({
    gamePhase: game.state.gamePhase,
    battleMapName: game.state.battle.mapName,
    minigameTitle: game.state.minigames.active?.kind,
  });

  const renderNonBattleScreen = (): React.ReactNode => {
    switch (game.state.gamePhase) {
      case 'MINIGAME':
        return game.state.minigames.active ? (
          <MinigameHost
            active={game.state.minigames.active}
            onSubmit={(log) => game.dispatch({ type: 'MINIGAME_SUBMIT', payload: { log } })}
            onCancel={() => game.dispatch({ type: 'MINIGAME_CANCEL' })}
          />
        ) : null;
      case 'BATTLE':
        return null;
    }
  };

  return (
    <div className="flex h-(--app-height) flex-col overflow-hidden bg-background text-foreground">
      <PwaUpdatePrompt />

      {game.state.gamePhase === 'BATTLE' ? (
        <BattleScreen
          state={game.state}
          showWipFeatures={showWipFeatures}
          onDispatch={game.dispatch}
          diagnostics={battleDiagnostics}
        />
      ) : (
        <>
          <TopStatusBar
            title={hudTitle}
            version={APP_VERSION}
            drawerOpen={drawerOpen}
            onToggleDrawer={() => setDrawerOpen((prev) => !prev)}
          />

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
            <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              {renderNonBattleScreen()}
            </main>
            <DevDrawerShell
              open={drawerOpen}
              onToggleOpen={() => setDrawerOpen((prev) => !prev)}
              consoleContent={
                <ConsoleTab
                  entries={debugConsole.entries}
                  history={debugConsole.history}
                  onRunCommand={debugConsole.runCommand}
                  onClear={debugConsole.clear}
                />
              }
              logContent={
                <LogTab
                  stateEntries={stateEntries}
                  onClearStateLogs={game.clearStateLogs}
                  getDiagnosticBundle={game.getDiagnosticBundle}
                />
              }
              devContent={
                <DevTab
                  appVersion={APP_VERSION}
                  seed={game.state.seed}
                  showWipFeatures={showWipFeatures}
                  onToggleShowWipFeatures={() => setShowWipFeatures((prev) => !prev)}
                  onExportSave={handleExportSave}
                  onExportReplay={handleExportReplay}
                  onImportSave={game.importSave}
                  onNewRun={() => game.startNewRun()}
                  onOpenIosGuide={() => setIosGuideOpen(true)}
                />
              }
            />
          </div>
        </>
      )}

      <IosInstallModal
        open={iosGuideOpen}
        onOpenChange={setIosGuideOpen}
        isStandalone={ios.isStandalone}
      />

      <ModalSheet
        open={game.welcomeBack !== null}
        onOpenChange={(open) => {
          if (!open) game.acknowledgeWelcomeBack();
        }}
        title="Welcome Back"
        description={
          game.welcomeBack
            ? `Deterministic offline catch-up applied ${game.welcomeBack.elapsedSeconds}s (${game.welcomeBack.ticksApplied} tick step(s)).`
            : undefined
        }
      >
        <div className="flex justify-end pt-2">
          <ActionButton onClick={game.acknowledgeWelcomeBack}>Continue</ActionButton>
        </div>
      </ModalSheet>
    </div>
  );
}
