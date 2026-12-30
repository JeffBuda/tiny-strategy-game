/**
 * Pure 2D canvas renderer for the Terrain & Properties Map Editor.
 * Reuses the extruded 32x32 pixel-art atlas and draws symmetry guide lines & hover highlight.
 */
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import type { GridCoord } from '@/engine/battle.types';
import type { CustomMapDocument, EditorSymmetry } from '@/engine/mapEditor/mapEditor.types';
import { getFactionAtlasKey } from '@/engine/tacticsCatalog';
import type { LoadedAtlasSet } from '@/lib/renderer/atlasTypes';

const ROAD_CONNECTORS = new Set(['road', 'bridge', 'city', 'factory', 'airport', 'port', 'hq']);

const FALLBACK_TERRAIN_COLORS: Readonly<Record<string, string>> = {
  plain: '#8ec95e',
  forest: '#3b8247',
  mountain: '#9c7d5e',
  road: '#a1a1aa',
  river: '#38bdf8',
  bridge: '#d6a168',
  shoal: '#fde68a',
  sea: '#0284c7',
  reef: '#0369a1',
  city: '#cbd5e1',
  factory: '#94a3b8',
  airport: '#e2e8f0',
  port: '#7dd3fc',
  hq: '#f59e0b',
  silo: '#64748b',
};

function resolveRoadKey(tiles: readonly (readonly string[])[], x: number, y: number): string {
  const n = ROAD_CONNECTORS.has(tiles[y - 1]?.[x] ?? '');
  const s = ROAD_CONNECTORS.has(tiles[y + 1]?.[x] ?? '');
  const e = ROAD_CONNECTORS.has(tiles[y]?.[x + 1] ?? '');
  const w = ROAD_CONNECTORS.has(tiles[y]?.[x - 1] ?? '');
  return (n ? 1 : 0) + (s ? 1 : 0) > (e ? 1 : 0) + (w ? 1 : 0)
    ? 'terrain:road_v:0'
    : 'terrain:road_h:0';
}

function resolveEditorFrameKey(
  terrain: string,
  tiles: readonly (readonly string[])[],
  x: number,
  y: number
): string {
  if (terrain === 'plain') return 'terrain:plains:0';
  if (terrain === 'road') return resolveRoadKey(tiles, x, y);
  if (terrain === 'bridge') return 'terrain:bridge_h:0';
  return `terrain:${terrain}:0`;
}

function drawSymmetryGuides(
  ctx: CanvasRenderingContext2D,
  widthPx: number,
  heightPx: number,
  symmetry: EditorSymmetry,
  scale: ZoomScale
): void {
  if (symmetry === 'none') return;
  ctx.save();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
  ctx.lineWidth = Math.max(2, scale);
  ctx.setLineDash([6 * scale, 4 * scale]);
  if (symmetry === 'horizontal' || symmetry === 'rotational') {
    ctx.beginPath();
    ctx.moveTo(widthPx / 2, 0);
    ctx.lineTo(widthPx / 2, heightPx);
    ctx.stroke();
  }
  if (symmetry === 'vertical' || symmetry === 'rotational') {
    ctx.beginPath();
    ctx.moveTo(0, heightPx / 2);
    ctx.lineTo(widthPx, heightPx / 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderEditorMapCanvas(
  ctx: CanvasRenderingContext2D,
  doc: CustomMapDocument,
  atlas: LoadedAtlasSet | null,
  scale: ZoomScale,
  symmetry: EditorSymmetry,
  hoverCoord: GridCoord | null
): void {
  const tilePx = STATE_VISUALS.tileSize * scale;
  const widthPx = doc.width * tilePx;
  const heightPx = doc.height * tilePx;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, widthPx, heightPx);

  const propByKey = new Map(doc.properties.map((p) => [`${p.x},${p.y}`, p]));

  for (let y = 0; y < doc.height; y += 1) {
    const row = doc.tiles.at(y);
    if (!row) continue;
    for (let x = 0; x < doc.width; x += 1) {
      const terrain = row.at(x) ?? 'plain';
      const prop = propByKey.get(`${x},${y}`);
      const dx = x * tilePx;
      const dy = y * tilePx;

      if (atlas) {
        const frameKey = resolveEditorFrameKey(terrain, doc.tiles, x, y);
        const rect = atlas.manifest.frames[frameKey];
        const faction = getFactionAtlasKey(prop?.owner ?? null);
        if (rect) {
          ctx.drawImage(
            atlas.ready[faction],
            rect.x,
            rect.y,
            rect.w,
            rect.h,
            dx,
            dy,
            tilePx,
            tilePx
          );
        }
      } else {
        ctx.fillStyle = FALLBACK_TERRAIN_COLORS[terrain] ?? '#64748b';
        ctx.fillRect(dx, dy, tilePx, tilePx);
      }

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(dx + 0.5, dy + 0.5, tilePx - 1, tilePx - 1);
    }
  }

  drawSymmetryGuides(ctx, widthPx, heightPx, symmetry, scale);

  if (hoverCoord) {
    ctx.save();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(2, scale);
    ctx.strokeRect(hoverCoord.x * tilePx + 1, hoverCoord.y * tilePx + 1, tilePx - 2, tilePx - 2);
    ctx.restore();
  }
}
