import { useCallback, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import { ActionButton } from '@/components/elements/ActionButton';
import type { GridCoord } from '@/engine/battle.types';
import type { CustomMapDocument, EditorSymmetry } from '@/game/tacticsAdapter';
import {
  captureViewportZoomAnchor,
  createMapStageStyle,
  syncViewportStageScroll,
  type ViewportLayoutKey,
  type ViewportZoomAnchor,
} from '@/lib/mapViewportStage';
import type { LoadedAtlasSet } from '@/lib/renderer/atlasTypes';
import { renderEditorMapCanvas } from '@/lib/renderer/renderEditorCanvas';
import type { EditorCanvasMode } from './editorConstants';

export interface MapEditorCanvasProps {
  readonly draft: CustomMapDocument;
  readonly atlas: LoadedAtlasSet | null;
  readonly scale: ZoomScale;
  readonly symmetry: EditorSymmetry;
  readonly interactionMode: EditorCanvasMode;
  readonly onScaleChange: (next: ZoomScale) => void;
  readonly onPaintCoord: (coord: GridCoord) => void;
  readonly onHoverCoordChange?: (coord: GridCoord | null) => void;
}

interface PointerPoint {
  readonly x: number;
  readonly y: number;
}

interface PointerEventLike {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
}

interface PanDragState {
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly startScrollLeft: number;
  readonly startScrollTop: number;
}

interface PinchState {
  readonly startDist: number;
  readonly lastMidX: number;
  readonly lastMidY: number;
}

interface PinchMetrics {
  readonly dist: number;
  readonly midX: number;
  readonly midY: number;
}

interface PanAxisResult {
  readonly scroll: number;
  readonly anchorScroll: number;
  readonly anchorClient: number;
}

const PINCH_ZOOM_IN_RATIO = 1.3;
const PINCH_ZOOM_OUT_RATIO = 0.76;

function stepEditorZoom(current: ZoomScale, delta: -1 | 1): ZoomScale {
  const scales = STATE_VISUALS.allowedScales;
  const idx = scales.indexOf(current);
  const nextIdx = Math.max(0, Math.min(scales.length - 1, idx + delta));
  return scales[nextIdx] ?? current;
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
  if (raw <= 0) return { scroll: 0, anchorScroll: 0, anchorClient: client };
  if (maxScroll > 0 && raw >= maxScroll) {
    return { scroll: maxScroll, anchorScroll: maxScroll, anchorClient: client };
  }
  return { scroll: raw, anchorScroll, anchorClient };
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
    // Ignore rejection for synthetic or inactive touch pointers.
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
    // Ignore release errors when capture was already dropped.
  }
}

function pointerToTileCoord(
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
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= width || y >= height) {
    return null;
  }
  return { x, y };
}

function advanceEditorPan(
  pan: PanDragState,
  e: PointerEventLike,
  viewport: HTMLDivElement
): PanDragState {
  const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const nextX = computePanAxis(pan.startScrollLeft, pan.startClientX, e.clientX, maxLeft);
  const nextY = computePanAxis(pan.startScrollTop, pan.startClientY, e.clientY, maxTop);
  viewport.scrollLeft = nextX.scroll;
  viewport.scrollTop = nextY.scroll;
  return {
    ...pan,
    startScrollLeft: nextX.anchorScroll,
    startClientX: nextX.anchorClient,
    startScrollTop: nextY.anchorScroll,
    startClientY: nextY.anchorClient,
  };
}

