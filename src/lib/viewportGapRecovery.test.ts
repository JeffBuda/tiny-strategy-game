// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOTTOM_GAP_TOLERANCE_PX,
  GAP_RECOVERY_SETTLE_MS,
  MAX_RECOVERY_ATTEMPTS,
  installViewportGapRecovery,
  isInputViewFocused,
  isStandaloneViewport,
  measureLargeViewportHeight,
  nudgeViewportScroll,
  shouldRecoverBottomGap,
  viewportShortfallPx,
  type BottomGapRecoveryInput,
} from './viewportGapRecovery';

interface FakeViewport extends EventTarget {
  height: number;
  scale: number;
}

function makeFakeViewport(height: number, scale = 1): FakeViewport {
  const target = new EventTarget() as FakeViewport;
  target.height = height;
  target.scale = scale;
  return target;
}

function mockLvhHeight(height: number): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const h = this.getAttribute('data-viewport-probe') === 'lvh' ? height : 0;
    return { height: h, width: 0, top: 0, bottom: h, left: 0, right: 0 } as DOMRect;
  });
}

describe('viewportGapRecovery pure helpers', () => {
  const base: BottomGapRecoveryInput = {
    standalone: true,
    inputFocused: false,
    visible: true,
    visualHeight: 793,
    visualScale: 1,
    largeHeight: 852,
  };

  it('computes shortfall against 100lvh and ignores zoom or invalid readings', () => {
    expect(viewportShortfallPx(base)).toBe(59);
    expect(viewportShortfallPx({ ...base, visualHeight: 852 })).toBe(0);
    expect(viewportShortfallPx({ ...base, visualHeight: null })).toBe(0);
    expect(viewportShortfallPx({ ...base, visualHeight: 0 })).toBe(0);
    expect(viewportShortfallPx({ ...base, largeHeight: 0 })).toBe(0);
    expect(viewportShortfallPx({ ...base, visualScale: 1.25 })).toBe(0);
    expect(viewportShortfallPx({ ...base, visualScale: 1.005 })).toBe(59);
  });

  it('recovers only in standalone, visible mode with no input view focused and shortfall > tolerance', () => {
    expect(shouldRecoverBottomGap(base)).toBe(true);
    expect(
      shouldRecoverBottomGap({
        ...base,
        visualHeight: base.largeHeight - BOTTOM_GAP_TOLERANCE_PX,
      })
    ).toBe(false);
    expect(shouldRecoverBottomGap({ ...base, standalone: false })).toBe(false);
    expect(shouldRecoverBottomGap({ ...base, inputFocused: true })).toBe(false);
    expect(shouldRecoverBottomGap({ ...base, visible: false })).toBe(false);
  });
});

