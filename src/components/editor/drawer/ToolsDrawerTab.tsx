import {
  Eraser,
  FlipHorizontal2,
  Hand,
  PaintBucket,
  Pencil,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import type { EditorSymmetry, EditorTool, MapEditorSession } from '@/game/tacticsAdapter';
import { SYMMETRY_MODES, type EditorCanvasMode } from '../editorConstants';

export interface ToolsDrawerTabProps {
  readonly session: MapEditorSession;
  readonly canvasMode: EditorCanvasMode;
  readonly onSelectTool: (tool: EditorTool) => void;
  readonly onSelectPan: () => void;
  readonly onSelectSymmetry: (symmetry: EditorSymmetry) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onClear: () => void;
}

export function ToolsDrawerTab({
  session,
  canvasMode,
  onSelectTool,
  onSelectPan,
  onSelectSymmetry,
  onUndo,
  onRedo,
  onClear,
}: ToolsDrawerTabProps) {
  const isPaint = canvasMode === 'paint';

  return (
    <div data-testid="drawer-tools-tab" className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <FlipHorizontal2 className="h-4 w-4 text-primary" aria-hidden="true" />
          <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
            Mirror Symmetry
          </h3>
        </div>
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Mirror symmetry">
          {SYMMETRY_MODES.map((m) => (
            <ActionButton
              key={m.id}
              size="sm"
              variant={session.symmetry === m.id ? 'default' : 'outline'}
              aria-pressed={session.symmetry === m.id}
              data-testid={`btn-sym-${m.id}`}
              className="h-10 min-h-[40px]"
              onClick={() => onSelectSymmetry(m.id)}
            >
              {m.label}
            </ActionButton>
          ))}
        </div>
        <p className="text-label text-muted-foreground">
          Owned properties automatically mirror to the opposing faction when symmetry is enabled.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
          Canvas Mode
        </h3>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <ActionButton
            size="sm"
            variant={isPaint && session.tool === 'brush' ? 'default' : 'outline'}
            className="h-10 min-h-[40px]"
            onClick={() => onSelectTool('brush')}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>Brush</span>
          </ActionButton>
          <ActionButton
            size="sm"
            variant={isPaint && session.tool === 'fill' ? 'default' : 'outline'}
            className="h-10 min-h-[40px]"
            onClick={() => onSelectTool('fill')}
          >
            <PaintBucket className="h-4 w-4" aria-hidden="true" />
            <span>Flood Fill</span>
          </ActionButton>
          <ActionButton
            size="sm"
            variant={isPaint && session.tool === 'eraser' ? 'default' : 'outline'}
            className="h-10 min-h-[40px]"
            onClick={() => onSelectTool('eraser')}
          >
            <Eraser className="h-4 w-4" aria-hidden="true" />
            <span>Eraser</span>
          </ActionButton>
          <ActionButton
            size="sm"
            variant={canvasMode === 'pan' ? 'default' : 'outline'}
            className="h-10 min-h-[40px]"
            onClick={onSelectPan}
          >
            <Hand className="h-4 w-4" aria-hidden="true" />
            <span>Pan Map</span>
          </ActionButton>
        </div>
      </section>

      <section className="flex flex-col gap-2 border-t border-border pt-3">
        <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
          History & Reset
        </h3>
        <div className="flex flex-wrap gap-2">
          <ActionButton
            size="sm"
            variant="outline"
            disabled={session.undoStack.length === 0}
            className="h-10 min-h-[40px]"
            onClick={onUndo}
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            <span>{`Undo (${session.undoStack.length})`}</span>
          </ActionButton>
          <ActionButton
            size="sm"
            variant="outline"
            disabled={session.redoStack.length === 0}
            className="h-10 min-h-[40px]"
            onClick={onRedo}
          >
            <Redo2 className="h-4 w-4" aria-hidden="true" />
            <span>{`Redo (${session.redoStack.length})`}</span>
          </ActionButton>
          <ActionButton
            size="sm"
            variant="outline"
            data-testid="btn-editor-clear"
            className="h-10 min-h-[40px]"
            onClick={onClear}
          >
            <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
            <span>Clear Map</span>
          </ActionButton>
        </div>
      </section>
    </div>
  );
}