function advanceEditorPinch(
  pinch: PinchState,
  metrics: PinchMetrics,
  canvas: HTMLCanvasElement,
  viewport: HTMLDivElement,
  scaleRef: React.RefObject<ZoomScale>,
  onScaleChange: (next: ZoomScale) => void
): PinchState {
  const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  viewport.scrollLeft = clampScroll(viewport.scrollLeft - (metrics.midX - pinch.lastMidX), maxLeft);
  viewport.scrollTop = clampScroll(viewport.scrollTop - (metrics.midY - pinch.lastMidY), maxTop);

  const ratio = metrics.dist / pinch.startDist;
  const delta: -1 | 1 | 0 =
    ratio >= PINCH_ZOOM_IN_RATIO ? 1 : ratio <= PINCH_ZOOM_OUT_RATIO ? -1 : 0;

  if (delta !== 0) {
    const next = stepEditorZoom(scaleRef.current, delta);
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

function createRemainingPan(
  pointers: ReadonlyMap<number, PointerPoint>,
  viewport: HTMLDivElement | null
): PanDragState | null {
  const remaining = pointers.entries().next();
  if (remaining.done || !viewport) return null;
  return {
    pointerId: remaining.value[0],
    startClientX: remaining.value[1].x,
    startClientY: remaining.value[1].y,
    startScrollLeft: viewport.scrollLeft,
    startScrollTop: viewport.scrollTop,
  };
}

function bindEditorViewportListeners(
  node: HTMLDivElement,
  scaleRef: React.RefObject<ZoomScale>,
  onScaleChangeRef: React.RefObject<(next: ZoomScale) => void>,
  pointerHandlersRef: React.RefObject<{
    readonly handlePointerMove: (e: PointerEventLike) => void;
    readonly releasePointer: (e: PointerEventLike) => void;
  }>
): () => void {
  const handleWheel = (event: WheelEvent): void => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const next = stepEditorZoom(scaleRef.current, event.deltaY < 0 ? 1 : -1);
    if (next !== scaleRef.current) onScaleChangeRef.current(next);
  };
  const preventNativeTouchScroll = (event: TouchEvent): void => {
    if (event.cancelable) event.preventDefault();
  };
  const isOutsideViewport = (target: EventTarget | null): boolean =>
    !(target instanceof Node && node.contains(target));
  const handleWindowMove = (event: PointerEvent): void => {
    if (isOutsideViewport(event.target)) pointerHandlersRef.current.handlePointerMove(event);
  };
  const handleWindowRelease = (event: PointerEvent): void => {
    if (isOutsideViewport(event.target)) pointerHandlersRef.current.releasePointer(event);
  };

  node.addEventListener('wheel', handleWheel, { passive: false });
  node.addEventListener('touchmove', preventNativeTouchScroll, { passive: false });
  window.addEventListener('pointermove', handleWindowMove);
  window.addEventListener('pointerup', handleWindowRelease);
  window.addEventListener('pointercancel', handleWindowRelease);
  return () => {
    node.removeEventListener('wheel', handleWheel);
    node.removeEventListener('touchmove', preventNativeTouchScroll);
    window.removeEventListener('pointermove', handleWindowMove);
    window.removeEventListener('pointerup', handleWindowRelease);
    window.removeEventListener('pointercancel', handleWindowRelease);
  };
}

function EditorZoomControls({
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
        onClick={() => onScaleChange(stepEditorZoom(scale, -1))}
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
        onClick={() => onScaleChange(stepEditorZoom(scale, 1))}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </ActionButton>
    </div>
  );
}

function isIgnoredMouseButton(e: React.PointerEvent<HTMLDivElement>): boolean {
  return e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1;
}

function shouldStartPanDrag(
  e: React.PointerEvent<HTMLDivElement>,
  interactionMode: EditorCanvasMode,
  coord: GridCoord | null
): boolean {
  if (interactionMode === 'pan' || coord === null) return true;
  return e.pointerType === 'mouse' && e.button === 1;
}

function clearStaleEditorPointers(
  e: React.PointerEvent<HTMLDivElement>,
  activePointers: Map<number, PointerPoint>,
  capturedTargets: Map<number, Element>
): boolean {
  if (!e.isPrimary || activePointers.size === 0) return false;
  activePointers.clear();
  capturedTargets.clear();
  return true;
}

function registerPointerCapture(
  e: React.PointerEvent<HTMLDivElement>,
  viewport: HTMLDivElement,
  activePointers: Map<number, PointerPoint>,
  capturedTargets: Map<number, Element>
): void {
  const captureTarget =
    e.target instanceof Element && viewport.contains(e.target) ? e.target : viewport;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  capturedTargets.set(e.pointerId, captureTarget);
  trySetPointerCapture(captureTarget, e.pointerId);
}

function createPanDrag(e: PointerEventLike, viewport: HTMLDivElement): PanDragState {
  return {
    pointerId: e.pointerId,
    startClientX: e.clientX,
    startClientY: e.clientY,
    startScrollLeft: viewport.scrollLeft,
    startScrollTop: viewport.scrollTop,
  };
}

function useEditorPointerGestures({
  width,
  height,
  interactionMode,
  canvasElRef,
  viewportRef,
  scaleRef,
  onScaleChangeRef,
  onPaintCoord,
  onUpdateHover,
}: {
  readonly width: number;
  readonly height: number;
  readonly interactionMode: EditorCanvasMode;
  readonly canvasElRef: React.RefObject<HTMLCanvasElement | null>;
  readonly viewportRef: React.RefObject<HTMLDivElement | null>;
  readonly scaleRef: React.RefObject<ZoomScale>;
  readonly onScaleChangeRef: React.RefObject<(next: ZoomScale) => void>;
  readonly onPaintCoord: (coord: GridCoord) => void;
  readonly onUpdateHover: (coord: GridCoord | null) => void;
}) {
  const activePointersRef = useRef<Map<number, PointerPoint>>(new Map());
  const capturedTargetsRef = useRef<Map<number, Element>>(new Map());
  const pinchRef = useRef<PinchState | null>(null);
  const panRef = useRef<PanDragState | null>(null);
  const paintPointerIdRef = useRef<number | null>(null);
  const lastPaintKeyRef = useRef<string | null>(null);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const canvas = canvasElRef.current;
      const viewport = viewportRef.current;
      if (!canvas || !viewport || isIgnoredMouseButton(e)) return;

      if (clearStaleEditorPointers(e, activePointersRef.current, capturedTargetsRef.current)) {
        pinchRef.current = null;
        panRef.current = null;
        paintPointerIdRef.current = null;
        lastPaintKeyRef.current = null;
      }

      registerPointerCapture(e, viewport, activePointersRef.current, capturedTargetsRef.current);

      const pinch = getTwoPointerMetrics(activePointersRef.current);
      if (pinch !== null) {
        panRef.current = null;
        paintPointerIdRef.current = null;
        lastPaintKeyRef.current = null;
        pinchRef.current = { startDist: pinch.dist, lastMidX: pinch.midX, lastMidY: pinch.midY };
        return;
      }

      const coord = pointerToTileCoord(canvas, e.clientX, e.clientY, width, height);
      if (shouldStartPanDrag(e, interactionMode, coord)) {
        panRef.current = createPanDrag(e, viewport);
        return;
      }

      if (coord) {
        paintPointerIdRef.current = e.pointerId;
        lastPaintKeyRef.current = `${coord.x},${coord.y}`;
        onUpdateHover(coord);
        onPaintCoord(coord);
      }
    },
    [canvasElRef, height, interactionMode, onPaintCoord, onUpdateHover, viewportRef, width]
  );

  const applyHoverAndPaint = useCallback(
    (e: PointerEventLike, canvas: HTMLCanvasElement) => {
      const coord = pointerToTileCoord(canvas, e.clientX, e.clientY, width, height);
      onUpdateHover(coord);
      if (paintPointerIdRef.current !== e.pointerId || !coord) return;
      const key = `${coord.x},${coord.y}`;
      if (key === lastPaintKeyRef.current) return;
      lastPaintKeyRef.current = key;
      onPaintCoord(coord);
    },
    [height, onPaintCoord, onUpdateHover, width]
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
        pinchRef.current = advanceEditorPinch(
          pinchRef.current,
          pinchMetrics,
          canvas,
          viewport,
          scaleRef,
          onScaleChangeRef.current
        );
        return;
      }

      if (panRef.current?.pointerId === e.pointerId) {
        panRef.current = advanceEditorPan(panRef.current, e, viewport);
        return;
      }

      applyHoverAndPaint(e, canvas);
    },
    [applyHoverAndPaint, canvasElRef, onScaleChangeRef, scaleRef, viewportRef]
  );

  const releasePointer = useCallback(
    (e: PointerEventLike) => {
      const canvas = canvasElRef.current;
      const viewport = viewportRef.current;
      activePointersRef.current.delete(e.pointerId);
      tryReleasePointerCapture(capturedTargetsRef.current.get(e.pointerId), e.pointerId);
      capturedTargetsRef.current.delete(e.pointerId);

      if (pinchRef.current && activePointersRef.current.size < 2) {
        pinchRef.current = null;
        if (canvas) canvas.style.transform = '';
        panRef.current = createRemainingPan(activePointersRef.current, viewport);
      }
      if (panRef.current?.pointerId === e.pointerId) panRef.current = null;
      if (paintPointerIdRef.current === e.pointerId) {
        paintPointerIdRef.current = null;
        lastPaintKeyRef.current = null;
      }
    },
    [canvasElRef, viewportRef]
  );

  const handlePointerLeave = useCallback(() => {
    if (paintPointerIdRef.current === null && panRef.current === null) {
      onUpdateHover(null);
    }
  }, [onUpdateHover]);

  return { handlePointerDown, handlePointerMove, releasePointer, handlePointerLeave };
}

