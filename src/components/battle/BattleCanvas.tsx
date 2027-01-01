import { useCallback, useRef } from 'react';
import { Minus, Plus } from 'lucide-react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import { ActionButton } from '@/components/elements/ActionButton';
import type { BattleState, GridCoord } from '@/engine/battle.types';
import type { GameAction } from '@/engine/gameStateMachine.types';
import type { BattleDerivedView } from '@/hooks/useBattleDerived';
import {
  captureViewportZoomAnchor,
  createMapStageStyle,
  getCanvasStageOffset,
  syncViewportStageScroll,
  type ViewportLayoutKey,
  type ViewportZoomAnchor,
} from '@/lib/mapViewportStage';
import type { LoadedAtlasSet } from '@/lib/renderer/atlasTypes';
import { renderBattleCanvas } from '@/lib/renderer/renderBattleCanvas';

export interface MapFocusRequest {
  readonly coord: GridCoord;
  readonly seq: number;
}

export interface BattleCanvasProps {
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly atlas: LoadedAtlasSet | null;
  readonly scale: ZoomScale;
  readonly onScaleChange: (next: ZoomScale) => void;
  readonly focusRequest?: MapFocusRequest | null;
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
const PAN_DRAG_THRESHOLD_PX = 8;

interface PointerPoint {
  readonly x: number;
  readonly y: number;
}

interface PointerEventLike {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
}

interface PanAxisResult {
  readonly scroll: number;
  readonly anchorScroll: number;
  readonly anchorClient: number;
}

interface PinchMetrics {
  readonly dist: number;
  readonly midX: number;
  readonly midY: number;
}

interface PinchGesture {
  readonly startDist: number;
  readonly lastMidX: number;
  readonly lastMidY: number;
}

const KEY_DELTAS: Readonly<Record<string, GridCoord | undefined>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

const PINCH_ZOOM_IN_RATIO = 1.3;
const PINCH_ZOOM_OUT_RATIO = 0.76;

function stepZoomScale(current: ZoomScale, delta: -1 | 1): ZoomScale {
  const scales = STATE_VISUALS.allowedScales;
  const idx = scales.indexOf(current);
  const nextIdx = Math.max(0, Math.min(scales.length - 1, idx + delta));
  return scales[nextIdx] ?? current;
}

function getTwoPointerMetrics(pointers: ReadonlyMap<number, PointerPoint>): PinchMetrics | null {
  const iter = pointers.values();
  const a = iter.next();
  const b = iter.next();
  if (a.done || b.done) return null;
  return {
    dist: Math.max(1, Math.hypot(a.value.x - b.value.x, a.value.y - b.value.y)),
    midX: (a.value.x + b.value.x) / 2,
    midY: (a.value.y + b.value.y) / 2,
  };
}

function trySetPointerCapture(target: Element, pointerId: number): void {
  if (typeof target.setPointerCapture !== 'function') return;
  try {
    target.setPointerCapture(pointerId);
  } catch {
    // Ignore rejection for inactive or synthetic touch pointers on WebKit.
  }
}

function tryReleasePointerCapture(target: Element | undefined, pointerId: number): void {
  if (!target || typeof target.releasePointerCapture !== 'function') return;
  if (typeof target.hasPointerCapture === 'function' && !target.hasPointerCapture(pointerId)) {
    return;
  }
  try {
    target.releasePointerCapture(pointerId);
  } catch {
    // Ignore release errors when pointer capture was already dropped.
  }
}

function clampScroll(value: number, maxScroll: number): number {
  if (value <= 0) return 0;
  return maxScroll > 0 ? Math.min(maxScroll, value) : value;
}

function computePanAxis(
  anchorScroll: number,
  anchorClient: number,
  client: number,
  maxScroll: number
): PanAxisResult {
  const raw = anchorScroll - (client - anchorClient);
  if (raw <= 0) {
    return { scroll: 0, anchorScroll: 0, anchorClient: client };
  }
  if (maxScroll > 0 && raw >= maxScroll) {
    return { scroll: maxScroll, anchorScroll: maxScroll, anchorClient: client };
  }
  return { scroll: raw, anchorScroll, anchorClient };
}

function createRemainingPanDrag(
  pointers: ReadonlyMap<number, PointerPoint>,
  viewport: HTMLDivElement | null
): DragGesture | null {
  const remaining = pointers.entries().next();
  if (remaining.done || !viewport) return null;
  return {
    mode: 'pan',
    pointerId: remaining.value[0],
    startClientX: remaining.value[1].x,
    startClientY: remaining.value[1].y,
    startScrollLeft: viewport.scrollLeft,
    startScrollTop: viewport.scrollTop,
    moved: true,
    path: [],
  };
}

function finishPinchPointerRelease(
  pointers: ReadonlyMap<number, PointerPoint>,
  canvas: HTMLCanvasElement | null,
  viewport: HTMLDivElement | null
): { readonly keepPinch: boolean; readonly nextDrag: DragGesture | null } {
  if (pointers.size >= 2) return { keepPinch: true, nextDrag: null };
  if (canvas) canvas.style.transform = '';
  return { keepPinch: false, nextDrag: createRemainingPanDrag(pointers, viewport) };
}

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
  e: PointerEventLike,
  canvas: HTMLCanvasElement,
  viewport: HTMLDivElement,
  derived: BattleDerivedView,
  onDispatch: (action: GameAction) => void
): DragGesture {
  const dx = e.clientX - drag.startClientX;
  const dy = e.clientY - drag.startClientY;
  if (drag.mode === 'pan') {
    if (drag.moved || Math.hypot(dx, dy) > PAN_DRAG_THRESHOLD_PX) {
      const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
      const nextX = computePanAxis(drag.startScrollLeft, drag.startClientX, e.clientX, maxLeft);
      const nextY = computePanAxis(drag.startScrollTop, drag.startClientY, e.clientY, maxTop);
      viewport.scrollLeft = nextX.scroll;
      viewport.scrollTop = nextY.scroll;
      return {
        ...drag,
        moved: true,
        startScrollLeft: nextX.anchorScroll,
        startClientX: nextX.anchorClient,
        startScrollTop: nextY.anchorScroll,
        startClientY: nextY.anchorClient,
      };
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

function updatePinchGesture(
  pinch: PinchGesture,
  metrics: PinchMetrics,
  canvas: HTMLCanvasElement,
  viewport: HTMLDivElement,
  scaleRef: React.RefObject<ZoomScale>,
  onScaleChange: (next: ZoomScale) => void
): PinchGesture {
  const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  viewport.scrollLeft = clampScroll(viewport.scrollLeft - (metrics.midX - pinch.lastMidX), maxLeft);
  viewport.scrollTop = clampScroll(viewport.scrollTop - (metrics.midY - pinch.lastMidY), maxTop);

  const ratio = metrics.dist / pinch.startDist;
  const delta: -1 | 1 | 0 =
    ratio >= PINCH_ZOOM_IN_RATIO ? 1 : ratio <= PINCH_ZOOM_OUT_RATIO ? -1 : 0;

  if (delta !== 0) {
    const next = stepZoomScale(scaleRef.current, delta);
    canvas.style.transform = '';
    if (next !== scaleRef.current) {
      onScaleChange(next);
      scaleRef.current = next;
      return { startDist: metrics.dist, lastMidX: metrics.midX, lastMidY: metrics.midY };
    }
    return { ...pinch, lastMidX: metrics.midX, lastMidY: metrics.midY };
  }

  const clamped = Math.max(0.82, Math.min(1.22, ratio));
  canvas.style.transform = `scale(${clamped.toFixed(3)})`;
  return { ...pinch, lastMidX: metrics.midX, lastMidY: metrics.midY };
}

function finishSinglePointerDrag(
  drag: DragGesture,
  e: PointerEventLike,
  canvas: HTMLCanvasElement,
  derived: BattleDerivedView,
  onDispatch: (action: GameAction) => void
): void {
  const dest = drag.path.at(-1);
  if (drag.mode === 'path' && drag.path.length >= 2 && dest) {
    onDispatch({ type: 'BATTLE_MOVE_UNIT', payload: { to: dest, path: drag.path } });
    return;
  }
  if (drag.moved) return;
  const coord = tileFromPointer(canvas, e.clientX, e.clientY, derived.mapWidth, derived.mapHeight);
  if (coord) onDispatch({ type: 'BATTLE_SELECT_TILE', payload: coord });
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
    attackZoneCoords: snap.derived.attackZoneCoords,
    attackRangeCoords: snap.derived.attackRangeCoords,
    siloBlastCoords: snap.derived.siloBlastCoords,
    visibilityGrid: snap.derived.visibilityGrid,
    lockedForecast: snap.derived.lockedForecast,
    combatStartMs,
  });
}

function centerTileInViewport(
  viewport: HTMLDivElement,
  canvas: HTMLCanvasElement | null,
  coord: GridCoord,
  tilePx: number
): void {
  const offset = getCanvasStageOffset(canvas);
  const targetX = Math.max(0, offset.left + (coord.x + 0.5) * tilePx - viewport.clientWidth / 2);
  const targetY = Math.max(0, offset.top + (coord.y + 0.5) * tilePx - viewport.clientHeight / 2);
  if (typeof viewport.scrollTo === 'function') {
    viewport.scrollTo({ left: targetX, top: targetY, behavior: 'smooth' });
    return;
  }
  viewport.scrollLeft = targetX;
  viewport.scrollTop = targetY;
}

function FloatingZoomControls({
  scale,
  onScaleChange,
}: {
  readonly scale: ZoomScale;
  readonly onScaleChange: (next: ZoomScale) => void;
}) {
  const minScale = STATE_VISUALS.allowedScales[0];
  const maxScale = STATE_VISUALS.allowedScales[STATE_VISUALS.allowedScales.length - 1];

  return (
    <div
      role="group"
      aria-label="Map zoom controls"
      data-testid="map-zoom-controls"
      className="pointer-events-auto absolute top-2 right-2 z-20 flex items-center gap-1 rounded-full border border-border/90 bg-card/90 p-1 shadow-md backdrop-blur-xs"
    >
      <ActionButton
        size="sm"
        variant="ghost"
        data-testid="btn-zoom-out"
        aria-label="Zoom out"
        disabled={scale <= minScale}
        className="h-8 min-h-0 w-8 rounded-full p-0"
        onClick={() => onScaleChange(stepZoomScale(scale, -1))}
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </ActionButton>
      {STATE_VISUALS.allowedScales.map((z) => (
        <ActionButton
          key={z}
          size="sm"
          variant={scale === z ? 'default' : 'ghost'}
          data-testid={`btn-zoom-${z}x`}
          aria-pressed={scale === z}
          className="h-8 min-h-0 rounded-full px-2.5 font-mono text-label"
          onClick={() => onScaleChange(z)}
        >
          {`${z}×`}
        </ActionButton>
      ))}
      <ActionButton
        size="sm"
        variant="ghost"
        data-testid="btn-zoom-in"
        aria-label="Zoom in"
        disabled={scale >= maxScale}
        className="h-8 min-h-0 w-8 rounded-full p-0"
        onClick={() => onScaleChange(stepZoomScale(scale, 1))}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </ActionButton>
    </div>
  );
}

function createInitialDragGesture(
  e: React.PointerEvent<HTMLDivElement>,
  canvas: HTMLCanvasElement,
  viewport: HTMLDivElement,
  battle: BattleState,
  derived: BattleDerivedView
): DragGesture {
  const coord = tileFromPointer(canvas, e.clientX, e.clientY, derived.mapWidth, derived.mapHeight);
  const pathStart = coord !== null && isPathDragStart(battle, derived, coord) ? coord : null;
  return {
    mode: pathStart ? 'path' : 'pan',
    pointerId: e.pointerId,
    startClientX: e.clientX,
    startClientY: e.clientY,
    startScrollLeft: viewport.scrollLeft,
    startScrollTop: viewport.scrollTop,
    moved: false,
    path: pathStart ? [pathStart] : [],
  };
}

function bindViewportListeners(
  node: HTMLDivElement,
  scaleRef: React.RefObject<ZoomScale>,
  onScaleChangeRef: React.RefObject<(next: ZoomScale) => void>,
  pointerHandlersRef: React.RefObject<{
    readonly handlePointerMove: (e: PointerEventLike) => void;
    readonly releasePointer: (e: PointerEventLike, commitTap: boolean) => void;
  }>
): () => void {
  const handleWheel = (event: WheelEvent): void => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const next = stepZoomScale(scaleRef.current, event.deltaY < 0 ? 1 : -1);
    if (next !== scaleRef.current) onScaleChangeRef.current(next);
  };
  const preventNativeTouchScroll = (event: TouchEvent): void => {
    if (event.cancelable) event.preventDefault();
  };
  const isOutsideViewport = (target: EventTarget | null): boolean =>
    !(target instanceof Node && node.contains(target));
  const handleWindowPointerMove = (event: PointerEvent): void => {
    if (isOutsideViewport(event.target)) pointerHandlersRef.current.handlePointerMove(event);
  };
  const handleWindowPointerUp = (event: PointerEvent): void => {
    if (isOutsideViewport(event.target)) pointerHandlersRef.current.releasePointer(event, true);
  };
  const handleWindowPointerCancel = (event: PointerEvent): void => {
    if (isOutsideViewport(event.target)) pointerHandlersRef.current.releasePointer(event, false);
  };

  node.addEventListener('wheel', handleWheel, { passive: false });
  node.addEventListener('touchmove', preventNativeTouchScroll, { passive: false });
  window.addEventListener('pointermove', handleWindowPointerMove);
  window.addEventListener('pointerup', handleWindowPointerUp);
  window.addEventListener('pointercancel', handleWindowPointerCancel);
  return () => {
    node.removeEventListener('wheel', handleWheel);
    node.removeEventListener('touchmove', preventNativeTouchScroll);
    window.removeEventListener('pointermove', handleWindowPointerMove);
    window.removeEventListener('pointerup', handleWindowPointerUp);
    window.removeEventListener('pointercancel', handleWindowPointerCancel);
  };
}

