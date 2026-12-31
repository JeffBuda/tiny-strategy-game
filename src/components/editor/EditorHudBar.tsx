import { Eraser, Hand, PaintBucket, Pencil, Redo2, Undo2 } from 'lucide-react';
import { SpritePreviewBadge } from '@/components/battle/SpritePreviewBadge';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { GridCoord } from '@/engine/battle.types';
import type { EditorTool, MapEditorSession } from '@/game/tacticsAdapter';
import {
  ownerToFaction,
  ownerToLabel,
  PROPERTY_TERRAINS,
  symmetryToLabel,
  type EditorCanvasMode,
} from './editorConstants';

export interface EditorHudBarProps {
  readonly session: MapEditorSession;
  readonly canvasMode: EditorCanvasMode;
  readonly terrainLabels: Readonly<Record<string, string | undefined>>;
  readonly hoverCoord: GridCoord | null;
  readonly onOpenPalette: () => void;
  readonly onSelectTool: (tool: EditorTool) => void;
  readonly onSelectPan: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
}

function ActiveBrushTrigger({
  session,
  canvasMode,
  terrainLabels,
  onOpenPalette,
}: {
  readonly session: MapEditorSession;
  readonly canvasMode: EditorCanvasMode;
  readonly terrainLabels: Readonly<Record<string, string | undefined>>;
  readonly onOpenPalette: () => void;
}) {
  const isProperty = PROPERTY_TERRAINS.has(session.selectedTerrain);
  const terrainLabel = terrainLabels[session.selectedTerrain] ?? session.selectedTerrain;
  const faction = isProperty ? ownerToFaction(session.selectedOwner) : 'neutral';

  if (canvasMode === 'pan') {
    return (
      <ActionButton
        size="sm"
        variant="outline"
        data-testid="editor-active-brush"
        aria-label="Active mode: Pan Map. Open terrain palette"
        className="h-9 min-h-[36px] min-w-0 justify-start gap-2 rounded-lg bg-muted/60 px-2.5"
        onClick={onOpenPalette}
      >
        <Hand className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="truncate font-semibold">Pan Map</span>
      </ActionButton>
    );
  }

  if (session.tool === 'eraser') {
    return (
      <ActionButton
        size="sm"
        variant="outline"
        data-testid="editor-active-brush"
        aria-label="Active tool: Eraser. Open terrain palette"
        className="h-9 min-h-[36px] min-w-0 justify-start gap-2 rounded-lg bg-muted/60 px-2.5"
        onClick={onOpenPalette}
      >
        <Eraser className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="truncate font-semibold">Eraser</span>
        <span className="shrink-0 text-label text-muted-foreground">Plain</span>
      </ActionButton>
    );
  }

  return (
    <ActionButton
      size="sm"
      variant="outline"
      data-testid="editor-active-brush"
      aria-label={`Active brush: ${terrainLabel}. Open terrain palette`}
      className="h-9 min-h-[36px] min-w-0 justify-start gap-2 rounded-lg bg-muted/60 px-2.5"
      onClick={onOpenPalette}
    >
      <SpritePreviewBadge
        kind="terrain"
        id={session.selectedTerrain}
        faction={faction}
        label={terrainLabel}
      />
      <span className="truncate font-semibold">{terrainLabel}</span>
      {isProperty ? (
        <StatusBadge tone="neutral" compact className="shrink-0">
          {ownerToLabel(session.selectedOwner)}
        </StatusBadge>
      ) : null}
    </ActionButton>
  );
}

