import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import {
  EditorBottomDrawerNav,
  EditorBottomDrawerSheet,
  type EditorDrawerTabId,
} from '@/components/editor/EditorBottomDrawer';
import { EditorHudBar } from '@/components/editor/EditorHudBar';
import { EditorTopHud } from '@/components/editor/EditorTopHud';
import { MapEditorCanvas } from '@/components/editor/MapEditorCanvas';
import { LibraryDrawerTab } from '@/components/editor/drawer/LibraryDrawerTab';
import { MapSettingsDrawerTab } from '@/components/editor/drawer/MapSettingsDrawerTab';
import { PaletteDrawerTab } from '@/components/editor/drawer/PaletteDrawerTab';
import { ToolsDrawerTab } from '@/components/editor/drawer/ToolsDrawerTab';
import type { EditorCanvasMode } from '@/components/editor/editorConstants';
import { ActionButton } from '@/components/elements/ActionButton';
import type { BattleThemeId, GridCoord } from '@/engine/battle.types';
import {
  applyEditorToolAt,
  clearEditorMap,
  createMapEditorSession,
  createStarterCustomMap,
  getAllTerrainHelpCards,
  redoEditor,
  resizeEditorMap,
  serializeCustomMapJson,
  setEditorOwner,
  setEditorSymmetry,
  setEditorTerrain,
  setEditorTool,
  undoEditor,
  updateEditorMeta,
  validateCustomMapForUi,
  type CustomMapDocument,
  type EditorTool,
  type MapEditorSession,
  type MapValidationResult,
} from '@/game/tacticsAdapter';
import { useAtlasBitmaps } from '@/hooks/useAtlasBitmaps';
import { useCustomMaps } from '@/hooks/useCustomMaps';
import { shareOrDownload } from '@/lib/shareOrDownload';

export interface MapEditorScreenProps {
  readonly themeId: BattleThemeId;
  readonly initialMap?: CustomMapDocument | null;
  readonly onPlayCustomMap: (map: CustomMapDocument) => void;
  readonly onClose: () => void;
}

