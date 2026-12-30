import type { FactionId } from '@/art/palette';

export interface AtlasFrameRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ExtrudedAtlasManifest {
  readonly version: string;
  readonly atlasSize: number;
  readonly usedHeight?: number;
  readonly factionUsedHeight?: number;
  readonly tileSize: number;
  readonly extrudeBorderPx: number;
  readonly cellSize: number;
  readonly totalSprites: number;
  readonly frames: Readonly<Record<string, AtlasFrameRect | undefined>>;
}

export type AtlasImageSource = ImageBitmap | HTMLCanvasElement;

export interface LoadedAtlasSet {
  readonly manifest: ExtrudedAtlasManifest;
  readonly ready: Readonly<Record<FactionId, AtlasImageSource>>;
  readonly exhausted: Readonly<Record<FactionId, AtlasImageSource>>;
  readonly hitFlash: AtlasImageSource;
}
