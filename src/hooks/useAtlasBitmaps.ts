import { useSyncExternalStore } from 'react';
import {
  exhaustRgb,
  FACTION_IDS,
  hexToRgb,
  PALETTE,
  type FactionId,
  type FactionRampKey,
} from '@/art/palette';
import type {
  AtlasImageSource,
  ExtrudedAtlasManifest,
  LoadedAtlasSet,
} from '@/lib/renderer/atlasTypes';

interface AtlasStoreState {
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly atlas: LoadedAtlasSet | null;
  readonly error: string | null;
}

function packHex(hex: string): number {
  const c = hexToRgb(hex);
  return (c.r << 16) | (c.g << 8) | c.b;
}

function applySolidFlash(data: Uint8ClampedArray): void {
  const flash = hexToRgb(PALETTE.baseColors.W);
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) === 0) continue;
    data[i] = flash.r;
    data[i + 1] = flash.g;
    data[i + 2] = flash.b;
  }
}

/** Fast in-place palette swap, Wait desaturation, or hit-flash pass on RGBA atlas pixels. */
export function transformAtlasPixels(
  data: Uint8ClampedArray,
  faction: FactionId,
  exhausted: boolean,
  solidFlash = false
): void {
  if (solidFlash) {
    applySolidFlash(data);
    return;
  }

  const rampKey = (k: FactionRampKey) => hexToRgb(PALETTE.factions[faction][k]);
  const s0 = packHex(PALETTE.factions.crimson['1']);
  const s1 = packHex(PALETTE.factions.crimson['2']);
  const s2 = packHex(PALETTE.factions.crimson['3']);
  const s3 = packHex(PALETTE.factions.crimson['4']);
  const d0 = rampKey('1');
  const d1 = rampKey('2');
  const d2 = rampKey('3');
  const d3 = rampKey('4');
  const inkPack = packHex(PALETTE.baseColors.K);

  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) === 0) continue;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const packed = (r << 16) | (g << 8) | b;
    const match =
      packed === s0 ? d0 : packed === s1 ? d1 : packed === s2 ? d2 : packed === s3 ? d3 : null;
    const nr = match ? match.r : r;
    const ng = match ? match.g : g;
    const nb = match ? match.b : b;

    if (exhausted && packed !== inkPack) {
      const dim = exhaustRgb({ r: nr, g: ng, b: nb });
      data[i] = dim.r;
      data[i + 1] = dim.g;
      data[i + 2] = dim.b;
    } else if (match) {
      data[i] = nr;
      data[i + 1] = ng;
      data[i + 2] = nb;
    }
  }
}

function buildVariantCanvasFromPixels(
  srcPixels: Uint8ClampedArray,
  width: number,
  height: number,
  faction: FactionId,
  exhausted: boolean,
  solidFlash = false
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  const copy = new Uint8ClampedArray(srcPixels);
  transformAtlasPixels(copy, faction, exhausted, solidFlash);
  ctx.putImageData(new ImageData(copy, width, height), 0, 0);
  return canvas;
}

function readAtlasRegionPixels(
  baseImage: CanvasImageSource,
  width: number,
  height: number
): Uint8ClampedArray {
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext('2d');
  if (!ctx) return new Uint8ClampedArray(width * height * 4);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(baseImage, 0, 0);
  return ctx.getImageData(0, 0, width, height).data;
}

function isAtlasManifest(value: unknown): value is ExtrudedAtlasManifest {
  return typeof value === 'object' && value !== null && 'atlasSize' in value && 'frames' in value;
}

let storeState: AtlasStoreState = { status: 'idle', atlas: null, error: null };
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

async function loadAtlasOnce(): Promise<void> {
  if (storeState.status !== 'idle') return;
  storeState = { status: 'loading', atlas: null, error: null };
  notify();

  try {
    const base = import.meta.env.BASE_URL;
    const [metaRes, imgRes] = await Promise.all([
      fetch(`${base}art/tsg-atlas-extruded.json`),
      fetch(`${base}art/tsg-atlas-extruded.png`),
    ]);
    if (!metaRes.ok || !imgRes.ok) {
      throw new Error(`Atlas fetch failed (${metaRes.status}/${imgRes.status})`);
    }
    const rawMeta: unknown = await metaRes.json();
    if (!isAtlasManifest(rawMeta)) throw new Error('Invalid atlas manifest format');

    const blob = await imgRes.blob();
    const baseBitmap =
      typeof createImageBitmap === 'function' ? await createImageBitmap(blob) : null;
    if (!baseBitmap) throw new Error('createImageBitmap unavailable');

    const width = rawMeta.atlasSize;
    const factionHeight = Math.max(
      1,
      Math.min(width, rawMeta.factionUsedHeight ?? rawMeta.usedHeight ?? width)
    );
    const srcPixels = readAtlasRegionPixels(baseBitmap, width, factionHeight);

    const readyEntries: (readonly [FactionId, AtlasImageSource])[] = FACTION_IDS.map((f) => [
      f,
      f === 'crimson'
        ? baseBitmap
        : buildVariantCanvasFromPixels(srcPixels, width, factionHeight, f, false),
    ]);
    const exhaustedEntries: (readonly [FactionId, AtlasImageSource])[] = FACTION_IDS.map((f) => [
      f,
      buildVariantCanvasFromPixels(srcPixels, width, factionHeight, f, true),
    ]);
    const hitFlash: AtlasImageSource = buildVariantCanvasFromPixels(
      srcPixels,
      width,
      factionHeight,
      'crimson',
      false,
      true
    );

    const byFaction = (
      entries: readonly (readonly [FactionId, AtlasImageSource])[]
    ): Readonly<Record<FactionId, AtlasImageSource>> => {
      const map = new Map(entries);
      const fallback = hitFlash;
      return {
        crimson: map.get('crimson') ?? fallback,
        cobalt: map.get('cobalt') ?? fallback,
        amber: map.get('amber') ?? fallback,
        emerald: map.get('emerald') ?? fallback,
        neutral: map.get('neutral') ?? fallback,
      };
    };

    storeState = {
      status: 'ready',
      atlas: {
        manifest: rawMeta,
        ready: byFaction(readyEntries),
        exhausted: byFaction(exhaustedEntries),
        hitFlash,
      },
      error: null,
    };
    notify();
  } catch (err) {
    storeState = {
      status: 'error',
      atlas: null,
      error: err instanceof Error ? err.message : String(err),
    };
    notify();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (
    storeState.status === 'idle' &&
    typeof window !== 'undefined' &&
    typeof fetch === 'function'
  ) {
    void loadAtlasOnce();
  }
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AtlasStoreState {
  return storeState;
}

/** Zero-useEffect external store hook for decoded PoT extruded ImageBitmap atlases. */
export function useAtlasBitmaps(): AtlasStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
