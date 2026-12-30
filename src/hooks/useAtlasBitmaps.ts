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

const FACTION_RAMP_KEYS: readonly FactionRampKey[] = ['1', '2', '3', '4'];

function buildVariantCanvas(
  baseImage: CanvasImageSource,
  size: number,
  usedHeight: number,
  faction: FactionId,
  exhausted: boolean,
  solidFlash = false
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(baseImage, 0, 0);

  if (faction === 'crimson' && !exhausted && !solidFlash) return canvas;

  const scanHeight = Math.max(1, Math.min(size, usedHeight));
  const imgData = ctx.getImageData(0, 0, size, scanHeight);
  const data = imgData.data;

  // Map canonical crimson ramp RGB -> target faction RGB
  const swapMap = new Map<number, readonly [number, number, number]>();
  for (const key of FACTION_RAMP_KEYS) {
    const src = hexToRgb(PALETTE.factions.crimson[key]);
    const dst = hexToRgb(PALETTE.factions[faction][key]);
    const pack = (src.r << 16) | (src.g << 8) | src.b;
    swapMap.set(pack, [dst.r, dst.g, dst.b]);
  }
  const ink = hexToRgb(PALETTE.baseColors.K);
  const inkPack = (ink.r << 16) | (ink.g << 8) | ink.b;
  const flash = hexToRgb(PALETTE.baseColors.W);

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] ?? 0;
    if (a === 0) continue;
    if (solidFlash) {
      data[i] = flash.r;
      data[i + 1] = flash.g;
      data[i + 2] = flash.b;
      continue;
    }
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const packed = (r << 16) | (g << 8) | b;
    const swapped = swapMap.get(packed);
    const nr = swapped ? swapped[0] : r;
    const ng = swapped ? swapped[1] : g;
    const nb = swapped ? swapped[2] : b;

    if (exhausted && packed !== inkPack) {
      const dim = exhaustRgb({ r: nr, g: ng, b: nb });
      data[i] = dim.r;
      data[i + 1] = dim.g;
      data[i + 2] = dim.b;
    } else if (swapped) {
      data[i] = nr;
      data[i + 1] = ng;
      data[i + 2] = nb;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

async function toBitmapOrCanvas(canvas: HTMLCanvasElement): Promise<AtlasImageSource> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(canvas);
  }
  return canvas;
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

    const usedHeight = rawMeta.usedHeight ?? rawMeta.atlasSize;
    const readyEntries = await Promise.all(
      FACTION_IDS.map(async (f) => {
        const canvas = buildVariantCanvas(baseBitmap, rawMeta.atlasSize, usedHeight, f, false);
        return [f, await toBitmapOrCanvas(canvas)] as const;
      })
    );
    const exhaustedEntries = await Promise.all(
      FACTION_IDS.map(async (f) => {
        const canvas = buildVariantCanvas(baseBitmap, rawMeta.atlasSize, usedHeight, f, true);
        return [f, await toBitmapOrCanvas(canvas)] as const;
      })
    );
    const flashCanvas = buildVariantCanvas(
      baseBitmap,
      rawMeta.atlasSize,
      usedHeight,
      'crimson',
      false,
      true
    );
    const hitFlash = await toBitmapOrCanvas(flashCanvas);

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
