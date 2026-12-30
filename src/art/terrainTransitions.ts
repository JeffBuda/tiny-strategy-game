import { createTileGrid, NATIVE_TILE_SIZE, type PaletteKey } from './pixel-grid.ts';
import type { TerrainSpriteRow } from './terrainAutotiles.ts';
import { tileHash } from './terrainBase.ts';

export type CardinalDir = 'n' | 'e' | 's' | 'w';
export type CornerDir = 'nw' | 'ne' | 'se' | 'sw';

const S = NATIVE_TILE_SIZE; // 64
const MAX = S - 1; // 63

const CARDINALS: readonly CardinalDir[] = ['n', 'e', 's', 'w'];
const CORNERS: readonly CornerDir[] = ['nw', 'ne', 'se', 'sw'];

/** Transform a canonical North-edge coordinate (x, distFromEdge) into any cardinal direction. */
function mapCardinal(dir: CardinalDir, along: number, depth: number): readonly [number, number] {
  switch (dir) {
    case 'n':
      return [along, depth];
    case 's':
      return [along, MAX - depth];
    case 'w':
      return [depth, along];
    case 'e':
      return [MAX - depth, along];
  }
}

/** Transform a canonical NW-corner coordinate (u, v) into any of the 4 tile corners. */
function mapCorner(corner: CornerDir, u: number, v: number): readonly [number, number] {
  switch (corner) {
    case 'nw':
      return [u, v];
    case 'ne':
      return [MAX - u, v];
    case 'sw':
      return [u, MAX - v];
    case 'se':
      return [MAX - u, MAX - v];
  }
}

/** Paint a smooth coastline band given signed distance from land, coordinate hash, and anim frame. */
function pickCoastPixel(
  dist: number,
  x: number,
  y: number,
  frame: number,
  seed: number
): PaletteKey | null {
  const surfShift = frame === 0 ? 0 : frame === 1 ? 1.3 : -0.9;
  const h = tileHash(x, y, seed);
  if (dist < 2.6) {
    return h < 0.3 ? 'G' : h < 0.78 ? 'g' : 'f';
  }
  if (dist < 4.4) {
    return h < 0.55 ? 'R' : 'T';
  }
  if (dist < 6.4) {
    return h < 0.5 ? 'r' : 's';
  }
  if (dist < 8.8 + surfShift) {
    const breakWave = (Math.floor(x / 3) + Math.floor(y / 3) + frame) % 3;
    return breakWave === 0 ? 'C' : 'Q';
  }
  if (dist < 14.5 + surfShift) {
    const t = (dist - (8.8 + surfShift)) / 5.7;
    if (t < 0.45) return (x + y + frame) % 5 === 0 ? 'C' : 'c';
    if (t < 0.78) return h < 0.65 ? 'c' : 'q';
    return h < 0.35 ? 'c' : null;
  }
  return null;
}

function makeCoastCardinal(dir: CardinalDir, frame: number): string[] {
  const g = createTileGrid('.');
  for (let along = 0; along < S; along += 1) {
    const wobble =
      Math.sin((along / S) * Math.PI * 2) * 1.4 + Math.sin((along / S) * Math.PI * 4) * 0.7;
    for (let depth = 0; depth < 18; depth += 1) {
      const [x, y] = mapCardinal(dir, along, depth);
      const key = pickCoastPixel(depth + wobble, x, y, frame, 601);
      if (key) g.px(x, y, key);
    }
  }
  return g.toRows();
}

/** Outer diagonal headland corner protruding cleanly from a diagonal land neighbor. */
function makeCoastOuterCorner(corner: CornerDir, frame: number): string[] {
  const g = createTileGrid('.');
  for (let v = 0; v < 20; v += 1) {
    for (let u = 0; u < 20; u += 1) {
      const dist = Math.hypot(u, v);
      const wobble = Math.sin(Math.atan2(v + 0.5, u + 0.5) * 4) * 0.8;
      const [x, y] = mapCorner(corner, u, v);
      const key = pickCoastPixel(dist + wobble, x, y, frame, 613);
      if (key) g.px(x, y, key);
    }
  }
  return g.toRows();
}

/** Inner concave bay corner smoothly bridging two adjacent cardinal shorelines. */
function makeCoastInnerCorner(corner: CornerDir, frame: number): string[] {
  const g = createTileGrid('.');
  const radius = 20;
  for (let v = 0; v < radius; v += 1) {
    for (let u = 0; u < radius; u += 1) {
      const distFromArcCenter = Math.hypot(radius - u, radius - v);
      const dist = Math.max(0, radius - distFromArcCenter);
      const [x, y] = mapCorner(corner, u, v);
      const key = pickCoastPixel(dist, x, y, frame, 619);
      if (key) g.px(x, y, key);
    }
  }
  return g.toRows();
}

