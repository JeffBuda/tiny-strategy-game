#!/usr/bin/env node
/**
 * 10-Rule Programmatic Art Linter (CI & pre-commit gate).
 * Decodes dist/tsg-spritesheet-1x.png + dist/tsg-spritesheet-atlas.json +
 * dist/tsg-autotiles-1x.png + dist/tsg-autotiles-atlas.json +
 * palette.json + assets.manifest.json and enforces Rules 1–10 (plus extruded PoT atlas integrity).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { exhaustRgb, hexToRgb, PLAYABLE_FACTIONS, relativeLuminance } from '../src/art/palette.ts';
import { decodePng } from './png-codec.mjs';

const palette = JSON.parse(readFileSync(path.resolve('palette.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(path.resolve('assets.manifest.json'), 'utf8'));
const atlas = JSON.parse(readFileSync(path.resolve('dist/tsg-spritesheet-atlas.json'), 'utf8'));
const png = decodePng(readFileSync(path.resolve('dist/tsg-spritesheet-1x.png')));
const autoAtlas = JSON.parse(readFileSync(path.resolve('dist/tsg-autotiles-atlas.json'), 'utf8'));
const autoPng = decodePng(readFileSync(path.resolve('dist/tsg-autotiles-1x.png')));

const TILE = manifest.tileSize;
const MAX_FRAMES = manifest.maxFramesPerRow;
const RULES = manifest.rules;

// Build bijective RGBA hex -> PaletteKey reverse map using canonical crimson + baseColors
const hexToKey = new Map();
for (const [key, hex] of Object.entries(palette.baseColors)) {
  hexToKey.set(hex.toUpperCase(), key);
}
for (const key of palette.factionRampKeys) {
  const hex = palette.factions.crimson[key].toUpperCase();
  if (hexToKey.has(hex)) {
    throw new Error(`Palette collision: faction key ${key} (${hex}) collides with baseColors`);
  }
  hexToKey.set(hex, key);
}

const OUTLINE_KEYS = new Set(palette.outlineKeys);
const FACTION_KEYS = new Set(palette.factionRampKeys);
const HIGHLIGHT_KEYS = new Set(palette.highlightKeys);
const SHADOW_KEYS = new Set(palette.shadowKeys);
// FX overlay colors drawn after g.outline('K') (wakes, rotors, exhaust/smoke, muzzle flash)
const FX_PERIMETER_EXEMPT = new Set(['Q', 'q', 'W', 'Y', 'O', 'E', 'L', 'M']);

const violations = [];
const fail = (rule, detail) => violations.push(`[Rule ${rule}] ${detail}`);

function toHex(r, g, b) {
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1).toUpperCase()}`;
}

function readTileFrom(targetPng, rowIdx, frameIdx) {
  const ox = frameIdx * TILE;
  const oy = rowIdx * TILE;
  const keys = Array.from({ length: TILE }, () => Array(TILE).fill('.'));
  let softAlphaCount = 0;
  let badPaletteCount = 0;
  let opaqueCount = 0;
  let maxY = -1;
  let sumX = 0;
  let sumY = 0;

  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      const idx = ((oy + y) * targetPng.width + (ox + x)) * 4;
      const r = targetPng.rgba[idx];
      const g = targetPng.rgba[idx + 1];
      const b = targetPng.rgba[idx + 2];
      const a = targetPng.rgba[idx + 3];

      if (a !== 0 && a !== 255) {
        softAlphaCount += 1;
      }
      if (a === 0) continue;

      opaqueCount += 1;
      sumX += x;
      sumY += y;
      if (y > maxY) maxY = y;

      const hex = toHex(r, g, b);
      const key = hexToKey.get(hex);
      if (!key) {
        badPaletteCount += 1;
        keys[y][x] = '?';
      } else {
        keys[y][x] = key;
      }
    }
  }

  return {
    keys,
    softAlphaCount,
    badPaletteCount,
    opaqueCount,
    maxY,
    comX: opaqueCount > 0 ? sumX / opaqueCount : 0,
    comY: opaqueCount > 0 ? sumY / opaqueCount : 0,
  };
}

function readTile(rowIdx, frameIdx) {
  return readTileFrom(png, rowIdx, frameIdx);
}

// Rule 1: Exact Geometry
const expectedRows =
  manifest.terrain.length +
  manifest.units.reduce((acc, u) => acc + Object.keys(u.states).length, 0);
const expectedW = MAX_FRAMES * TILE;
const expectedH = expectedRows * TILE;
if (png.width !== expectedW || png.height !== expectedH) {
  fail(
    1,
    `Exact geometry mismatch: got ${png.width}x${png.height}, expected ${expectedW}x${expectedH}`
  );
}
if (atlas.rows.length !== expectedRows) {
  fail(1, `Atlas row count mismatch: got ${atlas.rows.length}, expected ${expectedRows}`);
}

const expectedAutoW = MAX_FRAMES * TILE;
const expectedAutoH = autoAtlas.rows.length * TILE;
if (autoPng.width !== expectedAutoW || autoPng.height !== expectedAutoH) {
  fail(
    1,
    `Autotile geometry mismatch: got ${autoPng.width}x${autoPng.height}, expected ${expectedAutoW}x${expectedAutoH}`
  );
}

// Verify extruded PoT runtime atlas integrity
const extrudedMeta = JSON.parse(
  readFileSync(path.resolve('public/art/tsg-atlas-extruded.json'), 'utf8')
);
const extrudedPng = decodePng(readFileSync(path.resolve('public/art/tsg-atlas-extruded.png')));
const isPow2 = (n) => n > 0 && (n & (n - 1)) === 0;
if (
  !isPow2(extrudedPng.width) ||
  !isPow2(extrudedPng.height) ||
  extrudedPng.width > 2048 ||
  extrudedPng.height > 2048
) {
  fail(
    1,
    `Extruded atlas must be power-of-two <= 2048x2048, got ${extrudedPng.width}x${extrudedPng.height}`
  );
}
const expectedCell = TILE + 2;
if (extrudedMeta.extrudeBorderPx !== 1 || extrudedMeta.cellSize !== expectedCell) {
  fail(
    1,
    `Extruded atlas must use 1px extruded borders (${expectedCell}x${expectedCell} cells), got cellSize=${extrudedMeta.cellSize}`
  );
}

// Lint all autotiles & smooth transitions for Rules 2 & 3 (strict palette + hard alpha)
for (const row of autoAtlas.rows) {
  for (let f = 0; f < row.frameCount; f += 1) {
    const tile = readTileFrom(autoPng, row.index, f);
    const label = `${row.key}[f${f}]`;
    if (tile.badPaletteCount > 0) {
      fail(2, `${label} has ${tile.badPaletteCount} pixel(s) outside palette.json`);
    }
    if (RULES.hardAlphaOnly && tile.softAlphaCount > 0) {
      fail(3, `${label} has ${tile.softAlphaCount} anti-aliased fringe pixel(s)`);
    }
    if (tile.opaqueCount === 0) {
      fail(1, `${label} is completely empty`);
    }
  }
}

// Cache terrain tiles for Rule 10
const terrainTiles = new Map();

for (const row of atlas.rows) {
  const frames = [];
  for (let f = 0; f < row.frameCount; f += 1) {
    const tile = readTile(row.index, f);
    frames.push(tile);
    const label = `${row.key}[f${f}]`;

    // Rule 2: Strict Palette Compliance
    if (tile.badPaletteCount > 0) {
      fail(2, `${label} has ${tile.badPaletteCount} pixel(s) outside palette.json`);
    }

    // Rule 3: Hard Alpha Only
    if (RULES.hardAlphaOnly && tile.softAlphaCount > 0) {
      fail(
        3,
        `${label} has ${tile.softAlphaCount} anti-aliased fringe pixel(s) (alpha not 0 or 255)`
      );
    }

    const isSubmerged =
      row.kind === 'unit' && (row.state === 'submerged' || row.state === 'stealth');

    // Rule 4: Grounded Baseline (units)
    if (row.kind === 'unit') {
      if (tile.maxY < row.minBaselineY || tile.maxY > row.maxBaselineY) {
        fail(
          4,
          `${label} baseline maxY=${tile.maxY} outside [${row.minBaselineY}..${row.maxBaselineY}]`
        );
      }
    }

    // Rule 5: Dark Outline Readability (units)
    if (row.kind === 'unit' && !isSubmerged) {
      let perimeter = 0;
      let darkPerimeter = 0;
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (let y = 0; y < TILE; y += 1) {
        for (let x = 0; x < TILE; x += 1) {
          const k = tile.keys[y][x];
          if (k === '.') continue;
          const touchesTransparent = dirs.some(([dx, dy]) => {
            const nx = x + dx;
            const ny = y + dy;
            return nx < 0 || ny < 0 || nx >= TILE || ny >= TILE || tile.keys[ny][nx] === '.';
          });
          if (!touchesTransparent) continue;
          if (FX_PERIMETER_EXEMPT.has(k)) continue;
          perimeter += 1;
          if (OUTLINE_KEYS.has(k)) darkPerimeter += 1;
        }
      }
      const ratio = perimeter > 0 ? darkPerimeter / perimeter : 0;
      if (ratio < RULES.minDarkOutlineRatio) {
        fail(
          5,
          `${label} dark outline ratio ${(ratio * 100).toFixed(1)}% < ${(RULES.minDarkOutlineRatio * 100).toFixed(0)}%`
        );
      }
    }

    // Rule 7: Faction Identity Coverage (faction-swappable properties & non-submerged units)
    if (row.factionSwappable && !isSubmerged) {
      const usedKeys = new Set();
      let factionPx = 0;
      for (let y = 0; y < TILE; y += 1) {
        for (let x = 0; x < TILE; x += 1) {
          const k = tile.keys[y][x];
          if (FACTION_KEYS.has(k)) {
            usedKeys.add(k);
            factionPx += 1;
          }
        }
      }
      const coverage = tile.opaqueCount > 0 ? factionPx / tile.opaqueCount : 0;
      if (usedKeys.size < 3) {
        fail(7, `${label} uses only ${usedKeys.size} faction key(s) (need >= 3 of 1..4)`);
      }
      if (coverage < RULES.minFactionCoverage || coverage > RULES.maxFactionCoverage) {
        fail(
          7,
          `${label} faction coverage ${(coverage * 100).toFixed(1)}% outside [${(RULES.minFactionCoverage * 100).toFixed(0)}%..${(RULES.maxFactionCoverage * 100).toFixed(0)}%]`
        );
      }
    }

    // Rule 8: Top-Left Lighting Consistency (units & faction-swappable properties, non-submerged)
    if ((row.kind === 'unit' || row.factionSwappable) && !isSubmerged) {
      let hiCount = 0;
      let hiX = 0;
      let hiY = 0;
      let shCount = 0;
      let shX = 0;
      let shY = 0;
      for (let y = 0; y < TILE; y += 1) {
        for (let x = 0; x < TILE; x += 1) {
          const k = tile.keys[y][x];
          if (HIGHLIGHT_KEYS.has(k)) {
            hiCount += 1;
            hiX += x;
            hiY += y;
          } else if (SHADOW_KEYS.has(k)) {
            shCount += 1;
            shX += x;
            shY += y;
          }
        }
      }
      if (hiCount === 0 || shCount === 0) {
        fail(8, `${label} missing highlight (${hiCount}) or shadow (${shCount}) pixels`);
      } else {
        const avgHiX = hiX / hiCount;
        const avgHiY = hiY / hiCount;
        const avgShX = shX / shCount;
        const avgShY = shY / shCount;
        if (!(avgHiY < avgShY && avgHiX < avgShX)) {
          fail(
            8,
            `${label} lighting direction failed: highlight (${avgHiX.toFixed(1)},${avgHiY.toFixed(1)}) must be above & left of shadow (${avgShX.toFixed(1)},${avgShY.toFixed(1)})`
          );
        }
      }
    }

    // Rule 9: Silhouette Density (units, excluding submerged)
    if (row.kind === 'unit' && !isSubmerged) {
      const density = tile.opaqueCount / (TILE * TILE);
      if (density < RULES.minSilhouetteDensity || density > RULES.maxSilhouetteDensity) {
        fail(
          9,
          `${label} silhouette density ${(density * 100).toFixed(1)}% outside [${(RULES.minSilhouetteDensity * 100).toFixed(0)}%..${(RULES.maxSilhouetteDensity * 100).toFixed(0)}%]`
        );
      }
    }
  }

  // Rule 6: Animation Frame Coherence (multi-frame unit states)
  if (row.kind === 'unit' && frames.length > 1) {
    const base = frames[0];
    for (let f = 1; f < frames.length; f += 1) {
      const cur = frames[f];
      const shift = Math.hypot(cur.comX - base.comX, cur.comY - base.comY);
      const areaDrift =
        base.opaqueCount > 0 ? Math.abs(cur.opaqueCount - base.opaqueCount) / base.opaqueCount : 0;
      if (shift > RULES.maxCenterOfMassShiftPx) {
        fail(
          6,
          `${row.key}[f${f}] CoM shift ${shift.toFixed(2)}px > ${RULES.maxCenterOfMassShiftPx}px`
        );
      }
      if (areaDrift > RULES.maxAreaDriftRatio) {
        fail(
          6,
          `${row.key}[f${f}] area drift ${(areaDrift * 100).toFixed(1)}% > ${(RULES.maxAreaDriftRatio * 100).toFixed(0)}%`
        );
      }
    }
  }

  if (row.kind === 'terrain' && frames[0]) {
    terrainTiles.set(row.id, frames[0]);
  }
}

// Rule 10: Terrain x Faction Contrast (composited silhouette readability across all 4 factions + Wait)
function resolveKeyRgb(key, faction, exhausted) {
  if (key === '.') return null;
  const hex = FACTION_KEYS.has(key) ? palette.factions[faction][key] : palette.baseColors[key];
  const rgb = hexToRgb(hex);
  if (!exhausted || key === 'K') return rgb;
  return exhaustRgb(rgb);
}

const MIN_RMS_LUMA_DELTA = 0.14;
for (const row of atlas.rows) {
  if (row.kind !== 'unit' || row.state !== 'idle') continue;
  const unitTile = readTile(row.index, 0);
  const terrains =
    row.domain === 'ground' ? ['plains'] : row.domain === 'water' ? ['sea'] : ['plains', 'sea'];

  for (const terrainId of terrains) {
    const bgTile = terrainTiles.get(terrainId);
    if (!bgTile) continue;
    for (const faction of PLAYABLE_FACTIONS) {
      for (const exhausted of [false, true]) {
        let sumSq = 0;
        let count = 0;
        for (let y = 0; y < TILE; y += 1) {
          for (let x = 0; x < TILE; x += 1) {
            const uk = unitTile.keys[y][x];
            if (uk === '.') continue;
            const uRgb = resolveKeyRgb(uk, faction, exhausted);
            const bRgb = resolveKeyRgb(bgTile.keys[y][x], 'neutral', false);
            if (!uRgb || !bRgb) continue;
            const delta = relativeLuminance(uRgb) - relativeLuminance(bRgb);
            sumSq += delta * delta;
            count += 1;
          }
        }
        const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
        if (rms < MIN_RMS_LUMA_DELTA) {
          fail(
            10,
            `${row.id} (${faction}${exhausted ? '/wait' : ''}) on ${terrainId} RMS luminance contrast ${rms.toFixed(3)} < ${MIN_RMS_LUMA_DELTA}`
          );
        }
      }
    }
  }
}

if (violations.length > 0) {
  console.error(`art:lint FAILED with ${violations.length} violation(s):`);
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(
  `art:lint PASSED: all 10 rules verified across ${atlas.rows.length} manifest rows (${png.width}x${png.height}), ${autoAtlas.rows.length} autotile/transition rows, and extruded PoT atlas (${extrudedPng.width}x${extrudedPng.height}).`
);