describe('viewportGapRecovery DOM integration', () => {
  const originalMatchMedia = window.matchMedia;
  const originalVisualViewport = window.visualViewport;
  const originalScrollTo = window.scrollTo;
  const originalRaf = window.requestAnimationFrame;

  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.removeAttribute('data-standalone');
    document.documentElement.removeAttribute('data-viewport-nudge');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(window.navigator, 'standalone');
    Object.defineProperty(window, 'matchMedia', {
      value: originalMatchMedia,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'visualViewport', {
      value: originalVisualViewport,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'scrollTo', {
      value: originalScrollTo,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'requestAnimationFrame', {
      value: originalRaf,
      configurable: true,
      writable: true,
    });
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-standalone');
    document.documentElement.removeAttribute('data-viewport-nudge');
  });

  it('detects standalone via navigator.standalone and display-mode media queries', () => {
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true });
    expect(isStandaloneViewport(window)).toBe(false);

    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true });
    expect(isStandaloneViewport(window)).toBe(true);

    Reflect.deleteProperty(window.navigator, 'standalone');
    Object.defineProperty(window, 'matchMedia', {
      value: (q: string) => ({ matches: q === '(display-mode: standalone)' }),
      configurable: true,
    });
    expect(isStandaloneViewport(window)).toBe(true);

    Object.defineProperty(window, 'matchMedia', {
      value: (q: string) => ({ matches: q === '(display-mode: fullscreen)' }),
      configurable: true,
    });
    expect(isStandaloneViewport(window)).toBe(true);
  });

  it('recognizes focused inputs, textareas, selects, and contenteditable elements', () => {
    expect(isInputViewFocused(null)).toBe(false);

    const div = document.createElement('div');
    expect(isInputViewFocused(div)).toBe(false);

    const textarea = document.createElement('textarea');
    expect(isInputViewFocused(textarea)).toBe(true);

    const select = document.createElement('select');
    expect(isInputViewFocused(select)).toBe(true);

    const textInput = document.createElement('input');
    textInput.type = 'text';
    expect(isInputViewFocused(textInput)).toBe(true);

    const numberInput = document.createElement('input');
    numberInput.type = 'number';
    expect(isInputViewFocused(numberInput)).toBe(true);

    const checkboxInput = document.createElement('input');
    checkboxInput.type = 'checkbox';
    expect(isInputViewFocused(checkboxInput)).toBe(false);

    const editableDiv = document.createElement('div');
    Object.defineProperty(editableDiv, 'isContentEditable', { value: true });
    expect(isInputViewFocused(editableDiv)).toBe(true);
  });

  it('measures 100lvh from a temporary probe and removes it afterwards', () => {
    mockLvhHeight(852);
    expect(measureLargeViewportHeight(document)).toBe(852);
    expect(document.querySelector('[data-viewport-probe]')).toBeNull();
  });

  it('nudges scroll for two frames and restores the previous data-viewport-nudge attribute', () => {
    const scrollTo = vi.fn();
    const frames: FrameRequestCallback[] = [];
    Object.defineProperty(window, 'scrollTo', {
      value: scrollTo,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'requestAnimationFrame', {
      value: (cb: FrameRequestCallback) => {
        frames.push(cb);
        return frames.length;
      },
      configurable: true,
      writable: true,
    });

    nudgeViewportScroll(window, document);
    expect(document.documentElement.getAttribute('data-viewport-nudge')).toBe('tall');
    expect(scrollTo).toHaveBeenCalledWith(0, 20);

    frames.shift()?.(16);
    expect(document.documentElement.getAttribute('data-viewport-nudge')).toBe('tall');

    frames.shift()?.(32);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
    expect(document.documentElement.hasAttribute('data-viewport-nudge')).toBe(false);

    // Preserves a pre-existing attribute value if one was already present
    document.documentElement.setAttribute('data-viewport-nudge', 'custom');
    nudgeViewportScroll(window, document);
    frames.shift()?.(48);
    frames.shift()?.(64);
    expect(document.documentElement.getAttribute('data-viewport-nudge')).toBe('custom');
  });

  it('sets data-standalone and nudges at most MAX_RECOVERY_ATTEMPTS times per stuck episode', () => {
    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true });
    const vp = makeFakeViewport(793, 1);
    Object.defineProperty(window, 'visualViewport', { value: vp, configurable: true });
    mockLvhHeight(852);

    const scrollTo = vi.fn();
    Object.defineProperty(window, 'scrollTo', {
      value: scrollTo,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'requestAnimationFrame', {
      value: (cb: FrameRequestCallback) => {
        cb(16);
        return 1;
      },
      configurable: true,
      writable: true,
    });

    const cleanup = installViewportGapRecovery(window, document);
    expect(document.documentElement.getAttribute('data-standalone')).toBe('true');

    // Attempt 1 after initial settle
    vi.advanceTimersByTime(GAP_RECOVERY_SETTLE_MS);
    expect(scrollTo).toHaveBeenCalledWith(0, 20);

    // Attempt 2 after follow-up settle
    vi.advanceTimersByTime(GAP_RECOVERY_SETTLE_MS);
    const callsAfterCap = scrollTo.mock.calls.length;
    expect(callsAfterCap).toBe(MAX_RECOVERY_ATTEMPTS * 2);

    // No further nudges once capped while still stuck
    vi.advanceTimersByTime(GAP_RECOVERY_SETTLE_MS * 2);
    expect(scrollTo).toHaveBeenCalledTimes(callsAfterCap);

    // Once healed to 852, attempt counter resets so a future stuck episode heals again
    vp.height = 852;
    vp.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(GAP_RECOVERY_SETTLE_MS);
    expect(scrollTo).toHaveBeenCalledTimes(callsAfterCap);

    vp.height = 793;
    vp.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(GAP_RECOVERY_SETTLE_MS);
    expect(scrollTo.mock.calls.length).toBeGreaterThan(callsAfterCap);

    cleanup();
  });

  it('no-ops cleanly in browser tabs and when visualViewport is unavailable', () => {
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({ matches: false }),
      configurable: true,
    });
    Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
    const cleanup = installViewportGapRecovery(window, document);
    expect(document.documentElement.hasAttribute('data-standalone')).toBe(false);
    cleanup();
  });
});

describe('index.css shell height contract', () => {
  const css = readFileSync('src/index.css', 'utf8').replace(/\r\n/g, '\n');

  it('defaults --app-height to 100dvh and overrides to 100lvh in standalone/fullscreen PWA modes', () => {
    expect(css).toContain('--app-height: 100dvh;');
    expect(css).toMatch(
      /@media \(display-mode: standalone\), \(display-mode: fullscreen\)[\s\S]*@supports \(height: 100lvh\)[\s\S]*--app-height: 100lvh;/
    );
    expect(css).toMatch(/html\[data-standalone='true'\][\s\S]*--app-height: 100lvh;/);
    expect(css).toMatch(/html,\s*body,\s*#root\s*\{[\s\S]*height: var\(--app-height\);/);
    expect(css).toContain("html[data-viewport-nudge='tall']");
  });
});
