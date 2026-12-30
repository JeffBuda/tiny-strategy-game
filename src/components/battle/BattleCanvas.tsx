import { useCallback, useRef } from 'react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import type { BattleState, GridCoord } from '@/engine/battle.types';
import type { GameAction } from '@/engine/gameStateMachine.types';
import type { BattleDerivedView } from '@/hooks/useBattleDerived';
import type { LoadedAtlasSet } from '@/lib/renderer/atlasTypes';
import { renderBattleCanvas } from '@/lib/renderer/renderBattleCanvas';

export interface BattleCanvasProps {
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly atlas: LoadedAtlasSet | null;
  readonly scale: ZoomScale;
  readonly onDispatch: (action: GameAction) => void;
}

interface RenderFrameSnapshot {
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly atlas: LoadedAtlasSet | null;
  readonly scale: ZoomScale;
}

interface DragGesture {
  readonly mode: 'path' | 'pan';
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly startScrollLeft: number;
  readonly startScrollTop: number;
  readonly moved: boolean;
  readonly path: readonly GridCoord[];
}

const IDLE_FRAME_INTERVAL_MS = 50;

const KEY_DELTAS: Readonly<Record<string, GridCoord | undefined>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

function tileFromPointer(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  width: number,
  height: number
): GridCoord | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = Math.floor(((clientX - rect.left) / rect.width) * width);
  const y = Math.floor(((clientY - rect.top) / rect.height) * height);
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  return { x, y };
}

function isPathDragStart(
  battle: BattleState,
  derived: BattleDerivedView,
  coord: GridCoord
): boolean {
  const sel = derived.selectedUnit;
  if (!sel || battle.tactical.pendingAction !== null || battle.targetMode?.kind === 'silo') {
    return false;
  }
  return sel.position.x === coord.x && sel.position.y === coord.y;
}

function advanceDragGesture(
  drag: DragGesture,
  e: React.PointerEvent<HTMLCanvasElement>,
  canvas: HTMLCanvasElement,
  viewport: HTMLDivElement,
  derived: BattleDerivedView,
  onDispatch: (action: GameAction) => void
): DragGesture {
  const dx = e.clientX - drag.startClientX;
  const dy = e.clientY - drag.startClientY;
  if (drag.mode === 'pan') {
    if (Math.hypot(dx, dy) > 8) {
      viewport.scrollLeft = drag.startScrollLeft - dx;
      viewport.scrollTop = drag.startScrollTop - dy;
      return { ...drag, moved: true };
    }
    return drag;
  }
  const coord = tileFromPointer(canvas, e.clientX, e.clientY, derived.mapWidth, derived.mapHeight);
  if (!coord) return drag;
  const nextPath = derived.extendDragPath(drag.path, coord);
  if (nextPath && nextPath !== drag.path) {
    onDispatch({ type: 'BATTLE_SET_PATH', payload: { path: nextPath } });
    return { ...drag, moved: true, path: nextPath };
  }
  return drag;
}

function renderSnapshotFrame(
  canvas: HTMLCanvasElement,
  snap: RenderFrameSnapshot,
  nowMs: number,
  combatStartMs: number | null
): boolean {
  const ctx = snap.atlas ? canvas.getContext('2d') : null;
  if (!ctx || !snap.atlas) return false;
  return renderBattleCanvas(ctx, {
    battle: snap.battle,
    atlas: snap.atlas,
    scale: snap.scale,
    nowMs,
    reachableCoords: snap.derived.reachableCoords,
    loadJoinCoords: snap.derived.loadJoinCoords,
    unloadCoords: snap.derived.unloadCoords,
    attackRangeCoords: snap.derived.attackRangeCoords,
    siloBlastCoords: snap.derived.siloBlastCoords,
    visibilityGrid: snap.derived.visibilityGrid,
    lockedForecast: snap.derived.lockedForecast,
    combatStartMs,
  });
}

