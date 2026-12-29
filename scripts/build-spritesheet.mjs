#!/usr/bin/env node
/**
 * Deterministic 32x32 pixel-art atlas compiler.
 * Emits:
 *  - dist/tsg-spritesheet-1x.png          Exact (maxFramesPerRow*32) x (rows*32) RGBA PNG for art:lint
 *  - dist/tsg-spritesheet-atlas.json      Manifest metadata for 1x sheet
 *  - dist/tsg-spritesheet-preview.png     2x visual inspection preview across all 4 factions + Wait
 *  - public/art/tsg-atlas-extruded.png    Power-of-two (512x512) atlas with 1px extruded borders (34x34 stored)
 *  - public/art/tsg-atlas-extruded.json   Runtime atlas coordinates for Canvas renderer
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ASSETS_MANIFEST, buildFxCatalog, buildManifestRows } from '../src/art/catalog.ts';
import { FACTION_IDS, resolvePaletteRgb } from '../src/art/palette.ts';
import { encodePng } from './png-codec.mjs';

const TILE = ASSETS_MANIFEST.tileSize;
const MAX_FRAMES = ASSETS_MANIFEST.maxFramesPerRow;
const EXTRUDE = 1;
const CELL = TILE + EXTRUDE * 2; // 34x34 stored, 32x32 sampled
const EXTRUDED_ATLAS_SIZE = 1024; // power-of-two <= 1024x1024 (30x30 = 900 tile slots)

function putPixel(buf, width, x, y, r, g, b, a) {
  const idx = (y * width + x) * 4;
  buf[idx] = r;
  buf[idx + 1] = g;
  buf[idx + 2] = b;
  buf[idx + 3] = a;
}

function blitTile(buf, width, ox, oy, rows, faction = 'crimson', exhausted = false, scale = 1) {
  for (let y = 0; y < TILE; y += 1) {
    const row = rows[y];
    for (let x = 0; x < TILE; x += 1) {
      const ch = row[x];
      const rgb = resolvePaletteRgb(ch, faction, exhausted);
      if (!rgb) continue;
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          putPixel(buf, width, ox + x * scale + sx, oy + y * scale + sy, rgb.r, rgb.g, rgb.b, 255);
        }
      }
    }
  }
}

/** Blit a 32x32 tile into a 34x34 extruded slot, duplicating edge pixels into the 1px border. */
function blitExtrudedTile(buf, width, cellX, cellY, rows) {
  const innerX = cellX + EXTRUDE;
  const innerY = cellY + EXTRUDE;
  blitTile(buf, width, innerX, innerY, rows, 'crimson', false, 1);

  const copyPx = (srcX, srcY, dstX, dstY) => {
    const s = (srcY * width + srcX) * 4;
    const d = (dstY * width + dstX) * 4;
    buf[d] = buf[s];
    buf[d + 1] = buf[s + 1];
    buf[d + 2] = buf[s + 2];
    buf[d + 3] = buf[s + 3];
  };

  // Top & bottom extruded edges
  for (let x = 0; x < TILE; x += 1) {
    copyPx(innerX + x, innerY, innerX + x, cellY);
    copyPx(innerX + x, innerY + TILE - 1, innerX + x, innerY + TILE);
  }
  // Left & right extruded edges (including corners)
  for (let y = 0; y < CELL; y += 1) {
    copyPx(innerX, cellY + y, cellX, cellY + y);
    copyPx(innerX + TILE - 1, cellY + y, innerX + TILE, cellY + y);
  }
}