function EditorStageOverlays({
  notice,
  validation,
  onDismissNotice,
}: {
  readonly notice: string | null;
  readonly validation: MapValidationResult;
  readonly onDismissNotice: () => void;
}) {
  if (!notice && validation.ok) return null;

  return (
    <div className="pointer-events-none absolute top-2 right-2 left-2 z-20 flex flex-col items-start gap-2 pr-40 sm:pr-44">
      {notice ? (
        <section
          data-testid="editor-notice"
          className="pointer-events-auto flex max-w-md items-center gap-2 rounded-full border border-primary/50 bg-card/95 py-1 pr-1.5 pl-3 text-label font-semibold text-foreground shadow-md backdrop-blur-xs"
        >
          <span className="truncate">{notice}</span>
          <ActionButton
            size="sm"
            variant="ghost"
            data-testid="btn-dismiss-editor-notice"
            aria-label="Dismiss notice"
            className="h-7 min-h-0 w-7 shrink-0 rounded-full p-0"
            onClick={onDismissNotice}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </ActionButton>
        </section>
      ) : null}

      {!validation.ok ? (
        <section
          data-testid="editor-validation-errors"
          className="pointer-events-auto flex max-w-md flex-col gap-1 rounded-2xl border border-danger-border bg-danger-bg/95 px-3 py-2 text-label text-danger shadow-lg backdrop-blur-xs"
        >
          <p className="inline-flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Fix before playing:</span>
          </p>
          <ul className="list-disc pl-5">
            {validation.errors.map((err) => (
              <li key={`${err.code}-${err.message}`}>{err.message}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function EditorDrawerContainer({
  themeId,
  session,
  canvasMode,
  validation,
  activeTab,
  savedMaps,
  onCloseDrawer,
  onSelectTerrain,
  onSelectOwner,
  onSelectTool,
  onSelectPan,
  onSelectSymmetry,
  onUndo,
  onRedo,
  onClear,
  onNameChange,
  onResize,
  onFundsChange,
  onExport,
  onLoadMap,
  onPlayMap,
  onImportMap,
  onDeleteMap,
}: {
  readonly themeId: BattleThemeId;
  readonly session: MapEditorSession;
  readonly canvasMode: EditorCanvasMode;
  readonly validation: MapValidationResult;
  readonly activeTab: EditorDrawerTabId | null;
  readonly savedMaps: readonly CustomMapDocument[];
  readonly onCloseDrawer: () => void;
  readonly onSelectTerrain: (terrain: string) => void;
  readonly onSelectOwner: (owner: MapEditorSession['selectedOwner']) => void;
  readonly onSelectTool: (tool: EditorTool) => void;
  readonly onSelectPan: () => void;
  readonly onSelectSymmetry: (symmetry: MapEditorSession['symmetry']) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onClear: () => void;
  readonly onNameChange: (name: string) => void;
  readonly onResize: (width: number, height: number) => void;
  readonly onFundsChange: (funds: number) => void;
  readonly onExport: () => void;
  readonly onLoadMap: (map: CustomMapDocument) => void;
  readonly onPlayMap: (map: CustomMapDocument) => void;
  readonly onImportMap: (map: CustomMapDocument) => void;
  readonly onDeleteMap: (id: string) => void;
}) {
  return (
    <EditorBottomDrawerSheet
      activeTab={activeTab}
      onClose={onCloseDrawer}
      paletteContent={
        <PaletteDrawerTab
          themeId={themeId}
          session={session}
          canvasMode={canvasMode}
          onSelectTerrain={onSelectTerrain}
          onSelectOwner={onSelectOwner}
        />
      }
      toolsContent={
        <ToolsDrawerTab
          session={session}
          canvasMode={canvasMode}
          onSelectTool={(tool) => {
            onSelectTool(tool);
            onCloseDrawer();
          }}
          onSelectPan={() => {
            onSelectPan();
            onCloseDrawer();
          }}
          onSelectSymmetry={onSelectSymmetry}
          onUndo={onUndo}
          onRedo={onRedo}
          onClear={() => {
            onClear();
            onCloseDrawer();
          }}
        />
      }
      mapContent={
        <MapSettingsDrawerTab
          session={session}
          validation={validation}
          onNameChange={onNameChange}
          onResize={onResize}
          onFundsChange={onFundsChange}
          onExport={onExport}
        />
      }
      libraryContent={
        <LibraryDrawerTab
          savedMaps={savedMaps}
          activeMapId={session.draft.id}
          onLoadMap={onLoadMap}
          onPlayMap={onPlayMap}
          onImportMap={onImportMap}
          onDeleteMap={onDeleteMap}
        />
      }
    />
  );
}

export function MapEditorScreen({
  themeId,
  initialMap,
  onPlayCustomMap,
  onClose,
}: MapEditorScreenProps) {
  const [session, setSession] = useState<MapEditorSession>(() =>
    createMapEditorSession(
      initialMap ?? createStarterCustomMap(`custom-${Date.now()}`, { nowMs: Date.now() })
    )
  );
  const [scale, setScale] = useState<ZoomScale>(STATE_VISUALS.defaultScale);
  const [canvasMode, setCanvasMode] = useState<EditorCanvasMode>('paint');
  const [drawerTab, setDrawerTab] = useState<EditorDrawerTabId | null>(null);
  const [hoverCoord, setHoverCoord] = useState<GridCoord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const atlasState = useAtlasBitmaps();
  const { maps: savedMaps, saveMap, removeMap } = useCustomMaps();
  const validation = validateCustomMapForUi(session.draft);

  const terrainLabels = useMemo<Readonly<Record<string, string | undefined>>>(
    () => Object.fromEntries(getAllTerrainHelpCards(themeId).map((card) => [card.id, card.label])),
    [themeId]
  );

  const handleSelectTool = useCallback((tool: EditorTool): void => {
    setCanvasMode('paint');
    setSession((prev) => setEditorTool(prev, tool));
  }, []);

  const handleSelectTerrain = useCallback((terrain: string): void => {
    setCanvasMode('paint');
    setSession((prev) => setEditorTerrain(prev, terrain));
    setDrawerTab(null);
  }, []);

  const handleSave = useCallback((): void => {
    void saveMap(session.draft).then((saved) => {
      setSession((prev) => ({ ...prev, draft: saved, dirty: false }));
      setNotice(`Saved "${saved.name}" to library.`);
    });
  }, [saveMap, session.draft]);

  const handleExport = useCallback((): void => {
    const json = serializeCustomMapJson(session.draft);
    const slug = session.draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'custom-map';
    shareOrDownload(new File([json], `${slug}.json`, { type: 'application/json' }));
    setNotice(`Exported "${session.draft.name}" JSON.`);
  }, [session.draft]);

  const handlePlayNow = useCallback((): void => {
    if (!validation.ok) return;
    void saveMap(session.draft).then((saved) => {
      onPlayCustomMap(saved);
    });
  }, [onPlayCustomMap, saveMap, session.draft, validation.ok]);

  const handleLoadMap = useCallback((map: CustomMapDocument): void => {
    setSession(createMapEditorSession(map));
    setDrawerTab(null);
    setNotice(`Loaded "${map.name}".`);
  }, []);

  const handleImportMap = useCallback(
    (map: CustomMapDocument): void => {
      void saveMap(map).then((saved) => {
        setSession(createMapEditorSession(saved));
        setDrawerTab(null);
        setNotice(`Imported "${saved.name}" into library.`);
      });
    },
    [saveMap]
  );

  const handleDeleteMap = useCallback(
    (id: string): void => {
      void removeMap(id).then(() => setNotice('Deleted saved map.'));
    },
    [removeMap]
  );

  return (
    <div
      data-testid="map-editor-screen"
      className="flex h-(--app-height) w-full flex-col overflow-hidden bg-background text-foreground"
    >
      <EditorTopHud
        session={session}
        validation={validation}
        onBack={onClose}
        onSave={handleSave}
        onPlayNow={handlePlayNow}
      />

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <EditorStageOverlays
            notice={notice}
            validation={validation}
            onDismissNotice={() => setNotice(null)}
          />
          <MapEditorCanvas
            draft={session.draft}
            atlas={atlasState.atlas}
            scale={scale}
            symmetry={session.symmetry}
            interactionMode={canvasMode}
            onScaleChange={setScale}
            onPaintCoord={(coord) => setSession((prev) => applyEditorToolAt(prev, coord))}
            onHoverCoordChange={setHoverCoord}
          />
        </main>

        <EditorHudBar
          session={session}
          canvasMode={canvasMode}
          terrainLabels={terrainLabels}
          hoverCoord={hoverCoord}
          onOpenPalette={() => setDrawerTab((prev) => (prev === 'palette' ? null : 'palette'))}
          onSelectTool={handleSelectTool}
          onSelectPan={() => setCanvasMode('pan')}
          onUndo={() => setSession((prev) => undoEditor(prev))}
          onRedo={() => setSession((prev) => redoEditor(prev))}
        />

        <EditorDrawerContainer
          themeId={themeId}
          session={session}
          canvasMode={canvasMode}
          validation={validation}
          activeTab={drawerTab}
          savedMaps={savedMaps}
          onCloseDrawer={() => setDrawerTab(null)}
          onSelectTerrain={handleSelectTerrain}
          onSelectOwner={(owner) => setSession((prev) => setEditorOwner(prev, owner))}
          onSelectTool={handleSelectTool}
          onSelectPan={() => setCanvasMode('pan')}
          onSelectSymmetry={(sym) => setSession((prev) => setEditorSymmetry(prev, sym))}
          onUndo={() => setSession((prev) => undoEditor(prev))}
          onRedo={() => setSession((prev) => redoEditor(prev))}
          onClear={() => setSession((prev) => clearEditorMap(prev))}
          onNameChange={(name) => setSession((prev) => updateEditorMeta(prev, { name }))}
          onResize={(w, h) => setSession((prev) => resizeEditorMap(prev, w, h))}
          onFundsChange={(funds) =>
            setSession((prev) => updateEditorMeta(prev, { startingFunds: funds }))
          }
          onExport={handleExport}
          onLoadMap={handleLoadMap}
          onPlayMap={onPlayCustomMap}
          onImportMap={handleImportMap}
          onDeleteMap={handleDeleteMap}
        />
      </div>

      <EditorBottomDrawerNav
        activeTab={drawerTab}
        symmetry={session.symmetry}
        validationErrorCount={validation.errors.length}
        savedMapCount={savedMaps.length}
        onSelectTab={setDrawerTab}
      />
    </div>
  );
}
