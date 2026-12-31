/**
 * Shared scroll/pan void gutter geometry and zoom-preserving viewport positioning
 * for tactical battle and map editor canvases.
 *
 * The void gutter keeps a generous pan-able margin around all four perimeter edges
 * so perimeter tiles and units can always be scrolled clear of floating HUD controls
 * (zoom pill, tutorial/welcome banners, safe-area insets) at every zoom scale.
 */

export const MAP_VOID_GUTTER_PX = 112;

export interface MapViewportStageStyle {
  readonly paddingTop: string;
  readonly paddingBottom: string;
  readonly paddingLeft: string;
  readonly paddingRight: string;
  readonly minWidth: string;
  readonly minHeight: string;
}

export interface ViewportLayoutKey {
  readonly mapKey: string;
  readonly cssW: number;
  readonly cssH: number;
}

export interface ViewportZoomAnchor {
  readonly u: number;
  readonly v: number;
}

export function createMapStageStyle(cssW: number, cssH: number): MapViewportStageStyle {
  const padLeft = `calc(${MAP_VOID_GUTTER_PX}px + var(--sal, 0px))`;
  const padRight = `calc(${MAP_VOID_GUTTER_PX}px + var(--sar, 0px))`;
  return {
    paddingTop: `${MAP_VOID_GUTTER_PX}px`,
    paddingBottom: `${MAP_VOID_GUTTER_PX}px`,
    paddingLeft: padLeft,
    paddingRight: padRight,
    minWidth: `max(100%, calc(${cssW + MAP_VOID_GUTTER_PX * 2}px + var(--sal, 0px) + var(--sar, 0px)))`,
    minHeight: `max(100%, ${cssH + MAP_VOID_GUTTER_PX * 2}px)`,
  };
}

export function getCanvasStageOffset(canvas: HTMLCanvasElement | null): {
  readonly left: number;
  readonly top: number;
} {
  return {
    left: canvas && canvas.offsetLeft > 0 ? canvas.offsetLeft : MAP_VOID_GUTTER_PX,
    top: canvas && canvas.offsetTop > 0 ? canvas.offsetTop : MAP_VOID_GUTTER_PX,
  };
}

export function centerMapInViewport(viewport: HTMLDivElement): void {
  const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  viewport.scrollLeft = Math.round(maxLeft / 2);
  viewport.scrollTop = Math.round(maxTop / 2);
}

export function captureViewportZoomAnchor(
  viewport: HTMLDivElement,
  canvas: HTMLCanvasElement | null,
  cssW: number,
  cssH: number
): ViewportZoomAnchor | null {
  if (cssW <= 0 || cssH <= 0) return null;
  const origin = getCanvasStageOffset(canvas);
  return {
    u: (viewport.scrollLeft + viewport.clientWidth / 2 - origin.left) / cssW,
    v: (viewport.scrollTop + viewport.clientHeight / 2 - origin.top) / cssH,
  };
}

export function restoreViewportZoomAnchor(
  viewport: HTMLDivElement,
  canvas: HTMLCanvasElement | null,
  anchor: ViewportZoomAnchor,
  cssW: number,
  cssH: number
): void {
  const origin = getCanvasStageOffset(canvas);
  const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const rawLeft = Math.round(origin.left + anchor.u * cssW - viewport.clientWidth / 2);
  const rawTop = Math.round(origin.top + anchor.v * cssH - viewport.clientHeight / 2);
  viewport.scrollLeft = Math.max(0, Math.min(maxLeft, rawLeft));
  viewport.scrollTop = Math.max(0, Math.min(maxTop, rawTop));
}

export function syncViewportStageScroll(
  viewport: HTMLDivElement,
  canvas: HTMLCanvasElement | null,
  layoutRef: { current: ViewportLayoutKey | null },
  pendingAnchorRef: { current: ViewportZoomAnchor | null },
  next: ViewportLayoutKey
): void {
  const prev = layoutRef.current;
  layoutRef.current = next;

  if (prev?.mapKey !== next.mapKey) {
    pendingAnchorRef.current = null;
    centerMapInViewport(viewport);
    return;
  }

  if (prev.cssW === next.cssW && prev.cssH === next.cssH) {
    return;
  }

  const anchor = pendingAnchorRef.current;
  pendingAnchorRef.current = null;
  if (anchor) {
    restoreViewportZoomAnchor(viewport, canvas, anchor, next.cssW, next.cssH);
  } else {
    centerMapInViewport(viewport);
  }
}
