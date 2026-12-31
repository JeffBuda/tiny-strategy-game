// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  captureViewportZoomAnchor,
  centerMapInViewport,
  createMapStageStyle,
  getCanvasStageOffset,
  MAP_VOID_GUTTER_PX,
  restoreViewportZoomAnchor,
  syncViewportStageScroll,
  type ViewportLayoutKey,
  type ViewportZoomAnchor,
} from './mapViewportStage';

function createMockViewport(dims: {
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
  scrollLeft?: number;
  scrollTop?: number;
}): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: dims.clientWidth, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: dims.clientHeight, configurable: true });
  Object.defineProperty(el, 'scrollWidth', { value: dims.scrollWidth, configurable: true });
  Object.defineProperty(el, 'scrollHeight', { value: dims.scrollHeight, configurable: true });
  el.scrollLeft = dims.scrollLeft ?? 0;
  el.scrollTop = dims.scrollTop ?? 0;
  return el;
}

function createMockCanvas(offsetLeft: number, offsetTop: number): HTMLCanvasElement {
  const el = document.createElement('canvas');
  Object.defineProperty(el, 'offsetLeft', { value: offsetLeft, configurable: true });
  Object.defineProperty(el, 'offsetTop', { value: offsetTop, configurable: true });
  return el;
}