function EditorToolButtons({
  activeTool,
  isPan,
  onSelectTool,
  onSelectPan,
}: {
  readonly activeTool: EditorTool | null;
  readonly isPan: boolean;
  readonly onSelectTool: (tool: EditorTool) => void;
  readonly onSelectPan: () => void;
}) {
  return (
    <div
      className="flex w-full flex-wrap items-center gap-1 sm:order-2 sm:w-auto"
      role="group"
      aria-label="Editor tools"
    >
      <ActionButton
        size="sm"
        variant={activeTool === 'brush' ? 'default' : 'outline'}
        aria-pressed={activeTool === 'brush'}
        data-testid="btn-tool-brush"
        className="h-9 min-h-[36px] flex-1 gap-1 px-2.5 sm:flex-none"
        onClick={() => onSelectTool('brush')}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Brush</span>
      </ActionButton>
      <ActionButton
        size="sm"
        variant={activeTool === 'fill' ? 'default' : 'outline'}
        aria-pressed={activeTool === 'fill'}
        data-testid="btn-tool-fill"
        className="h-9 min-h-[36px] flex-1 gap-1 px-2.5 sm:flex-none"
        onClick={() => onSelectTool('fill')}
      >
        <PaintBucket className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Fill</span>
      </ActionButton>
      <ActionButton
        size="sm"
        variant={activeTool === 'eraser' ? 'default' : 'outline'}
        aria-pressed={activeTool === 'eraser'}
        data-testid="btn-tool-eraser"
        className="h-9 min-h-[36px] flex-1 gap-1 px-2.5 sm:flex-none"
        onClick={() => onSelectTool('eraser')}
      >
        <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Eraser</span>
      </ActionButton>
      <ActionButton
        size="sm"
        variant={isPan ? 'default' : 'outline'}
        aria-pressed={isPan}
        data-testid="btn-tool-pan"
        className="h-9 min-h-[36px] flex-1 gap-1 px-2.5 sm:flex-none"
        onClick={onSelectPan}
      >
        <Hand className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Pan</span>
      </ActionButton>
    </div>
  );
}

function buildStatusLine(
  session: MapEditorSession,
  canvasMode: EditorCanvasMode,
  terrainLabels: Readonly<Record<string, string | undefined>>,
  hoverCoord: GridCoord | null
): string {
  if (hoverCoord) {
    const tileId = session.draft.tiles[hoverCoord.y]?.[hoverCoord.x] ?? 'plain';
    const tileLabel = terrainLabels[tileId] ?? tileId;
    const prop = session.draft.properties.find((p) => p.x === hoverCoord.x && p.y === hoverCoord.y);
    const ownerSuffix = prop ? ` · ${ownerToLabel(prop.owner)}` : '';
    return `Tile (${hoverCoord.x}, ${hoverCoord.y}) · ${tileLabel}${ownerSuffix}`;
  }
  if (canvasMode === 'pan') {
    return 'Pan mode · Drag map to move or pinch to zoom';
  }
  const mirrorPrefix =
    session.symmetry !== 'none' ? `Mirror ${symmetryToLabel(session.symmetry)} · ` : '';
  const verb =
    session.tool === 'fill' ? 'flood fill' : session.tool === 'eraser' ? 'erase' : 'paint';
  return `${mirrorPrefix}Tap or drag to ${verb} · Pinch or use Pan to move`;
}

export function EditorHudBar({
  session,
  canvasMode,
  terrainLabels,
  hoverCoord,
  onOpenPalette,
  onSelectTool,
  onSelectPan,
  onUndo,
  onRedo,
}: EditorHudBarProps) {
  const activeTool = canvasMode === 'paint' ? session.tool : null;
  const statusLine = buildStatusLine(session, canvasMode, terrainLabels, hoverCoord);

  return (
    <section
      aria-label="Map editor brush and tool HUD"
      data-testid="editor-hud-bar"
      className="shrink-0 border-t border-border bg-card/95 px-3 py-2 backdrop-blur-xs"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <ActiveBrushTrigger
            session={session}
            canvasMode={canvasMode}
            terrainLabels={terrainLabels}
            onOpenPalette={onOpenPalette}
          />

          <div className="flex shrink-0 items-center gap-1 sm:order-3">
            <ActionButton
              size="sm"
              variant="outline"
              data-testid="btn-editor-undo"
              disabled={session.undoStack.length === 0}
              aria-label="Undo"
              className="h-9 min-h-[36px] w-9 p-0"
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
              className="h-9 min-h-[36px] w-9 p-0"
              onClick={onRedo}
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
            </ActionButton>
          </div>

          <EditorToolButtons
            activeTool={activeTool}
            isPan={canvasMode === 'pan'}
            onSelectTool={onSelectTool}
            onSelectPan={onSelectPan}
          />
        </div>

        <p data-testid="editor-status-line" className="truncate text-label text-muted-foreground">
          {statusLine}
        </p>
      </div>
    </section>
  );
}