export function MapEditorCanvas({
  draft,
  atlas,
  scale,
  symmetry,
  interactionMode,
  onScaleChange,
  onPaintCoord,
  onHoverCoordChange,
}: MapEditorCanvasProps) {
  const [hoverCoord, setHoverCoord] = useState<GridCoord | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const viewportLayoutRef = useRef<ViewportLayoutKey | null>(null);
  const pendingZoomAnchorRef = useRef<ViewportZoomAnchor | null>(null);
  const scaleRef = useRef<ZoomScale>(scale);

  const widthPx = draft.width * STATE_VISUALS.tileSize * scale;
  const heightPx = draft.height * STATE_VISUALS.tileSize * scale;
  const cssWidthPx = draft.width * STATE_VISUALS.displayTileSize * scale;
  const cssHeightPx = draft.height * STATE_VISUALS.displayTileSize * scale;
  const mapKey = `${draft.id}:${draft.width}x${draft.height}`;

  const handleScaleChange = useCallback(
    (next: ZoomScale) => {
      if (next === scaleRef.current) return;
      const viewport = viewportRef.current;
      if (viewport) {
        pendingZoomAnchorRef.current = captureViewportZoomAnchor(
          viewport,
          canvasElRef.current,
          cssWidthPx,
          cssHeightPx
        );
      }
      onScaleChange(next);
    },
    [cssHeightPx, cssWidthPx, onScaleChange]
  );

  const onScaleChangeRef = useRef(handleScaleChange);

  const updateHover = useCallback(
    (coord: GridCoord | null) => {
      setHoverCoord((prev) => {
        if (prev?.x === coord?.x && prev?.y === coord?.y) return prev;
        return coord;
      });
      onHoverCoordChange?.(coord);
    },
    [onHoverCoordChange]
  );

  const { handlePointerDown, handlePointerMove, releasePointer, handlePointerLeave } =
    useEditorPointerGestures({
      width: draft.width,
      height: draft.height,
      interactionMode,
      canvasElRef,
      viewportRef,
      scaleRef,
      onScaleChangeRef,
      onPaintCoord,
      onUpdateHover: updateHover,
    });

  const pointerHandlersRef = useRef({ handlePointerMove, releasePointer });

  const syncViewportRef = useCallback(
    (node: HTMLDivElement | null) => {
      viewportRef.current = node;
      scaleRef.current = scale;
      onScaleChangeRef.current = handleScaleChange;
      pointerHandlersRef.current = { handlePointerMove, releasePointer };
      if (!node) return;
      syncViewportStageScroll(node, canvasElRef.current, viewportLayoutRef, pendingZoomAnchorRef, {
        mapKey,
        cssW: cssWidthPx,
        cssH: cssHeightPx,
      });
      return bindEditorViewportListeners(node, scaleRef, onScaleChangeRef, pointerHandlersRef);
    },
    [cssHeightPx, cssWidthPx, handlePointerMove, handleScaleChange, mapKey, releasePointer, scale]
  );

  const paintRef = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      canvasElRef.current = canvas;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderEditorMapCanvas(ctx, draft, atlas, scale, symmetry, hoverCoord);
    },
    [atlas, draft, hoverCoord, scale, symmetry]
  );

  const stageStyle = createMapStageStyle(cssWidthPx, cssHeightPx);
  const cursorClass =
    interactionMode === 'pan' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair';

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden bg-[#1B1E2E]">
      <EditorZoomControls scale={scale} onScaleChange={handleScaleChange} />
      <div
        ref={syncViewportRef}
        tabIndex={0}
        role="application"
        aria-label={`Map editor viewport ${draft.width} by ${draft.height}`}
        data-testid="editor-viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={releasePointer}
        onPointerCancel={releasePointer}
        onPointerLeave={handlePointerLeave}
        className="h-full w-full min-w-0 touch-none overflow-auto overscroll-contain select-none focus:ring-2 focus:ring-ring focus:outline-hidden focus:ring-inset"
      >
        <div className="flex min-h-full w-fit min-w-full" style={stageStyle}>
          <canvas
            ref={paintRef}
            data-testid="map-editor-canvas"
            width={widthPx}
            height={heightPx}
            aria-label={`Map editor grid ${draft.width} by ${draft.height}`}
            style={{ width: `${cssWidthPx}px`, height: `${cssHeightPx}px` }}
            className={`pixelated-canvas m-auto block shrink-0 origin-center transition-transform duration-75 select-none ${cursorClass}`}
          />
        </div>
      </div>
    </div>
  );
}