function clearStalePrimaryPointers(
  e: React.PointerEvent<HTMLDivElement>,
  activePointers: Map<number, PointerPoint>,
  capturedTargets: Map<number, Element>
): boolean {
  if (!e.isPrimary || activePointers.size === 0) return false;
  activePointers.clear();
  capturedTargets.clear();
  return true;
}

function useBattlePointerGestures({
  battle,
  derived,
  canvasElRef,
  viewportRef,
  scaleRef,
  onScaleChangeRef,
  onDispatch,
}: {
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly canvasElRef: React.RefObject<HTMLCanvasElement | null>;
  readonly viewportRef: React.RefObject<HTMLDivElement | null>;
  readonly scaleRef: React.RefObject<ZoomScale>;
  readonly onScaleChangeRef: React.RefObject<(next: ZoomScale) => void>;
  readonly onDispatch: (action: GameAction) => void;
}) {
  const dragRef = useRef<DragGesture | null>(null);
  const activePointersRef = useRef<Map<number, PointerPoint>>(new Map());
  const capturedTargetsRef = useRef<Map<number, Element>>(new Map());
  const pinchRef = useRef<PinchGesture | null>(null);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const canvas = canvasElRef.current;
      const viewport = viewportRef.current;
      if (!canvas || !viewport) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      if (clearStalePrimaryPointers(e, activePointersRef.current, capturedTargetsRef.current)) {
        pinchRef.current = null;
        dragRef.current = null;
      }

      const captureTarget =
        e.target instanceof Element && viewport.contains(e.target) ? e.target : viewport;
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      capturedTargetsRef.current.set(e.pointerId, captureTarget);
      trySetPointerCapture(captureTarget, e.pointerId);

      const pinch = getTwoPointerMetrics(activePointersRef.current);
      if (pinch !== null) {
        dragRef.current = null;
        pinchRef.current = {
          startDist: pinch.dist,
          lastMidX: pinch.midX,
          lastMidY: pinch.midY,
        };
        return;
      }

      dragRef.current = createInitialDragGesture(e, canvas, viewport, battle, derived);
    },
    [battle, canvasElRef, derived, viewportRef]
  );

  const handlePointerMove = useCallback(
    (e: PointerEventLike) => {
      const canvas = canvasElRef.current;
      const viewport = viewportRef.current;
      if (!canvas || !viewport) return;

      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      const pinchMetrics = pinchRef.current
        ? getTwoPointerMetrics(activePointersRef.current)
        : null;
      if (pinchRef.current && pinchMetrics !== null) {
        pinchRef.current = updatePinchGesture(
          pinchRef.current,
          pinchMetrics,
          canvas,
          viewport,
          scaleRef,
          onScaleChangeRef.current
        );
        return;
      }

      const drag = dragRef.current;
      if (drag?.pointerId !== e.pointerId) return;
      dragRef.current = advanceDragGesture(drag, e, canvas, viewport, derived, onDispatch);
    },
    [canvasElRef, derived, onDispatch, onScaleChangeRef, scaleRef, viewportRef]
  );

  const releasePointer = useCallback(
    (e: PointerEventLike, commitTap: boolean) => {
      const canvas = canvasElRef.current;
      const viewport = viewportRef.current;
      const hadPointer = activePointersRef.current.delete(e.pointerId);
      tryReleasePointerCapture(capturedTargetsRef.current.get(e.pointerId), e.pointerId);
      capturedTargetsRef.current.delete(e.pointerId);
      if (!hadPointer && dragRef.current?.pointerId !== e.pointerId) return;

      if (pinchRef.current) {
        const res = finishPinchPointerRelease(activePointersRef.current, canvas, viewport);
        if (!res.keepPinch) pinchRef.current = null;
        dragRef.current = res.nextDrag;
        return;
      }

      const drag = dragRef.current;
      if (drag?.pointerId !== e.pointerId) return;
      dragRef.current = null;
      if (commitTap && canvas) {
        finishSinglePointerDrag(drag, e, canvas, derived, onDispatch);
      }
    },
    [canvasElRef, derived, onDispatch, viewportRef]
  );

  return { handlePointerDown, handlePointerMove, releasePointer };
}