/** Shallow turquoise shelf feathering from shoal edge into deep sea. */
function makeShallowCardinal(dir: CardinalDir): string[] {
  const g = createTileGrid('.');
  for (let along = 0; along < S; along += 1) {
    const wobble = Math.sin((along / S) * Math.PI * 2) * 1.5;
    for (let depth = 0; depth < 14; depth += 1) {
      const eff = depth + wobble;
      const [x, y] = mapCardinal(dir, along, depth);
      const h = tileHash(x, y, 631);
      if (eff < 3.5) {
        g.px(x, y, h < 0.72 ? 'c' : 'C');
      } else if (eff < 7.5) {
        if (h < 0.62) g.px(x, y, 'c');
        else if (h < 0.84) g.px(x, y, 'q');
      } else if (eff < 11.5 && h < 0.35) {
        g.px(x, y, 'q');
      }
    }
  }
  return g.toRows();
}

function makeShallowCorner(corner: CornerDir): string[] {
  const g = createTileGrid('.');
  for (let v = 0; v < 14; v += 1) {
    for (let u = 0; u < 14; u += 1) {
      const eff = Math.hypot(u, v);
      const [x, y] = mapCorner(corner, u, v);
      const h = tileHash(x, y, 641);
      if (eff < 4) g.px(x, y, 'c');
      else if (eff < 8 && h < 0.55) g.px(x, y, h < 0.35 ? 'c' : 'q');
      else if (eff < 11 && h < 0.25) g.px(x, y, 'q');
    }
  }
  return g.toRows();
}

/** Warm sand dune taper feathering from a shoal edge onto adjacent grass/land. */
function makeSandEdgeCardinal(dir: CardinalDir): string[] {
  const g = createTileGrid('.');
  for (let along = 0; along < S; along += 1) {
    const wobble = Math.sin((along / S) * Math.PI * 4) * 1.4;
    for (let depth = 0; depth < 10; depth += 1) {
      const eff = depth + wobble;
      const [x, y] = mapCardinal(dir, along, depth);
      const h = tileHash(x, y, 653);
      if (eff < 2.6) {
        g.px(x, y, h < 0.72 ? 'S' : 's');
      } else if (eff < 5.5) {
        if (h < 0.55) g.px(x, y, 'S');
        else if (h < 0.78) g.px(x, y, 'G');
      } else if (eff < 8.5 && h < 0.28) {
        g.px(x, y, 'G');
      }
    }
  }
  return g.toRows();
}

function makeSandEdgeCorner(corner: CornerDir): string[] {
  const g = createTileGrid('.');
  for (let v = 0; v < 10; v += 1) {
    for (let u = 0; u < 10; u += 1) {
      const eff = Math.hypot(u, v);
      const [x, y] = mapCorner(corner, u, v);
      const h = tileHash(x, y, 659);
      if (eff < 3.2) g.px(x, y, 'S');
      else if (eff < 6.5 && h < 0.55) g.px(x, y, h < 0.35 ? 'S' : 'G');
    }
  }
  return g.toRows();
}

/** Subtle, naturally tapered forest fern & grass shadow feathering onto adjacent plains. */
function makeForestEdgeCardinal(dir: CardinalDir): string[] {
  const g = createTileGrid('.');
  for (let along = 4; along < S - 4; along += 1) {
    // Taper gently to 0 near tile corners so isolated forests never create boxy square halos
    const envelope = Math.sin(((along - 4) / (S - 8)) * Math.PI);
    const maxDepth = 4.2 * envelope + Math.abs(Math.sin((along / 12) * Math.PI)) * 1.4 * envelope;
    for (let depth = 0; depth < 7; depth += 1) {
      if (depth > maxDepth) continue;
      const [x, y] = mapCardinal(dir, along, depth);
      const h = tileHash(x, y, 673);
      const ratio = maxDepth > 0 ? depth / maxDepth : 1;
      if (ratio < 0.45 && h < 0.65) {
        g.px(x, y, h < 0.2 ? 'F' : 'f');
      } else if (h < (1 - ratio) * 0.55) {
        g.px(x, y, 'f');
      }
    }
  }
  return g.toRows();
}

function makeForestEdgeCorner(corner: CornerDir): string[] {
  const g = createTileGrid('.');
  for (let v = 0; v < 7; v += 1) {
    for (let u = 0; u < 7; u += 1) {
      const eff = Math.hypot(u, v);
      const [x, y] = mapCorner(corner, u, v);
      const h = tileHash(x, y, 677);
      if (eff < 2.2 && h < 0.55) g.px(x, y, 'f');
      else if (eff < 4.5 && h < 0.25) g.px(x, y, 'f');
    }
  }
  return g.toRows();
}

