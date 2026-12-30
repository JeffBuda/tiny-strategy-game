import { useCallback, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eraser,
  FlipHorizontal2,
  FolderOpen,
  PaintBucket,
  Pencil,
  Play,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from 'lucide-react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import { SpritePreviewBadge } from '@/components/battle/SpritePreviewBadge';
import { MapEditorCanvas } from '@/components/editor/MapEditorCanvas';
import { MapLibraryModal } from '@/components/editor/MapLibraryModal';
import { ActionButton } from '@/components/elements/ActionButton';
import { SelectField, TextField } from '@/components/elements/InputControls';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { BattleThemeId } from '@/engine/battle.types';
import {
  applyEditorToolAt,
  clearEditorMap,
  createMapEditorSession,
  createStarterCustomMap,
  getAllTerrainHelpCards,
  loadMapEditorConfig,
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
  type EditorPropertyOwner,
  type EditorSymmetry,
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

const PROPERTY_TERRAINS = new Set(['hq', 'city', 'factory', 'airport', 'port']);
const EDITOR_CFG = loadMapEditorConfig();

const WIDTH_OPTIONS = Array.from(
  { length: EDITOR_CFG.maxWidth - EDITOR_CFG.minWidth + 1 },
  (_, idx) => {
    const val = EDITOR_CFG.minWidth + idx;
    return { value: String(val), label: `${val} W` };
  }
);

const HEIGHT_OPTIONS = Array.from(
  { length: EDITOR_CFG.maxHeight - EDITOR_CFG.minHeight + 1 },
  (_, idx) => {
    const val = EDITOR_CFG.minHeight + idx;
    return { value: String(val), label: `${val} H` };
  }
);

const FUNDS_OPTIONS = [1000, 2000, 4000, 6000, 8000, 10000, 15000, 20000].map((g) => ({
  value: String(g),
  label: `${g}G`,
}));

const SYMMETRY_MODES: readonly { readonly id: EditorSymmetry; readonly label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'horizontal', label: 'Horiz' },
  { id: 'vertical', label: 'Vert' },
  { id: 'rotational', label: '180°' },
];

const OWNERS: readonly {
  readonly id: EditorPropertyOwner;
  readonly label: string;
  readonly atlasFaction: 'neutral' | 'crimson' | 'cobalt' | 'amber' | 'emerald';
}[] = [
  { id: null, label: 'Neutral', atlasFaction: 'neutral' },
  { id: 'p1', label: 'Crimson', atlasFaction: 'crimson' },
  { id: 'p2', label: 'Cobalt', atlasFaction: 'cobalt' },
  { id: 'p3', label: 'Amber', atlasFaction: 'amber' },
  { id: 'p4', label: 'Emerald', atlasFaction: 'emerald' },
];

function ownerToFaction(
  owner: EditorPropertyOwner
): 'neutral' | 'crimson' | 'cobalt' | 'amber' | 'emerald' {
  if (owner === 'p1') return 'crimson';
  if (owner === 'p2') return 'cobalt';
  if (owner === 'p3') return 'amber';
  if (owner === 'p4') return 'emerald';
  return 'neutral';
}

function ValidationBanner({ validation }: { readonly validation: MapValidationResult }) {
  if (validation.ok) {
    return (
      <section
        data-testid="editor-validation-ok"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success-border bg-success-bg px-3 py-2 text-label text-success"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{`Playable Map · ${validation.activePlayers.length} Players Ready`}</span>
        </span>
        {validation.warnings.length > 0 ? (
          <span className="text-warning">{validation.warnings[0]?.message}</span>
        ) : null}
      </section>
    );
  }

  return (
    <section
      data-testid="editor-validation-errors"
      className="flex flex-col gap-1 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-label text-destructive"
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
  );
}

function EditorToolControls({
  session,
  scale,
  onTool,
  onSymmetry,
  onResize,
  onFunds,
  onScale,
  onClear,
}: {
  readonly session: MapEditorSession;
  readonly scale: ZoomScale;
  readonly onTool: (t: EditorTool) => void;
  readonly onSymmetry: (s: EditorSymmetry) => void;
  readonly onResize: (w: number, h: number) => void;
  readonly onFunds: (funds: number) => void;
  readonly onScale: (s: ZoomScale) => void;
  readonly onClear: () => void;
}) {
  const { draft } = session;
  const currentFunds = String(draft.startingFunds.p1 ?? EDITOR_CFG.defaultStartingFunds);

  return (
    <section className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Editor tools">
        <ActionButton
          size="sm"
          variant={session.tool === 'brush' ? 'default' : 'outline'}
          data-testid="btn-tool-brush"
          onClick={() => onTool('brush')}
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Brush</span>
        </ActionButton>
        <ActionButton
          size="sm"
          variant={session.tool === 'fill' ? 'default' : 'outline'}
          data-testid="btn-tool-fill"
          onClick={() => onTool('fill')}
        >
          <PaintBucket className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Fill</span>
        </ActionButton>
        <ActionButton
          size="sm"
          variant={session.tool === 'eraser' ? 'default' : 'outline'}
          data-testid="btn-tool-eraser"
          onClick={() => onTool('eraser')}
        >
          <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Eraser</span>
        </ActionButton>
      </div>

      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Mirror symmetry"
      >
        <span className="inline-flex items-center gap-1 text-label font-semibold text-muted-foreground">
          <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Mirror:</span>
        </span>
        {SYMMETRY_MODES.map((m) => (
          <ActionButton
            key={m.id}
            size="sm"
            variant={session.symmetry === m.id ? 'default' : 'outline'}
            data-testid={`btn-sym-${m.id}`}
            onClick={() => onSymmetry(m.id)}
          >
            {m.label}
          </ActionButton>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-20">
          <SelectField
            ariaLabel="Map width"
            value={String(draft.width)}
            options={WIDTH_OPTIONS}
            onChange={(val) => onResize(Number(val), draft.height)}
          />
        </div>
        <div className="w-20">
          <SelectField
            ariaLabel="Map height"
            value={String(draft.height)}
            options={HEIGHT_OPTIONS}
            onChange={(val) => onResize(draft.width, Number(val))}
          />
        </div>
        <div className="w-24">
          <SelectField
            ariaLabel="Starting funds"
            value={currentFunds}
            options={FUNDS_OPTIONS}
            onChange={(val) => onFunds(Number(val))}
          />
        </div>
        {STATE_VISUALS.allowedScales.map((z) => (
          <ActionButton
            key={z}
            size="sm"
            variant={scale === z ? 'default' : 'outline'}
            onClick={() => onScale(z)}
          >
            {`${z}×`}
          </ActionButton>
        ))}
        <ActionButton size="sm" variant="outline" data-testid="btn-editor-clear" onClick={onClear}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear</span>
        </ActionButton>
      </div>
    </section>
  );
}

function TerrainPalettePanel({
  themeId,
  session,
  onSelectTerrain,
  onSelectOwner,
}: {
  readonly themeId: BattleThemeId;
  readonly session: MapEditorSession;
  readonly onSelectTerrain: (id: string) => void;
  readonly onSelectOwner: (owner: EditorPropertyOwner) => void;
}) {
  const terrains = getAllTerrainHelpCards(themeId);
  const landscape = terrains.filter((t) => !PROPERTY_TERRAINS.has(t.id));
  const properties = terrains.filter((t) => PROPERTY_TERRAINS.has(t.id));
  const isPropertySelected = PROPERTY_TERRAINS.has(session.selectedTerrain);
  const factionKey = ownerToFaction(session.selectedOwner);

  return (
    <section
      aria-label="Terrain and property brush palette"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-label font-bold tracking-wide text-muted-foreground uppercase">
            Property Owner:
          </span>
          {OWNERS.map((o) => (
            <ActionButton
              key={o.label}
              size="sm"
              variant={session.selectedOwner === o.id ? 'default' : 'outline'}
              data-testid={`btn-owner-${o.id ?? 'neutral'}`}
              onClick={() => onSelectOwner(o.id)}
            >
              {o.label}
            </ActionButton>
          ))}
        </div>
        {session.symmetry !== 'none' && isPropertySelected ? (
          <StatusBadge tone="action" compact>
            Mirrors opposing faction automatically
          </StatusBadge>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-label font-semibold text-muted-foreground">Properties</p>
        <div className="flex flex-wrap gap-1.5">
          {properties.map((t) => (
            <ActionButton
              key={t.id}
              size="sm"
              variant={
                session.tool !== 'eraser' && session.selectedTerrain === t.id
                  ? 'default'
                  : 'outline'
              }
              data-testid={`btn-terrain-${t.id}`}
              onClick={() => onSelectTerrain(t.id)}
            >
              <SpritePreviewBadge kind="terrain" id={t.id} faction={factionKey} label={t.label} />
              <span>{t.label}</span>
            </ActionButton>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-label font-semibold text-muted-foreground">Landscape & Silo</p>
        <div className="flex flex-wrap gap-1.5">
          {landscape.map((t) => (
            <ActionButton
              key={t.id}
              size="sm"
              variant={
                session.tool !== 'eraser' && session.selectedTerrain === t.id
                  ? 'default'
                  : 'outline'
              }
              data-testid={`btn-terrain-${t.id}`}
              onClick={() => onSelectTerrain(t.id)}
            >
              <SpritePreviewBadge kind="terrain" id={t.id} faction="neutral" label={t.label} />
              <span>{t.label}</span>
            </ActionButton>
          ))}
        </div>
      </div>
    </section>
  );
}

function EditorHeaderBar({
  session,
  savedCount,
  canPlay,
  onBack,
  onNameChange,
  onUndo,
  onRedo,
  onOpenLibrary,
  onExport,
  onSave,
  onPlayNow,
}: {
  readonly session: MapEditorSession;
  readonly savedCount: number;
  readonly canPlay: boolean;
  readonly onBack: () => void;
  readonly onNameChange: (name: string) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onOpenLibrary: () => void;
  readonly onExport: () => void;
  readonly onSave: () => void;
  readonly onPlayNow: () => void;
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton size="sm" variant="outline" data-testid="btn-editor-back" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </ActionButton>
        <div className="w-48 sm:w-64">
          <TextField
            ariaLabel="Custom map name"
            testId="input-editor-map-name"
            value={session.draft.name}
            placeholder="Map name"
            onChange={onNameChange}
          />
        </div>
        {session.dirty ? (
          <StatusBadge tone="caution" compact>
            Unsaved
          </StatusBadge>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-editor-undo"
          disabled={session.undoStack.length === 0}
          aria-label="Undo"
          onClick={onUndo}
        >
          <Undo2 className="h-4 w-4" aria-hidden="true" />
        </ActionButton>
        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-editor-redo"
          disabled={session.redoStack.length === 0}
          aria-label="Redo"
          onClick={onRedo}
        >
          <Redo2 className="h-4 w-4" aria-hidden="true" />
        </ActionButton>
        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-editor-library"
          onClick={onOpenLibrary}
        >
          <FolderOpen className="h-4 w-4" aria-hidden="true" />
          <span>{`Library (${savedCount})`}</span>
        </ActionButton>
        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-editor-export"
          onClick={onExport}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Export</span>
        </ActionButton>
        <ActionButton size="sm" variant="secondary" data-testid="btn-editor-save" onClick={onSave}>
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>Save</span>
        </ActionButton>
        <ActionButton
          size="sm"
          variant="default"
          data-testid="btn-editor-play"
          disabled={!canPlay}
          onClick={onPlayNow}
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          <span>Play Now</span>
        </ActionButton>
      </div>
    </section>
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
  const [showLibrary, setShowLibrary] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const atlasState = useAtlasBitmaps();
  const { maps: savedMaps, saveMap, removeMap } = useCustomMaps();
  const validation = validateCustomMapForUi(session.draft);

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

  return (
    <div data-testid="map-editor-screen" className="mx-auto flex w-full max-w-5xl flex-col gap-3">
      <EditorHeaderBar
        session={session}
        savedCount={savedMaps.length}
        canPlay={validation.ok}
        onBack={onClose}
        onNameChange={(name) => setSession((prev) => updateEditorMeta(prev, { name }))}
        onUndo={() => setSession((prev) => undoEditor(prev))}
        onRedo={() => setSession((prev) => redoEditor(prev))}
        onOpenLibrary={() => setShowLibrary(true)}
        onExport={handleExport}
        onSave={handleSave}
        onPlayNow={handlePlayNow}
      />

      {notice ? (
        <p data-testid="editor-notice" className="px-1 text-label font-semibold text-primary">
          {notice}
        </p>
      ) : null}

      <ValidationBanner validation={validation} />

      <EditorToolControls
        session={session}
        scale={scale}
        onTool={(tool) => setSession((prev) => setEditorTool(prev, tool))}
        onSymmetry={(sym) => setSession((prev) => setEditorSymmetry(prev, sym))}
        onResize={(w, h) => setSession((prev) => resizeEditorMap(prev, w, h))}
        onFunds={(funds) => setSession((prev) => updateEditorMeta(prev, { startingFunds: funds }))}
        onScale={setScale}
        onClear={() => setSession((prev) => clearEditorMap(prev))}
      />

      <MapEditorCanvas
        draft={session.draft}
        atlas={atlasState.atlas}
        scale={scale}
        symmetry={session.symmetry}
        onPaintCoord={(coord) => setSession((prev) => applyEditorToolAt(prev, coord))}
      />

      <TerrainPalettePanel
        themeId={themeId}
        session={session}
        onSelectTerrain={(terrain) => setSession((prev) => setEditorTerrain(prev, terrain))}
        onSelectOwner={(owner) => setSession((prev) => setEditorOwner(prev, owner))}
      />

      <MapLibraryModal
        open={showLibrary}
        savedMaps={savedMaps}
        activeMapId={session.draft.id}
        onLoadMap={(map) => {
          setSession(createMapEditorSession(map));
          setNotice(`Loaded "${map.name}".`);
        }}
        onPlayMap={onPlayCustomMap}
        onImportMap={(map) => {
          void saveMap(map).then((saved) => {
            setSession(createMapEditorSession(saved));
            setNotice(`Imported "${saved.name}" into library.`);
          });
        }}
        onDeleteMap={(id) => {
          void removeMap(id).then(() => setNotice('Deleted saved map.'));
        }}
        onClose={() => setShowLibrary(false)}
      />
    </div>
  );
}