export function BattleCanvas({ battle, derived, atlas, scale, onDispatch }: BattleCanvasProps) {
  const tilePx = STATE_VISUALS.tileSize * scale;
  const cssTilePx = STATE_VISUALS.displayTileSize * scale;
  const canvasW = derived.mapWidth * tilePx;
  const canvasH = derived.mapHeight * tilePx;
  const cssW = derived.mapWidth * cssTilePx;
  const cssH = derived.mapHeight * cssTilePx;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragGesture | null>(null);
  const lastEventIdRef = useRef<number>(battle.lastCombatEvent?.eventId ?? 0);
  const combatStartMsRef = useRef<number | null>(null);
  const snapshotRef = useRef<RenderFrameSnapshot>({ battle, derived, atlas, scale });

  const syncLatestRef = useCallback(
    (node: HTMLDivElement | null) => {
      viewportRef.current = node;
      snapshotRef.current = { battle, derived, atlas, scale };
    },
    [atlas, battle, derived, scale]
  );

  // React 19 ref callback drives the rAF loop with zero useEffect calls (20 FPS idle, 60 FPS active).
  const bindCanvasLoop = useCallback((canvas: HTMLCanvasElement | null) => {
    canvasElRef.current = canvas;
    if (!canvas) return;
    let rafId = 0;
    let lastDrawMs = -Infinity;
    let lastDrawnSnap: RenderFrameSnapshot | null = null;
    let combatActive = false;
    const frame = (nowMs: number) => {
      const snap = snapshotRef.current;
      const curEventId = snap.battle.lastCombatEvent?.eventId ?? 0;
      if (curEventId !== lastEventIdRef.current) {
        lastEventIdRef.current = curEventId;
        combatStartMsRef.current = nowMs;
      }
      if (combatActive || snap !== lastDrawnSnap || nowMs - lastDrawMs >= IDLE_FRAME_INTERVAL_MS) {
        lastDrawMs = nowMs;
        lastDrawnSnap = snap;
        combatActive = renderSnapshotFrame(canvas, snap, nowMs, combatStartMsRef.current);
      }
      rafId = window.requestAnimationFrame(frame);
    };
    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasElRef.current;
      const viewport = viewportRef.current;
      if (!canvas || !viewport) return;
      const coord = tileFromPointer(
        canvas,
        e.clientX,
        e.clientY,
        derived.mapWidth,
        derived.mapHeight
      );
      if (!coord) return;
      const onSel = isPathDragStart(battle, derived, coord);
      canvas.setPointerCapture(e.pointerId);
      dragRef.current = {
        mode: onSel ? 'path' : 'pan',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startScrollLeft: viewport.scrollLeft,
        startScrollTop: viewport.scrollTop,
        moved: false,
        path: onSel ? [coord] : [],
      };
    },
    [battle, derived]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      const canvas = canvasElRef.current;
      const viewport = viewportRef.current;
      if (drag?.pointerId !== e.pointerId || !canvas || !viewport) return;
      dragRef.current = advanceDragGesture(drag, e, canvas, viewport, derived, onDispatch);
    },
    [derived, onDispatch]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      const canvas = canvasElRef.current;
      dragRef.current = null;
      if (!drag || !canvas) return;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      const dest = drag.path.at(-1);
      if (drag.mode === 'path' && drag.path.length >= 2 && dest) {
        onDispatch({ type: 'BATTLE_MOVE_UNIT', payload: { to: dest, path: drag.path } });
        return;
      }
      if (drag.moved) return;
      const coord = tileFromPointer(
        canvas,
        e.clientX,
        e.clientY,
        derived.mapWidth,
        derived.mapHeight
      );
      if (coord) onDispatch({ type: 'BATTLE_SELECT_TILE', payload: coord });
    },
    [derived.mapHeight, derived.mapWidth, onDispatch]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const delta = KEY_DELTAS[e.key];
      if (delta) {
        e.preventDefault();
        const nx = Math.max(0, Math.min(derived.mapWidth - 1, battle.cursor.x + delta.x));
        const ny = Math.max(0, Math.min(derived.mapHeight - 1, battle.cursor.y + delta.y));
        onDispatch({ type: 'BATTLE_SELECT_TILE', payload: { x: nx, y: ny } });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onDispatch({ type: 'BATTLE_CANCEL' });
      }
    },
    [battle.cursor.x, battle.cursor.y, derived.mapHeight, derived.mapWidth, onDispatch]
  );

  return (
    <div
      ref={syncLatestRef}
      tabIndex={0}
      role="application"
      aria-label="Tiny Strategy Game tactical battle map"
      data-testid="battle-viewport"
      onKeyDown={handleKeyDown}
      className="relative w-full overflow-auto rounded-xl border border-border bg-[#1B1E2E] shadow-inner focus:ring-2 focus:ring-ring focus:outline-hidden"
    >
      <div className="flex min-w-fit items-center justify-center p-1">
        <canvas
          ref={bindCanvasLoop}
          width={canvasW}
          height={canvasH}
          data-testid="battle-canvas"
          style={{ width: `${cssW}px`, height: `${cssH}px` }}
          className="pixelated-canvas block select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
        />
      </div>
    </div>
  );
}