/** Subtle tapered rocky foothill pebbles & grass shade softening mountain bases onto plains. */
function makeMountainEdgeCardinal(dir: CardinalDir): string[] {
  const g = createTileGrid('.');
  for (let along = 8; along < S - 8; along += 1) {
    const envelope = Math.sin(((along - 8) / (S - 16)) * Math.PI);
    const maxDepth = 3.8 * envelope + Math.sin((along / 10) * Math.PI) * 1.1 * envelope;
    for (let depth = 0; depth < 6; depth += 1) {
      if (depth > maxDepth) continue;
      const [x, y] = mapCardinal(dir, along, depth);
      const h = tileHash(x, y, 691);
      const ratio = maxDepth > 0 ? depth / maxDepth : 1;
      if (ratio < 0.45 && h < 0.5) {
        g.px(x, y, h < 0.2 ? 'R' : h < 0.38 ? 'r' : 'f');
      } else if (h < (1 - ratio) * 0.35) {
        g.px(x, y, h < 0.18 ? 'R' : 'f');
      }
    }
  }
  return g.toRows();
}

function makeMountainEdgeCorner(corner: CornerDir): string[] {
  const g = createTileGrid('.');
  for (let v = 0; v < 6; v += 1) {
    for (let u = 0; u < 6; u += 1) {
      const eff = Math.hypot(u, v);
      const [x, y] = mapCorner(corner, u, v);
      const h = tileHash(x, y, 701);
      if (eff < 2.2 && h < 0.42) g.px(x, y, h < 0.22 ? 'R' : 'r');
      else if (eff < 4.0 && h < 0.2) g.px(x, y, 'f');
    }
  }
  return g.toRows();
}

/** Paved road driveway apron on property perimeters matching sleek dark asphalt roads. */
function makeRoadApron(dir: CardinalDir): string[] {
  const g = createTileGrid('.');
  const apronDepth = 9;
  for (let depth = 0; depth < apronDepth; depth += 1) {
    for (let along = 16; along <= 47; along += 1) {
      const [x, y] = mapCardinal(dir, along, depth);
      if (along === 16 || along === 47) {
        g.px(x, y, 'D');
      } else if (along === 17) {
        g.px(x, y, 'L');
      } else if (along === 46) {
        g.px(x, y, 'M');
      } else if ((along === 31 || along === 32) && depth >= 2 && depth <= 5) {
        g.px(x, y, 'Y');
      } else {
        const h = tileHash(x, y, 719);
        g.px(x, y, h < 0.85 ? 'a' : 'A');
      }
    }
  }
  return g.toRows();
}

function pickBridgeCapKey(along: number, depth: number): PaletteKey | null {
  if (depth === 0 && (along < 16 || along > 47)) return 'R';
  if (along === 14 || along === 49) return 'K';
  if (along === 15 || along === 16) return depth < 5 ? 'W' : 'L';
  if (along === 47 || along === 48) return depth < 5 ? 'M' : 'D';
  if (depth < 4 && along >= 18 && along <= 45) return depth === 3 ? 'D' : 'A';
  if (depth < 7 && (along === 31 || along === 32)) return 'Y';
  return null;
}

/** Reinforced concrete bridgehead abutment & guard posts where a bridge meets land/road. */
function makeBridgeCap(dir: CardinalDir): string[] {
  const g = createTileGrid('.');
  for (let depth = 0; depth < 10; depth += 1) {
    for (let along = 14; along <= 49; along += 1) {
      const key = pickBridgeCapKey(along, depth);
      if (!key) continue;
      const [x, y] = mapCardinal(dir, along, depth);
      g.px(x, y, key);
    }
  }
  return g.toRows();
}

/** Animated freshwater estuary mouth pouring smoothly from a river into sea/shoal. */
function makeRiverEstuary(dir: CardinalDir, frame: number): string[] {
  const g = createTileGrid('.');
  for (let depth = 0; depth < 24; depth += 1) {
    const spread = 14 + depth * 0.65;
    for (let along = 0; along < S; along += 1) {
      const distFromCenter = Math.abs(along - 31.5);
      const [x, y] = mapCardinal(dir, along, depth);
      const h = tileHash(x, y, 733);
      if (distFromCenter <= spread) {
        const edgeRatio = distFromCenter / spread;
        const depthRatio = depth / 24;
        if (depth < 5 && edgeRatio > 0.82) {
          // Sandy/grassy river mouth spits
          g.px(x, y, edgeRatio > 0.92 ? 'g' : 'r');
        } else if (depthRatio < 0.55) {
          const sparkle = (along + depth + frame * 3) % 7 === 0;
          g.px(x, y, sparkle ? 'Q' : edgeRatio > 0.72 ? 'C' : 'c');
        } else if (h < 1 - depthRatio * 0.85) {
          g.px(x, y, (along + frame * 2) % 6 === 0 ? 'C' : 'c');
        }
      }
    }
  }
  return g.toRows();
}