function buildSpritesheets() {
  const manifestRows = buildManifestRows();
  const fxTiles = buildFxCatalog();

  // 1) Exact 1x spritesheet for art:lint
  const sheetW = MAX_FRAMES * TILE;
  const sheetH = manifestRows.length * TILE;
  const sheetRgba = new Uint8Array(sheetW * sheetH * 4);

  const sheetAtlas = {
    tileSize: TILE,
    maxFramesPerRow: MAX_FRAMES,
    width: sheetW,
    height: sheetH,
    rows: manifestRows.map((row, rowIndex) => {
      row.frames.forEach((frameRows, frameIndex) => {
        blitTile(
          sheetRgba,
          sheetW,
          frameIndex * TILE,
          rowIndex * TILE,
          frameRows,
          'crimson',
          false,
          1
        );
      });
      return {
        index: rowIndex,
        key: row.key,
        kind: row.kind,
        id: row.id,
        state: row.state ?? null,
        domain: row.domain ?? null,
        factionSwappable: row.factionSwappable,
        minBaselineY: row.minBaselineY ?? null,
        maxBaselineY: row.maxBaselineY ?? null,
        frameCount: row.frames.length,
      };
    }),
  };

  // 2) Power-of-two extruded atlas (512x512, 34x34 cells, 32x32 sampled)
  const cols = Math.floor(EXTRUDED_ATLAS_SIZE / CELL);
  const extrudedRgba = new Uint8Array(EXTRUDED_ATLAS_SIZE * EXTRUDED_ATLAS_SIZE * 4);
  const framesMap = {};
  let slot = 0;

  const pack = (key, rows) => {
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    if ((row + 1) * CELL > EXTRUDED_ATLAS_SIZE) {
      throw new Error(`Extruded atlas overflow at slot ${slot} (${key})`);
    }
    const cellX = col * CELL;
    const cellY = row * CELL;
    blitExtrudedTile(extrudedRgba, EXTRUDED_ATLAS_SIZE, cellX, cellY, rows);
    framesMap[key] = {
      x: cellX + EXTRUDE,
      y: cellY + EXTRUDE,
      w: TILE,
      h: TILE,
    };
    slot += 1;
  };

  for (const row of manifestRows) {
    row.frames.forEach((frameRows, frameIdx) => {
      pack(`${row.key}:${frameIdx}`, frameRows);
    });
  }
  for (const fx of fxTiles) {
    pack(`fx:${fx.id}`, fx.rows);
  }

  // Backward-compatible frame aliases for the existing POC skirmish canvas (zero extra atlas pixels)
  const UNIT_ALIASES = {
    infantry: 'infantry_squad',
    tank: 'main_battle_tank',
    artillery: 'sp_artillery',
    battleship: 'missile_cruiser',
    submarine: 'attack_submarine',
    lander: 'amphibious_lander',
    copter: 'attack_copter',
    fighter: 'air_superiority_fighter',
    bomber: 'attack_jet',
  };
  const TERRAIN_ALIASES = {
    plain: 'plains',
    road: 'road_h',
    bridge: 'bridge_h',
  };
  for (const [alias, canonical] of Object.entries(UNIT_ALIASES)) {
    for (const [k, rect] of Object.entries(framesMap)) {
      if (k.startsWith(`unit:${canonical}:`)) {
        framesMap[k.replace(`unit:${canonical}:`, `unit:${alias}:`)] = rect;
      }
    }
  }
  for (const [alias, canonical] of Object.entries(TERRAIN_ALIASES)) {
    for (const [k, rect] of Object.entries(framesMap)) {
      if (k.startsWith(`terrain:${canonical}:`)) {
        framesMap[k.replace(`terrain:${canonical}:`, `terrain:${alias}:`)] = rect;
      }
    }
  }

  const extrudedAtlas = {
    version: '1.0.0',
    atlasSize: EXTRUDED_ATLAS_SIZE,
    tileSize: TILE,
    extrudeBorderPx: EXTRUDE,
    cellSize: CELL,
    totalSprites: slot,
    frames: framesMap,
  };

  // 3) 2x visual preview sheet (all rows x [4 factions + Wait + frames])
  const previewCols = FACTION_IDS.length + 1; // 5 factions + crimson Wait
  const previewTile = TILE * 2;
  const previewPad = 4;
  const previewW = previewCols * (previewTile + previewPad) + previewPad;
  const previewH = manifestRows.length * (previewTile + previewPad) + previewPad;
  const previewRgba = new Uint8Array(previewW * previewH * 4);
  // Dark slate backdrop (#1B1E2E)
  for (let i = 0; i < previewRgba.length; i += 4) {
    previewRgba[i] = 0x1b;
    previewRgba[i + 1] = 0x1e;
    previewRgba[i + 2] = 0x2e;
    previewRgba[i + 3] = 255;
  }
  manifestRows.forEach((row, r) => {
    const baseFrame = row.frames[0];
    FACTION_IDS.forEach((faction, c) => {
      const ox = previewPad + c * (previewTile + previewPad);
      const oy = previewPad + r * (previewTile + previewPad);
      blitTile(previewRgba, previewW, ox, oy, baseFrame, faction, false, 2);
    });
    const waitX = previewPad + FACTION_IDS.length * (previewTile + previewPad);
    const waitY = previewPad + r * (previewTile + previewPad);
    blitTile(previewRgba, previewW, waitX, waitY, baseFrame, 'crimson', true, 2);
  });

  mkdirSync(path.resolve('dist'), { recursive: true });
  mkdirSync(path.resolve('public/art'), { recursive: true });

  writeFileSync(path.resolve('dist/tsg-spritesheet-1x.png'), encodePng(sheetW, sheetH, sheetRgba));
  writeFileSync(
    path.resolve('dist/tsg-spritesheet-atlas.json'),
    `${JSON.stringify(sheetAtlas, null, 2)}\n`
  );
  writeFileSync(
    path.resolve('dist/tsg-spritesheet-preview.png'),
    encodePng(previewW, previewH, previewRgba)
  );
  writeFileSync(
    path.resolve('public/art/tsg-atlas-extruded.png'),
    encodePng(EXTRUDED_ATLAS_SIZE, EXTRUDED_ATLAS_SIZE, extrudedRgba)
  );
  writeFileSync(
    path.resolve('public/art/tsg-atlas-extruded.json'),
    `${JSON.stringify(extrudedAtlas, null, 2)}\n`
  );

  console.log(
    `Built TSG spritesheets: 1x (${sheetW}x${sheetH}, ${manifestRows.length} rows), extruded (${EXTRUDED_ATLAS_SIZE}x${EXTRUDED_ATLAS_SIZE}, ${slot} tiles), preview (${previewW}x${previewH}).`
  );
}

buildSpritesheets();
