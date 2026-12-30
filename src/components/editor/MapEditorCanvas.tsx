import { useCallback, useRef, useState, type PointerEvent } from 'react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import type { GridCoord } from '@/engine/battle.types';
import type { CustomMapDocument, EditorSymmetry } from '@/game/tacticsAdapter';
import type { LoadedAtlasSet } from '@/lib/renderer/atlasTypes';
import { renderEditorMapCanvas } from '@/lib/renderer/renderEditorCanvas';

export interface MapEditorCanvasProps {
  readonly draft: CustomMapDocument;
  readonly atlas: LoadedAtlasSet | null;
  readonly scale: ZoomScale;
  readonly symmetry: EditorSymmetry;
  readonly onPaintCoord: (coord: GridCoord) => void;
}

function pointerToTileCoord(
  event: PointerEvent<HTMLCanvasElement>,
  canvas: HTMLCanvasElement,
  width: number,
  height: number
): GridCoord | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * width);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * height);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= width || y >= height) {
    return null;
  }
  return { x, y };
}

export function MapEditorCanvas({
  draft,
  atlas,
  scale,
  symmetry,
  onPaintCoord,
}: MapEditorCanvasProps) {
  const [hoverCoord, setHoverCoord] = useState<GridCoord | null>(null);
  const paintingRef = useRef(false);
  const lastKeyRef = useRef<string | null>(null);

  const widthPx = draft.width * STATE_VISUALS.tileSize * scale;
  const heightPx = draft.height * STATE_VISUALS.tileSize * scale;
  const cssWidthPx = draft.width * STATE_VISUALS.displayTileSize * scale;
  const cssHeightPx = draft.height * STATE_VISUALS.displayTileSize * scale;

  const paintRef = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderEditorMapCanvas(ctx, draft, atlas, scale, symmetry, hoverCoord);
    },
    [atlas, draft, hoverCoord, scale, symmetry]
  );

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLCanvasElement>) => {
      const coord = pointerToTileCoord(event, event.currentTarget, draft.width, draft.height);
      if (!coord) return;
      paintingRef.current = true;
      lastKeyRef.current = `${coord.x},${coord.y}`;
      setHoverCoord(coord);
      onPaintCoord(coord);
    },
    [draft.height, draft.width, onPaintCoord]
  );

  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLCanvasElement>) => {
      const coord = pointerToTileCoord(event, event.currentTarget, draft.width, draft.height);
      setHoverCoord(coord);
      if (!paintingRef.current || !coord) return;
      const key = `${coord.x},${coord.y}`;
      if (key === lastKeyRef.current) return;
      lastKeyRef.current = key;
      onPaintCoord(coord);
    },
    [draft.height, draft.width, onPaintCoord]
  );

  const stopPainting = useCallback(() => {
    paintingRef.current = false;
    lastKeyRef.current = null;
  }, []);

  return (
    <div className="overflow-auto rounded-2xl border border-border bg-slate-950/90 p-2 shadow-inner">
      <div className="mx-auto w-fit">
        <canvas
          ref={paintRef}
          data-testid="map-editor-canvas"
          width={widthPx}
          height={heightPx}
          role="application"
          aria-label={`Map editor grid ${draft.width} by ${draft.height}`}
          style={{ width: `${cssWidthPx}px`, height: `${cssHeightPx}px`, touchAction: 'none' }}
          className="pixelated-canvas block cursor-crosshair rounded-lg select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopPainting}
          onPointerCancel={stopPainting}
          onPointerLeave={() => {
            stopPainting();
            setHoverCoord(null);
          }}
        />
      </div>
      <p className="mt-1.5 text-center font-mono text-label text-muted-foreground">
        {hoverCoord
          ? `Tile (${hoverCoord.x}, ${hoverCoord.y}) · ${draft.tiles[hoverCoord.y]?.[hoverCoord.x] ?? 'plain'}`
          : `${draft.width}×${draft.height} grid · Tap or drag to paint`}
      </p>
    </div>
  );
}