/** Stone seawall & concrete quay connecting a port pier cleanly to an adjacent land edge. */
function makePortLandQuay(dir: CardinalDir): string[] {
  const g = createTileGrid('.');
  for (let depth = 0; depth < 9; depth += 1) {
    for (let along = 0; along < S; along += 1) {
      const [x, y] = mapCardinal(dir, along, depth);
      if (depth < 3) {
        g.px(x, y, along % 8 < 6 ? 'g' : 'f');
      } else if (depth < 6) {
        g.px(x, y, along % 6 === 0 ? 'D' : 'A');
      } else if (depth === 6) {
        g.px(x, y, 'L');
      } else if (depth === 7) {
        g.px(x, y, 'D');
      } else {
        g.px(x, y, 'K');
      }
    }
  }
  return g.toRows();
}

/**
 * Generates all transparent 64x64 terrain-to-terrain smooth transition overlays:
 * - Coastlines (cardinal edges, outer diagonal headlands, concave bay corners) x 3 frames
 * - Shallow water shelves (shoal -> sea)
 * - Sand-to-grass dune edges (shoal -> land)
 * - Forest canopy fringes (forest -> plains)
 * - Mountain foothill scree (mountain -> plains/forest)
 * - Road driveway aprons (road/bridge -> properties)
 * - Bridgehead abutments (bridge -> land/road)
 * - River estuaries (river -> sea/shoal) x 3 frames
 * - Port seawall quays (land -> port)
 */
export function buildTerrainTransitionRows(): readonly TerrainSpriteRow[] {
  const rows: TerrainSpriteRow[] = [];

  for (const dir of CARDINALS) {
    rows.push({
      key: `trans:coast_${dir}`,
      id: `coast_${dir}`,
      frames: [0, 1, 2].map((f) => makeCoastCardinal(dir, f)),
    });
  }
  for (const corner of CORNERS) {
    rows.push({
      key: `trans:coast_${corner}`,
      id: `coast_${corner}`,
      frames: [0, 1, 2].map((f) => makeCoastOuterCorner(corner, f)),
    });
    rows.push({
      key: `trans:coast_in_${corner}`,
      id: `coast_in_${corner}`,
      frames: [0, 1, 2].map((f) => makeCoastInnerCorner(corner, f)),
    });
  }

  for (const dir of CARDINALS) {
    rows.push({
      key: `trans:shallow_${dir}`,
      id: `shallow_${dir}`,
      frames: [makeShallowCardinal(dir)],
    });
    rows.push({
      key: `trans:sand_edge_${dir}`,
      id: `sand_edge_${dir}`,
      frames: [makeSandEdgeCardinal(dir)],
    });
    rows.push({
      key: `trans:forest_edge_${dir}`,
      id: `forest_edge_${dir}`,
      frames: [makeForestEdgeCardinal(dir)],
    });
    rows.push({
      key: `trans:mountain_edge_${dir}`,
      id: `mountain_edge_${dir}`,
      frames: [makeMountainEdgeCardinal(dir)],
    });
    rows.push({
      key: `trans:road_apron_${dir}`,
      id: `road_apron_${dir}`,
      frames: [makeRoadApron(dir)],
    });
    rows.push({
      key: `trans:bridge_cap_${dir}`,
      id: `bridge_cap_${dir}`,
      frames: [makeBridgeCap(dir)],
    });
    rows.push({
      key: `trans:estuary_${dir}`,
      id: `estuary_${dir}`,
      frames: [0, 1, 2].map((f) => makeRiverEstuary(dir, f)),
    });
    rows.push({
      key: `trans:port_land_${dir}`,
      id: `port_land_${dir}`,
      frames: [makePortLandQuay(dir)],
    });
  }

  for (const corner of CORNERS) {
    rows.push({
      key: `trans:shallow_${corner}`,
      id: `shallow_${corner}`,
      frames: [makeShallowCorner(corner)],
    });
    rows.push({
      key: `trans:sand_edge_${corner}`,
      id: `sand_edge_${corner}`,
      frames: [makeSandEdgeCorner(corner)],
    });
    rows.push({
      key: `trans:forest_edge_${corner}`,
      id: `forest_edge_${corner}`,
      frames: [makeForestEdgeCorner(corner)],
    });
    rows.push({
      key: `trans:mountain_edge_${corner}`,
      id: `mountain_edge_${corner}`,
      frames: [makeMountainEdgeCorner(corner)],
    });
  }

  return rows;
}
