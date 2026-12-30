import { useCallback } from 'react';
import type { FactionId } from '@/art/palette';
import { STATE_VISUALS } from '@/art/state-visuals.config';
import {
  paintPixelGrid,
  ROSTER_TERRAINS,
  ROSTER_UNITS,
} from '@/components/battle/spriteRosterData';

export interface SpritePreviewBadgeProps {
  readonly kind: 'unit' | 'terrain';
  readonly id: string;
  readonly faction?: FactionId;
  readonly scale?: 1 | 2;
  readonly label?: string;
}

const UNIT_GRID_BY_ID: Readonly<Record<string, readonly string[] | undefined>> = Object.fromEntries(
  ROSTER_UNITS.map((u) => [u.id, u.states.idle?.[0]])
);

const TERRAIN_GRID_BY_ID: Readonly<Record<string, readonly string[] | undefined>> =
  Object.fromEntries(ROSTER_TERRAINS.map((t) => [t.id, t.frames[0]]));

export function SpritePreviewBadge({
  kind,
  id,
  faction = 'crimson',
  scale = 1,
  label,
}: SpritePreviewBadgeProps) {
  const grid = kind === 'unit' ? UNIT_GRID_BY_ID[id] : TERRAIN_GRID_BY_ID[id];
  const pxSize = STATE_VISUALS.tileSize * scale;
  const cssSize = STATE_VISUALS.displayTileSize * scale;

  const paintRef = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas || !grid) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      paintPixelGrid(ctx, grid, faction, false, scale);
    },
    [faction, grid, scale]
  );

  if (!grid) return null;

  return (
    <canvas
      ref={paintRef}
      width={pxSize}
      height={pxSize}
      role="img"
      aria-label={label ?? id}
      style={{ width: `${cssSize}px`, height: `${cssSize}px` }}
      className="pixelated-canvas block shrink-0 rounded border border-border/60 bg-background/70"
    />
  );
}