describe('mapViewportStage', () => {
  it('builds symmetric perimeter void gutter styles that account for safe-area insets', () => {
    const style = createMapStageStyle(384, 288);
    expect(MAP_VOID_GUTTER_PX).toBeGreaterThanOrEqual(96);
    expect(style.paddingTop).toBe(`${MAP_VOID_GUTTER_PX}px`);
    expect(style.paddingBottom).toBe(`${MAP_VOID_GUTTER_PX}px`);
    expect(style.paddingLeft).toBe(`calc(${MAP_VOID_GUTTER_PX}px + var(--sal, 0px))`);
    expect(style.paddingRight).toBe(`calc(${MAP_VOID_GUTTER_PX}px + var(--sar, 0px))`);
    expect(style.minWidth).toBe(
      `max(100%, calc(${384 + MAP_VOID_GUTTER_PX * 2}px + var(--sal, 0px) + var(--sar, 0px)))`
    );
    expect(style.minHeight).toBe(`max(100%, ${288 + MAP_VOID_GUTTER_PX * 2}px)`);
  });

  it('resolves canvas stage offset with void-gutter fallback when layout offsets are zero', () => {
    expect(getCanvasStageOffset(null)).toEqual({
      left: MAP_VOID_GUTTER_PX,
      top: MAP_VOID_GUTTER_PX,
    });
    expect(getCanvasStageOffset(createMockCanvas(0, 0))).toEqual({
      left: MAP_VOID_GUTTER_PX,
      top: MAP_VOID_GUTTER_PX,
    });
    expect(getCanvasStageOffset(createMockCanvas(240, 140))).toEqual({
      left: 240,
      top: 140,
    });
  });

  it('centers the map in the viewport and preserves focal point across zoom scale changes', () => {
    const vp = createMockViewport({
      clientWidth: 390,
      clientHeight: 370,
      scrollWidth: 768 + MAP_VOID_GUTTER_PX * 2,
      scrollHeight: 576 + MAP_VOID_GUTTER_PX * 2,
    });
    const canvas = createMockCanvas(MAP_VOID_GUTTER_PX, MAP_VOID_GUTTER_PX);

    centerMapInViewport(vp);
    expect(vp.scrollLeft).toBe(Math.round((768 + MAP_VOID_GUTTER_PX * 2 - 390) / 2));
    expect(vp.scrollTop).toBe(Math.round((576 + MAP_VOID_GUTTER_PX * 2 - 370) / 2));

    expect(captureViewportZoomAnchor(vp, canvas, 0, 576)).toBeNull();
    expect(captureViewportZoomAnchor(vp, canvas, 768, 0)).toBeNull();

    const anchor = captureViewportZoomAnchor(vp, canvas, 768, 576);
    expect(anchor).not.toBeNull();
    expect(anchor?.u).toBeCloseTo(0.5, 2);
    expect(anchor?.v).toBeCloseTo(0.5, 2);

    // Zoom out to 1x (384x288) and restore anchor -> stays centered
    Object.defineProperty(vp, 'scrollWidth', {
      value: 384 + MAP_VOID_GUTTER_PX * 2,
      configurable: true,
    });
    Object.defineProperty(vp, 'scrollHeight', {
      value: 288 + MAP_VOID_GUTTER_PX * 2,
      configurable: true,
    });
    if (anchor) restoreViewportZoomAnchor(vp, canvas, anchor, 384, 288);
    expect(vp.scrollLeft).toBe(Math.round((384 + MAP_VOID_GUTTER_PX * 2 - 390) / 2));
    expect(vp.scrollTop).toBe(Math.round((288 + MAP_VOID_GUTTER_PX * 2 - 370) / 2));
  });

  it('syncs scroll on mount, map change, zoom change with or without anchor, and ignores same-layout rerenders', () => {
    const vp = createMockViewport({
      clientWidth: 390,
      clientHeight: 370,
      scrollWidth: 384 + MAP_VOID_GUTTER_PX * 2,
      scrollHeight: 288 + MAP_VOID_GUTTER_PX * 2,
    });
    const canvas = createMockCanvas(MAP_VOID_GUTTER_PX, MAP_VOID_GUTTER_PX);
    const layoutRef: { current: ViewportLayoutKey | null } = { current: null };
    const anchorRef: { current: ViewportZoomAnchor | null } = { current: null };

    // Initial mount centers map
    syncViewportStageScroll(vp, canvas, layoutRef, anchorRef, {
      mapKey: 'island:12x9',
      cssW: 384,
      cssH: 288,
    });
    const centeredLeft = vp.scrollLeft;
    const centeredTop = vp.scrollTop;
    expect(centeredLeft).toBeGreaterThan(0);
    expect(centeredTop).toBeGreaterThan(0);

    // User pans to top-right perimeter; re-render with identical layout preserves user scroll
    vp.scrollLeft = vp.scrollWidth - vp.clientWidth;
    vp.scrollTop = 0;
    syncViewportStageScroll(vp, canvas, layoutRef, anchorRef, {
      mapKey: 'island:12x9',
      cssW: 384,
      cssH: 288,
    });
    expect(vp.scrollLeft).toBe(vp.scrollWidth - vp.clientWidth);
    expect(vp.scrollTop).toBe(0);

    // Zoom in with captured anchor keeps focus near top-right
    anchorRef.current = captureViewportZoomAnchor(vp, canvas, 384, 288);
    Object.defineProperty(vp, 'scrollWidth', {
      value: 768 + MAP_VOID_GUTTER_PX * 2,
      configurable: true,
    });
    Object.defineProperty(vp, 'scrollHeight', {
      value: 576 + MAP_VOID_GUTTER_PX * 2,
      configurable: true,
    });
    syncViewportStageScroll(vp, canvas, layoutRef, anchorRef, {
      mapKey: 'island:12x9',
      cssW: 768,
      cssH: 576,
    });
    expect(anchorRef.current).toBeNull();
    expect(vp.scrollLeft).toBeGreaterThan(centeredLeft);
    expect(vp.scrollTop).toBeLessThan(Math.round((576 + MAP_VOID_GUTTER_PX * 2 - 370) / 2));

    // Scale change without an anchor falls back to centering
    vp.scrollLeft = 0;
    vp.scrollTop = 0;
    Object.defineProperty(vp, 'scrollWidth', {
      value: 1152 + MAP_VOID_GUTTER_PX * 2,
      configurable: true,
    });
    Object.defineProperty(vp, 'scrollHeight', {
      value: 864 + MAP_VOID_GUTTER_PX * 2,
      configurable: true,
    });
    syncViewportStageScroll(vp, canvas, layoutRef, anchorRef, {
      mapKey: 'island:12x9',
      cssW: 1152,
      cssH: 864,
    });
    expect(vp.scrollLeft).toBe(Math.round((1152 + MAP_VOID_GUTTER_PX * 2 - 390) / 2));
    expect(vp.scrollTop).toBe(Math.round((864 + MAP_VOID_GUTTER_PX * 2 - 370) / 2));

    // Map change discards any stale anchor and re-centers
    anchorRef.current = { u: 0.9, v: 0.1 };
    vp.scrollLeft = 0;
    vp.scrollTop = 0;
    syncViewportStageScroll(vp, canvas, layoutRef, anchorRef, {
      mapKey: 'crossroads:14x10',
      cssW: 1152,
      cssH: 864,
    });
    expect(anchorRef.current).toBeNull();
    expect(vp.scrollLeft).toBe(Math.round((1152 + MAP_VOID_GUTTER_PX * 2 - 390) / 2));
  });
});