function startCanvasRenderLoop(
  canvas: HTMLCanvasElement,
  snapshotRef: React.RefObject<RenderFrameSnapshot>,
  lastEventIdRef: React.RefObject<number>,
  combatStartMsRef: React.RefObject<number | null>
): () => void {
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
  return () => {
    window.cancelAnimationFrame(rafId);
  };
}

export function BattleCanvas({
  battle,
  derived,
  atlas,
  scale,
  onScaleChange,
  focusRequest = null,
  onDispatch,
}: BattleCanvasProps) {
  const tilePx = STATE_VISUALS.tileSize * scale;
  const cssTilePx = STATE_VISUALS.displayTileSize * scale;
  const canvasW = derived.mapWidth * tilePx;
  const canvasH = derived.mapHeight * tilePx;
  const cssW = derived.mapWidth * cssTilePx;
  const cssH = derived.mapHeight * cssTilePx;
  const mapKey = `${battle.mapId}:${derived.mapWidth}x${derived.mapHeight}`;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const viewportLayoutRef = useRef<ViewportLayoutKey | null>(null);
  const pendingZoomAnchorRef = useRef<ViewportZoomAnchor | null>(null);
  const lastFocusSeqRef = useRef<number>(0);
  const lastEventIdRef = useRef<number>(battle.lastCombatEvent?.eventId ?? 0);
  const combatStartMsRef = useRef<number | null>(null);
  const scaleRef = useRef<ZoomScale>(scale);

  const handleScaleChange = useCallback(
    (next: ZoomScale) => {
      if (next === scaleRef.current) return;
      const viewport = viewportRef.current;
      if (viewport) {
        pendingZoomAnchorRef.current = captureViewportZoomAnchor(
          viewport,
          canvasElRef.current,
          cssW,
          cssH
        );
      }
      onScaleChange(next);
    },
    [cssH, cssW, onScaleChange]
  );

  const onScaleChangeRef = useRef(handleScaleChange);
  const snapshotRef = useRef<RenderFrameSnapshot>({ battle, derived, atlas, scale });

  const { handlePointerDown, handlePointerMove, releasePointer } = useBattlePointerGestures({
    battle,
    derived,
    canvasElRef,
    viewportRef,
    scaleRef,
    onScaleChangeRef,
    onDispatch,
  });

  const pointerHandlersRef = useRef({ handlePointerMove, releasePointer });

  const syncViewportRef = useCallback(
    (node: HTMLDivElement | null) => {
      viewportRef.current = node;
      scaleRef.current = scale;
      onScaleChangeRef.current = handleScaleChange;
      snapshotRef.current = { battle, derived, atlas, scale };
      pointerHandlersRef.current = { handlePointerMove, releasePointer };
      if (!node) return;

      syncViewportStageScroll(node, canvasElRef.current, viewportLayoutRef, pendingZoomAnchorRef, {
        mapKey,
        cssW,
        cssH,
      });

      if (focusRequest && focusRequest.seq !== lastFocusSeqRef.current) {
        lastFocusSeqRef.current = focusRequest.seq;
        centerTileInViewport(node, canvasElRef.current, focusRequest.coord, cssTilePx);
      }

      return bindViewportListeners(node, scaleRef, onScaleChangeRef, pointerHandlersRef);
    },
    [
      atlas,
      battle,
      cssH,
      cssTilePx,
      cssW,
      derived,
      focusRequest,
      handlePointerMove,
      handleScaleChange,
      mapKey,
      releasePointer,
      scale,
    ]
  );

  // React 19 ref callback drives the rAF loop with zero useEffect calls (20 FPS idle, 60 FPS active).
  const bindCanvasLoop = useCallback((canvas: HTMLCanvasElement | null) => {
    canvasElRef.current = canvas;
    if (!canvas) return;
    return startCanvasRenderLoop(canvas, snapshotRef, lastEventIdRef, combatStartMsRef);
  }, []);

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

  const stageStyle = createMapStageStyle(cssW, cssH);

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden bg-[#1B1E2E]">
      <FloatingZoomControls scale={scale} onScaleChange={handleScaleChange} />
      <div
        ref={syncViewportRef}
        tabIndex={0}
        role="application"
        aria-label="Tiny Strategy Game tactical battle map"
        data-testid="battle-viewport"
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => releasePointer(e, true)}
        onPointerCancel={(e) => releasePointer(e, false)}
        className="h-full w-full min-w-0 touch-none overflow-auto overscroll-contain select-none focus:ring-2 focus:ring-ring focus:outline-hidden focus:ring-inset"
      >
        <div className="flex min-h-full w-fit min-w-full" style={stageStyle}>
          <canvas
            ref={bindCanvasLoop}
            width={canvasW}
            height={canvasH}
            data-testid="battle-canvas"
            style={{ width: `${cssW}px`, height: `${cssH}px` }}
            className="pixelated-canvas m-auto block shrink-0 origin-center transition-transform duration-75 select-none"
          />
        </div>
      </div>
    </div>
  );
}
