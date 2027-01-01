import { isRecord } from '@/lib/records';

/** Pixels of visualViewport shortfall below 100lvh that still count as full height. */
export const BOTTOM_GAP_TOLERANCE_PX = 1;

/** Wait after the last viewport event for iOS resize animations to settle. */
export const GAP_RECOVERY_SETTLE_MS = 600;

/** Max scroll nudges per stuck episode; resets once full height is restored. */
export const MAX_RECOVERY_ATTEMPTS = 2;

const NUDGE_ATTR = 'data-viewport-nudge';
const STANDALONE_ATTR = 'data-standalone';
const PROBE_ATTR = 'data-viewport-probe';
const NUDGE_SCROLL_PX = 20;
const SCALE_TOLERANCE = 0.01;

const NON_INPUT_VIEW_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export interface BottomGapRecoveryInput {
  readonly standalone: boolean;
  readonly inputFocused: boolean;
  readonly visible: boolean;
  readonly visualHeight: number | null;
  readonly visualScale: number;
  readonly largeHeight: number;
}

function readNavigatorStandalone(win: Window): boolean {
  const nav: unknown = win.navigator;
  if (!isRecord(nav)) return false;
  return nav.standalone === true;
}

function matchesDisplayMode(win: Window, query: string): boolean {
  if (typeof win.matchMedia !== 'function') return false;
  return win.matchMedia(query).matches;
}

/** True when running as an installed standalone/fullscreen PWA rather than a browser tab. */
export function isStandaloneViewport(win: Window): boolean {
  return (
    readNavigatorStandalone(win) ||
    matchesDisplayMode(win, '(display-mode: standalone)') ||
    matchesDisplayMode(win, '(display-mode: fullscreen)')
  );
}

/** True when the focused element raises a soft keyboard or native picker on iOS. */
export function isInputViewFocused(element: Element | null): boolean {
  if (!element) return false;
  if (element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return true;
  if (element.tagName === 'INPUT') {
    const rawType = isRecord(element) && typeof element.type === 'string' ? element.type : '';
    return !NON_INPUT_VIEW_TYPES.has(rawType.toLowerCase());
  }
  return isRecord(element) && element.isContentEditable === true;
}

/** Reads `100lvh` in CSS px using an inert zero-width probe element. */
export function measureLargeViewportHeight(doc: Document): number {
  const probe = doc.createElement('div');
  probe.setAttribute(PROBE_ATTR, 'lvh');
  probe.setAttribute('aria-hidden', 'true');
  doc.body.append(probe);
  const height = probe.getBoundingClientRect().height;
  probe.remove();
  return height;
}

/** Shortfall in px between `100lvh` and `visualViewport.height`; 0 when full, zoomed, or unreadable. */
export function viewportShortfallPx({
  visualHeight,
  visualScale,
  largeHeight,
}: Pick<BottomGapRecoveryInput, 'visualHeight' | 'visualScale' | 'largeHeight'>): number {
  if (visualHeight === null || visualHeight <= 0 || largeHeight <= 0) return 0;
  if (Math.abs(visualScale - 1) > SCALE_TOLERANCE) return 0;
  return Math.max(0, largeHeight - visualHeight);
}

/** True when an installed, visible PWA has a stuck short viewport with no input view active. */
export function shouldRecoverBottomGap(input: BottomGapRecoveryInput): boolean {
  if (!input.standalone || input.inputFocused || !input.visible) return false;
  return viewportShortfallPx(input) > BOTTOM_GAP_TOLERANCE_PX;
}

function afterFrames(win: Window, frames: number, then: () => void): void {
  if (frames <= 0) {
    then();
    return;
  }
  win.requestAnimationFrame(() => {
    afterFrames(win, frames - 1, then);
  });
}

/** Scripted 2-frame scroll nudge that triggers iOS WebKit's native scroll-view viewport refresh. */
export function nudgeViewportScroll(win: Window, doc: Document): void {
  const root = doc.documentElement;
  const previous = root.getAttribute(NUDGE_ATTR);
  root.setAttribute(NUDGE_ATTR, 'tall');
  win.scrollTo(0, NUDGE_SCROLL_PX);
  afterFrames(win, 2, () => {
    win.scrollTo(0, 0);
    if (previous === null) root.removeAttribute(NUDGE_ATTR);
    else root.setAttribute(NUDGE_ATTR, previous);
  });
}

function syncStandaloneAttribute(win: Window, doc: Document): boolean {
  const standalone = isStandaloneViewport(win);
  if (standalone) {
    doc.documentElement.setAttribute(STANDALONE_ATTR, 'true');
  } else {
    doc.documentElement.removeAttribute(STANDALONE_ATTR);
  }
  return standalone;
}

/**
 * Syncs `data-standalone` for CSS `100lvh` sizing and heals iOS standalone viewports that stick
 * short of `100lvh` at cold launch or after a keyboard/picker closes.
 */
export function installViewportGapRecovery(win: Window, doc: Document): () => void {
  syncStandaloneAttribute(win, doc);
  const viewport = win.visualViewport;
  if (!viewport) return () => undefined;

  let timer: number | null = null;
  let attempts = 0;

  const scheduleCheck = (): void => {
    if (timer !== null) win.clearTimeout(timer);
    timer = win.setTimeout(check, GAP_RECOVERY_SETTLE_MS);
  };

  const check = (): void => {
    timer = null;
    const standalone = syncStandaloneAttribute(win, doc);
    const input: BottomGapRecoveryInput = {
      standalone,
      inputFocused: isInputViewFocused(doc.activeElement),
      visible: doc.visibilityState === 'visible',
      visualHeight: viewport.height,
      visualScale: viewport.scale,
      largeHeight: measureLargeViewportHeight(doc),
    };
    if (viewportShortfallPx(input) <= BOTTOM_GAP_TOLERANCE_PX) {
      attempts = 0;
      return;
    }
    if (!shouldRecoverBottomGap(input)) return;
    if (attempts >= MAX_RECOVERY_ATTEMPTS) return;
    attempts += 1;
    nudgeViewportScroll(win, doc);
    scheduleCheck();
  };

  const sources: readonly (readonly [EventTarget, string])[] = [
    [viewport, 'resize'],
    [win, 'resize'],
    [win, 'orientationchange'],
    [win, 'pageshow'],
    [doc, 'visibilitychange'],
    [doc, 'focusout'],
  ];
  for (const [target, eventName] of sources) {
    target.addEventListener(eventName, scheduleCheck);
  }
  scheduleCheck();

  return () => {
    for (const [target, eventName] of sources) {
      target.removeEventListener(eventName, scheduleCheck);
    }
    if (timer !== null) win.clearTimeout(timer);
  };
}
