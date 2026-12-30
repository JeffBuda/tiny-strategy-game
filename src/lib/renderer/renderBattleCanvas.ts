import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import type { BattleProperty, BattleState, BattleUnit, GridCoord } from '@/engine/battle.types';
import { getFactionAtlasKey, getTacticalConfig } from '@/engine/tacticsCatalog';
import {
  asTacticalState,
  findPropertyAtCoord,
  getOnMapUnits,
  toVisualHp,
} from '@/engine/tacticsSessionHelpers';
import { isUnitVisibleToPlayer, type CombatPreview } from '@/engine/tactics/index';
import type { AtlasImageSource, LoadedAtlasSet } from './atlasTypes';
import { classifyPathTile, evaluateCombatVisuals, type ActiveStrikeVisual } from './combatTimeline';
import { drawPixelText, measurePixelText } from './pixelFont';

export interface LockedTargetForecast {
  readonly attackerId: string;
  readonly defenderId: string;
  readonly preview: CombatPreview;
  readonly isIndirect: boolean;
  readonly luckEnabled: boolean;
}

export interface BattleRenderInput {
  readonly battle: BattleState;
  readonly atlas: LoadedAtlasSet;
  readonly scale: ZoomScale;
  readonly nowMs: number;
  readonly reachableCoords: readonly GridCoord[];
  readonly loadJoinCoords: readonly GridCoord[];
  readonly unloadCoords: readonly GridCoord[];
  readonly attackRangeCoords: readonly GridCoord[];
  readonly siloBlastCoords: readonly GridCoord[];
  readonly visibilityGrid: readonly (readonly boolean[])[] | null;
  readonly lockedForecast: LockedTargetForecast | null;
  readonly combatStartMs: number | null;
}

const ROTOR_UNITS: Readonly<Record<string, true | undefined>> = {
  utility_copter: true,
  heavy_tiltrotor: true,
  attack_copter: true,
};

const ROAD_CONNECTORS: Readonly<Record<string, true | undefined>> = {
  road: true,
  bridge: true,
  city: true,
  factory: true,
  airport: true,
  port: true,
  hq: true,
};

function drawAtlasFrame(
  ctx: CanvasRenderingContext2D,
  atlas: LoadedAtlasSet,
  source: AtlasImageSource,
  frameKey: string,
  dx: number,
  dy: number,
  tilePx: number,
  mirrorX = false
): void {
  const rect = atlas.manifest.frames[frameKey];
  if (!rect) return;
  if (!mirrorX) {
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, dx, dy, tilePx, tilePx);
    return;
  }
  ctx.save();
  ctx.translate(dx + tilePx, dy);
  ctx.scale(-1, 1);
  ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, tilePx, tilePx);
  ctx.restore();
}

function resolveRoadFrameId(
  tiles: readonly (readonly string[])[],
  x: number,
  y: number
): 'road_h' | 'road_v' {
  const north = Boolean(ROAD_CONNECTORS[tiles[y - 1]?.[x] ?? '']);
  const south = Boolean(ROAD_CONNECTORS[tiles[y + 1]?.[x] ?? '']);
  const east = Boolean(ROAD_CONNECTORS[tiles[y]?.[x + 1] ?? '']);
  const west = Boolean(ROAD_CONNECTORS[tiles[y]?.[x - 1] ?? '']);
  const vert = (north ? 1 : 0) + (south ? 1 : 0);
  const horiz = (east ? 1 : 0) + (west ? 1 : 0);
  return vert > horiz ? 'road_v' : 'road_h';
}

function resolveTerrainFrameKey(
  terrain: string,
  prop: BattleProperty | undefined,
  tiles: readonly (readonly string[])[],
  x: number,
  y: number,
  baseTick: number
): string {
  if (terrain === 'plain') return 'terrain:plains:0';
  if (terrain === 'road') return `terrain:${resolveRoadFrameId(tiles, x, y)}:0`;
  if (terrain === 'bridge') return `terrain:bridge_h:${baseTick % 3}`;
  if (terrain === 'sea' || terrain === 'shoal') return `terrain:${terrain}:${baseTick % 3}`;
  if (terrain === 'city' || terrain === 'hq') return `terrain:${terrain}:${baseTick % 2}`;
  if (terrain === 'silo') return prop?.siloSpent ? 'terrain:silo_spent:0' : 'terrain:silo:0';
  return `terrain:${terrain}:0`;
}

/** Layer 1: Terrain & Animated Properties (5.5 FPS cadence). */
function renderTerrainLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  baseTick: number,
  tilePx: number
): void {
  const { battle, atlas } = input;
  const { map, properties } = battle.tactical;
  const propByKey = new Map<string, BattleProperty>();
  for (const prop of Object.values(properties)) {
    if (prop) propByKey.set(`${prop.position.x},${prop.position.y}`, prop);
  }

  for (let y = 0; y < map.height; y += 1) {
    const row = map.tiles.at(y);
    if (!row) continue;
    for (let x = 0; x < map.width; x += 1) {
      const terrain = row.at(x) ?? 'plain';
      const prop = propByKey.get(`${x},${y}`);
      const frameKey = resolveTerrainFrameKey(terrain, prop, map.tiles, x, y, baseTick);
      const faction = getFactionAtlasKey(prop?.owner ?? null);
      drawAtlasFrame(ctx, atlas, atlas.ready[faction], frameKey, x * tilePx, y * tilePx, tilePx);
    }
  }
}

function drawHighlightedTiles(
  ctx: CanvasRenderingContext2D,
  coords: readonly GridCoord[],
  tilePx: number,
  scale: ZoomScale,
  fill: string,
  stroke: string,
  dashed = false
): void {
  for (const c of coords) {
    const dx = c.x * tilePx;
    const dy = c.y * tilePx;
    ctx.fillStyle = fill;
    ctx.fillRect(dx, dy, tilePx, tilePx);
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1, scale);
    if (dashed) ctx.setLineDash([4 * scale, 3 * scale]);
    ctx.strokeRect(dx + scale, dy + scale, tilePx - 2 * scale, tilePx - 2 * scale);
    ctx.restore();
  }
}

/** Layer 2: Move, Load/Join, Unload, Attack, Silo Blast, and Segmented Path Arrow. */
function renderTacticalOverlayLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  tilePx: number
): void {
  const { battle, atlas, scale, nowMs } = input;

  drawHighlightedTiles(
    ctx,
    input.reachableCoords,
    tilePx,
    scale,
    STATE_VISUALS.moveRangeFill,
    STATE_VISUALS.moveRangeBorder
  );

  drawHighlightedTiles(
    ctx,
    input.loadJoinCoords,
    tilePx,
    scale,
    'rgba(50, 184, 84, 0.30)',
    '#8CF086'
  );

  drawHighlightedTiles(
    ctx,
    input.unloadCoords,
    tilePx,
    scale,
    'rgba(50, 184, 84, 0.36)',
    '#FFF05A',
    true
  );

  const dashToggle = Math.floor(nowMs / 220) % 2;
  const dashColor = STATE_VISUALS.attackRangeDashColors[dashToggle] ?? '#E83B28';
  drawHighlightedTiles(
    ctx,
    input.attackRangeCoords,
    tilePx,
    scale,
    STATE_VISUALS.attackRangeFill,
    dashColor,
    true
  );

  drawHighlightedTiles(
    ctx,
    input.siloBlastCoords,
    tilePx,
    scale,
    'rgba(255, 138, 36, 0.35)',
    '#FFF05A',
    true
  );

  if (battle.plannedPath.length >= 2 && battle.tactical.pendingAction === null) {
    const fxSource = atlas.ready.crimson;
    for (let i = 0; i < battle.plannedPath.length; i += 1) {
      const stepCoord = battle.plannedPath.at(i);
      const orientation = classifyPathTile(battle.plannedPath, i);
      if (!stepCoord || !orientation) continue;
      const rect = atlas.manifest.frames[`fx:${orientation.fxId}`];
      if (!rect) continue;
      const cx = stepCoord.x * tilePx + tilePx / 2;
      const cy = stepCoord.y * tilePx + tilePx / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(orientation.rotationRad);
      ctx.drawImage(
        fxSource,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        -tilePx / 2,
        -tilePx / 2,
        tilePx,
        tilePx
      );
      ctx.restore();
    }
  }
}

/** Layer 4 helper: Tutorial / objective focus sheen sweep & rising golden sparks. */
function renderObjectiveHighlightFx(
  ctx: CanvasRenderingContext2D,
  unit: BattleUnit,
  dx: number,
  dy: number,
  tilePx: number,
  scale: ZoomScale,
  nowMs: number
): void {
  const phaseMs =
    (nowMs + (unit.position.x * 137 + unit.position.y * 251)) %
    STATE_VISUALS.highlightSheenPeriodMs;
  if (phaseMs < STATE_VISUALS.highlightSheenDurationMs) {
    const t = phaseMs / STATE_VISUALS.highlightSheenDurationMs;
    const bandX = dx + Math.round((t * 1.4 - 0.2) * tilePx);
    ctx.save();
    ctx.beginPath();
    ctx.rect(dx + 3 * scale, dy + 4 * scale, tilePx - 6 * scale, tilePx - 8 * scale);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 253, 240, 0.45)';
    ctx.beginPath();
    ctx.moveTo(bandX, dy);
    ctx.lineTo(bandX + 5 * scale, dy);
    ctx.lineTo(bandX - 6 * scale, dy + tilePx);
    ctx.lineTo(bandX - 11 * scale, dy + tilePx);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  for (let i = 0; i < 3; i += 1) {
    const cycle = ((nowMs + i * 380 + unit.position.x * 91) % 1100) / 1100;
    const sx = dx + Math.round((6 + ((i * 11 + unit.position.y * 5) % 20)) * scale);
    const sy = dy + Math.round((27 - cycle * 24) * scale);
    ctx.fillStyle = STATE_VISUALS.highlightSparkColors[i % 3] ?? '#FFF05A';
    ctx.fillRect(sx, sy, 2 * scale, 2 * scale);
  }
}

function renderUnitBadgesAndHp(
  ctx: CanvasRenderingContext2D,
  battle: BattleState,
  unit: BattleUnit,
  atlas: LoadedAtlasSet,
  dx: number,
  dy: number,
  tilePx: number,
  scale: ZoomScale,
  nowMs: number,
  visualHp: number
): void {
  const config = getTacticalConfig();
  const spec = config.units[unit.type];
  const propHere = findPropertyAtCoord(battle.tactical, unit.position);
  const isCapturing =
    Boolean(spec?.canCapture) &&
    propHere !== null &&
    propHere.owner !== unit.owner &&
    propHere.capturePoints < config.rules.capturePointsMax;
  const lowFuel = spec ? unit.fuel <= Math.ceil(spec.maxFuel * 0.25) : false;
  const lowAmmo = spec ? spec.maxAmmo > 0 && unit.ammo <= 1 : false;
  const blinkOn = Math.floor(nowMs / 350) % 2 === 0;

  let badgeKey: string | null = null;
  if (isCapturing && blinkOn) badgeKey = 'fx:badge_capture';
  else if (unit.isSubmerged || unit.isStealthed) badgeKey = 'fx:badge_dive';
  else if ((lowFuel || lowAmmo) && blinkOn) badgeKey = 'fx:badge_low_supply';

  if (badgeKey !== null) {
    drawAtlasFrame(ctx, atlas, atlas.ready.crimson, badgeKey, dx, dy, tilePx);
  }

  if (unit.loadedUnitIds.length > 0) {
    const cargoLabel = `L${unit.loadedUnitIds.length}`;
    const px = Math.max(1, scale);
    const m = measurePixelText(cargoLabel, px);
    ctx.fillStyle = '#1B1E2E';
    ctx.fillRect(
      dx + tilePx - m.width - 3 * scale,
      dy + scale,
      m.width + 2 * scale,
      m.height + 2 * scale
    );
    drawPixelText(
      ctx,
      cargoLabel,
      dx + tilePx - m.width - 2 * scale,
      dy + 2 * scale,
      px,
      '#8CF086',
      '#1B1E2E'
    );
  }

  if (visualHp < 10) {
    const label = String(visualHp);
    const px = Math.max(1, scale);
    const metrics = measurePixelText(label, px);
    drawPixelText(
      ctx,
      label,
      dx + tilePx - metrics.width - 2 * scale,
      dy + tilePx - metrics.height - 2 * scale,
      px,
      '#FFF05A',
      '#1B1E2E'
    );
  }
}

/** Layer 4 helper: Low-HP smoke puffs, HP digit, cargo badge, and corner micro-badges. */
function renderUnitStatusLayer(
  ctx: CanvasRenderingContext2D,
  battle: BattleState,
  unit: BattleUnit,
  atlas: LoadedAtlasSet,
  dx: number,
  dy: number,
  tilePx: number,
  scale: ZoomScale,
  nowMs: number,
  highlighted: boolean
): void {
  const visualHp = toVisualHp(unit.hp, getTacticalConfig());

  if (highlighted) {
    renderObjectiveHighlightFx(ctx, unit, dx, dy, tilePx, scale, nowMs);
  }

  if (visualHp <= STATE_VISUALS.lowHpThreshold) {
    for (let i = 0; i < 2; i += 1) {
      const cycle = ((nowMs + i * 520 + unit.position.x * 73) % 1040) / 1040;
      const sx = dx + Math.round((13 + (i === 0 ? -3 : 4) + Math.sin(cycle * 4) * 2) * scale);
      const sy = dy + Math.round((20 - cycle * 16) * scale);
      const colorIdx = Math.min(2, Math.floor(cycle * 3));
      const size = (cycle > 0.55 ? 3 : 2) * scale;
      ctx.fillStyle = STATE_VISUALS.lowHpSmokeColors[colorIdx] ?? '#4B556B';
      ctx.fillRect(sx, sy, size, size);
    }
  }

  renderUnitBadgesAndHp(ctx, battle, unit, atlas, dx, dy, tilePx, scale, nowMs, visualHp);
}

function resolveUnitFrameKey(
  atlas: LoadedAtlasSet,
  unit: BattleUnit,
  isSelected: boolean,
  strikeAsAttacker: ActiveStrikeVisual | undefined,
  baseTick: number,
  rotorTick: number,
  moveTick: number
): string {
  const tryKey = (state: string, frame: number): string | null => {
    const key = `unit:${unit.type}:${state}:${frame}`;
    return atlas.manifest.frames[key] ? key : null;
  };

  if (unit.isSubmerged) {
    const f = unit.hasActed ? 0 : baseTick % 2;
    return tryKey('submerged', f) ?? tryKey('submerged', 0) ?? `unit:${unit.type}:idle:0`;
  }
  if (unit.isStealthed) {
    const f = unit.hasActed ? 0 : baseTick % 2;
    return tryKey('stealth', f) ?? tryKey('stealth', 0) ?? `unit:${unit.type}:idle:0`;
  }
  if (strikeAsAttacker) {
    return (
      tryKey('attack', strikeAsAttacker.attackFrame) ??
      tryKey('attack', 0) ??
      `unit:${unit.type}:idle:0`
    );
  }
  if (unit.hasActed) {
    return `unit:${unit.type}:idle:0`;
  }
  if (isSelected) {
    return (
      tryKey('move', moveTick % 4) ?? tryKey('move', moveTick % 2) ?? `unit:${unit.type}:idle:0`
    );
  }
  if (ROTOR_UNITS[unit.type]) {
    return (
      tryKey('idle', rotorTick % 4) ?? tryKey('idle', rotorTick % 2) ?? `unit:${unit.type}:idle:0`
    );
  }
  return tryKey('idle', baseTick % 2) ?? `unit:${unit.type}:idle:0`;
}

/** Layer 3 & 4: Air Shadows, Units (24 Archetypes + Concealment), and Status FX. */
function renderUnitsLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  baseTick: number,
  tilePx: number,
  activeStrikes: readonly ActiveStrikeVisual[]
): void {
  const { battle, atlas, scale, nowMs } = input;
  const config = getTacticalConfig();
  const tac = asTacticalState(battle.tactical);
  const viewerId = battle.tactical.activePlayerId;

  const rotorTick = Math.floor(
    (nowMs / 1000) * STATE_VISUALS.baseFps * STATE_VISUALS.copterRotorMultiplier
  );
  const moveTick = Math.floor(
    (nowMs / 1000) * STATE_VISUALS.baseFps * STATE_VISUALS.moveCadenceMultiplier
  );

  for (const unit of getOnMapUnits(battle.tactical)) {
    if (unit.owner !== viewerId && !isUnitVisibleToPlayer(tac, config, unit.id, viewerId)) {
      continue;
    }

    const spec = config.units[unit.type];
    const strikeAsAttacker = activeStrikes.find((s) => s.attackerId === unit.id && s.isAttacking);
    const strikeAsDefender = activeStrikes.find((s) => s.defenderId === unit.id);
    const shakeX = (strikeAsDefender?.defenderShakePx ?? 0) * scale;
    const isAir = spec?.domain === 'air';
    const hoverY =
      isAir && !unit.hasActed
        ? Math.round(
            Math.sin(nowMs / 260 + unit.position.x) * STATE_VISUALS.airHoverAmplitudePx * scale
          )
        : 0;

    const dx = unit.position.x * tilePx + shakeX;
    const dy = unit.position.y * tilePx + hoverY;

    if (isAir) {
      ctx.fillStyle = STATE_VISUALS.airShadowColor;
      ctx.beginPath();
      ctx.ellipse(
        unit.position.x * tilePx + tilePx / 2,
        unit.position.y * tilePx + tilePx - 4 * scale,
        10 * scale,
        3 * scale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    const frameKey = resolveUnitFrameKey(
      atlas,
      unit,
      battle.selectedUnitId === unit.id,
      strikeAsAttacker,
      baseTick,
      rotorTick,
      moveTick
    );
    const factionKey = getFactionAtlasKey(unit.owner);
    const source = strikeAsDefender?.defenderHitFlash
      ? atlas.hitFlash
      : unit.hasActed
        ? atlas.exhausted[factionKey]
        : atlas.ready[factionKey];
    const mirror = battle.unitFacing[unit.id] === 'west';

    drawAtlasFrame(ctx, atlas, source, frameKey, dx, dy, tilePx, mirror);

    const highlighted = battle.highlightedUnitIds.includes(unit.id);
    renderUnitStatusLayer(ctx, battle, unit, atlas, dx, dy, tilePx, scale, nowMs, highlighted);
  }
}

function formatForecastPill(forecast: LockedTargetForecast): string {
  const { preview, luckEnabled } = forecast;
  const minPct = Math.round(preview.minAttackerDamage);
  const maxPct = Math.round(preview.maxAttackerDamage);
  const expPct = Math.round(preview.expectedAttackerDamage);
  const atkPart = !luckEnabled || minPct === maxPct ? `-${expPct}%` : `-${minPct}-${maxPct}%`;
  if (!preview.willCounter) return atkPart;
  return `${atkPart} / ${Math.round(preview.expectedCounterDamage)}%`;
}

/** Layer 5: Target Lock-On Reticle, Aim Line, Damage Forecast Pill, Projectiles, Explosions. */
function renderCombatAndTargetingLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  tilePx: number,
  activeStrikes: readonly ActiveStrikeVisual[]
): void {
  const { battle, atlas, scale, nowMs, lockedForecast } = input;

  if (lockedForecast) {
    const att = battle.tactical.units[lockedForecast.attackerId];
    const def = battle.tactical.units[lockedForecast.defenderId];
    if (att && def && !att.isLoaded && !def.isLoaded) {
      const ax = att.position.x * tilePx + tilePx / 2;
      const ay = att.position.y * tilePx + tilePx / 2;
      const bx = def.position.x * tilePx + tilePx / 2;
      const by = def.position.y * tilePx + tilePx / 2;

      ctx.save();
      ctx.strokeStyle = lockedForecast.isIndirect ? '#FFF05A' : '#E83B28';
      ctx.lineWidth = Math.max(2, scale * 1.5);
      ctx.setLineDash(lockedForecast.isIndirect ? [3 * scale, 4 * scale] : [6 * scale, 4 * scale]);
      ctx.lineDashOffset = -((nowMs / 25) % (10 * scale));
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      if (lockedForecast.isIndirect) {
        ctx.quadraticCurveTo((ax + bx) / 2, Math.min(ay, by) - tilePx * 1.2, bx, by);
      } else {
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.restore();

      const squeeze = Math.round(((Math.sin(nowMs / 140) + 1) / 2) * 3 * scale);
      const rx = def.position.x * tilePx + squeeze;
      const ry = def.position.y * tilePx + squeeze;
      const rw = tilePx - squeeze * 2;
      const arm = 7 * scale;
      ctx.strokeStyle = '#E83B28';
      ctx.lineWidth = 2 * scale;
      const corners: readonly (readonly [number, number, number, number])[] = [
        [rx, ry, 1, 1],
        [rx + rw, ry, -1, 1],
        [rx, ry + rw, 1, -1],
        [rx + rw, ry + rw, -1, -1],
      ];
      for (const [cx, cy, sx, sy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx + sx * arm, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + sy * arm);
        ctx.stroke();
      }

      const pillText = formatForecastPill(lockedForecast);
      const px = Math.max(1, scale);
      const metrics = measurePixelText(pillText, px);
      const padX = 4 * scale;
      const padY = 3 * scale;
      const pillW = metrics.width + padX * 2;
      const pillH = metrics.height + padY * 2;
      const mapWidthPx = battle.tactical.map.width * tilePx;
      const pillX = Math.max(2, Math.min(mapWidthPx - pillW - 2, bx - pillW / 2));
      const pillY = Math.max(2, def.position.y * tilePx - pillH - 2 * scale);

      ctx.fillStyle = '#1B1E2E';
      ctx.fillRect(pillX, pillY, pillW, pillH);
      ctx.strokeStyle = '#FFF05A';
      ctx.lineWidth = Math.max(1, scale);
      ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1);
      drawPixelText(ctx, pillText, pillX + padX, pillY + padY, px, '#FFFDF0', '#1B1E2E');
    }
  }

  for (const strike of activeStrikes) {
    const fx = strike.from.x * tilePx + tilePx / 2;
    const fy = strike.from.y * tilePx + tilePx / 2;
    const tx = strike.to.x * tilePx + tilePx / 2;
    const ty = strike.to.y * tilePx + tilePx / 2;

    if (strike.projectileProgress !== null) {
      const t = strike.projectileProgress;
      const px = fx + (tx - fx) * t;
      const arcOffset =
        strike.projectileStyle === 'shell' ? -Math.sin(t * Math.PI) * tilePx * 1.15 : 0;
      const py = fy + (ty - fy) * t + arcOffset;

      if (strike.projectileStyle === 'torpedo') {
        ctx.fillStyle = '#E2F4FF';
        ctx.fillRect(px - 4 * scale, py - scale, 3 * scale, 2 * scale);
        ctx.fillStyle = '#A8F4FF';
        ctx.fillRect(px - scale, py - 2 * scale, 4 * scale, 3 * scale);
      } else if (strike.projectileStyle === 'missile') {
        ctx.fillStyle = '#D5DDE8';
        ctx.fillRect(px - 5 * scale, py - scale, 4 * scale, 2 * scale);
        ctx.fillStyle = '#FF8A24';
        ctx.fillRect(px - scale, py - scale, 3 * scale, 3 * scale);
        ctx.fillStyle = '#FFFDF0';
        ctx.fillRect(px + scale, py - scale, 2 * scale, 2 * scale);
      } else {
        ctx.fillStyle = '#FF8A24';
        ctx.fillRect(px - 3 * scale, py - 2 * scale, 6 * scale, 4 * scale);
        ctx.fillStyle = '#FFF05A';
        ctx.fillRect(px - 2 * scale, py - scale, 4 * scale, 2 * scale);
        ctx.fillStyle = '#FFFDF0';
        ctx.fillRect(px - scale, py - scale, 2 * scale, 2 * scale);
      }
    }

    if (strike.explosionFrame !== null) {
      drawAtlasFrame(
        ctx,
        atlas,
        atlas.ready.crimson,
        `fx:explosion_${strike.explosionFrame}`,
        strike.to.x * tilePx,
        strike.to.y * tilePx,
        tilePx
      );
    }

    if (strike.damageFloatProgress !== null && strike.damageHp > 0) {
      const p = strike.damageFloatProgress;
      const bounce = Math.abs(Math.sin(p * Math.PI * 2.2)) * (1 - p) * 14 * scale;
      const label = `-${strike.damageHp}`;
      const fontPx = Math.max(1, scale);
      const metrics = measurePixelText(label, fontPx);
      drawPixelText(
        ctx,
        label,
        tx - metrics.width / 2,
        ty - 10 * scale - bounce,
        fontPx,
        '#FFF05A',
        '#1B1E2E'
      );
    }
  }
}

/** Layer 5.5: Fog of War shroud & Rain/Snow pixel atmosphere. */
function renderFogAndWeatherLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  tilePx: number,
  widthPx: number,
  heightPx: number
): void {
  const { battle, visibilityGrid, scale, nowMs } = input;

  if (visibilityGrid) {
    ctx.fillStyle = 'rgba(15, 20, 34, 0.56)';
    for (let y = 0; y < battle.tactical.map.height; y += 1) {
      const row = visibilityGrid.at(y);
      if (!row) continue;
      for (let x = 0; x < battle.tactical.map.width; x += 1) {
        if (!row.at(x)) {
          ctx.fillRect(x * tilePx, y * tilePx, tilePx, tilePx);
        }
      }
    }
  }

  const weather = battle.tactical.weather;
  if (weather === 'rain') {
    ctx.fillStyle = 'rgba(168, 224, 255, 0.45)';
    const dropCount = 36;
    for (let i = 0; i < dropCount; i += 1) {
      const rx = (((i * 79 + Math.floor(nowMs * 0.22)) % widthPx) + widthPx) % widthPx;
      const ry = (((i * 113 + Math.floor(nowMs * 0.45)) % heightPx) + heightPx) % heightPx;
      ctx.fillRect(rx, ry, scale, 4 * scale);
    }
  } else if (weather === 'snow') {
    ctx.fillStyle = 'rgba(240, 248, 255, 0.72)';
    const flakeCount = 32;
    for (let i = 0; i < flakeCount; i += 1) {
      const drift = Math.round(Math.sin(nowMs / 600 + i) * 6 * scale);
      const sx = (((i * 97 + drift) % widthPx) + widthPx) % widthPx;
      const sy = (((i * 67 + Math.floor(nowMs * 0.08)) % heightPx) + heightPx) % heightPx;
      ctx.fillRect(sx, sy, 2 * scale, 2 * scale);
    }
  }
}

/** Layer 6: Pulsing 4-corner Yellow Selection Cursor. */
function renderCursorLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  tilePx: number
): void {
  const { battle, scale, nowMs } = input;
  const pulse = Math.round(
    ((Math.sin((nowMs / STATE_VISUALS.cursorPulsePeriodMs) * Math.PI * 2) + 1) / 2) * 2 * scale
  );
  const x = battle.cursor.x * tilePx - pulse;
  const y = battle.cursor.y * tilePx - pulse;
  const size = tilePx + pulse * 2;
  const arm = 8 * scale;

  const drawBrackets = (color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    const pts: readonly (readonly [number, number, number, number])[] = [
      [x, y, 1, 1],
      [x + size, y, -1, 1],
      [x, y + size, 1, -1],
      [x + size, y + size, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of pts) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * arm, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * arm);
      ctx.stroke();
    }
  };

  drawBrackets(STATE_VISUALS.cursorOutline, 4 * scale);
  drawBrackets(STATE_VISUALS.cursorColor, 2 * scale);
}

/**
 * Full 6-layer deterministic integer-scaled Canvas renderer.
 * Caller guarantees `ctx.imageSmoothingEnabled = false`.
 */
export function renderBattleCanvas(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput
): boolean {
  const tilePx = STATE_VISUALS.tileSize * input.scale;
  const widthPx = input.battle.tactical.map.width * tilePx;
  const heightPx = input.battle.tactical.map.height * tilePx;

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, widthPx, heightPx);

  const baseTick = Math.floor((input.nowMs / 1000) * STATE_VISUALS.baseFps);
  const combatElapsed = input.combatStartMs !== null ? input.nowMs - input.combatStartMs : -1;
  const combat = evaluateCombatVisuals(input.battle.lastCombatEvent, combatElapsed);

  renderTerrainLayer(ctx, input, baseTick, tilePx);
  renderTacticalOverlayLayer(ctx, input, tilePx);
  renderUnitsLayer(ctx, input, baseTick, tilePx, combat.strikes);
  renderCombatAndTargetingLayer(ctx, input, tilePx, combat.strikes);
  renderFogAndWeatherLayer(ctx, input, tilePx, widthPx, heightPx);
  renderCursorLayer(ctx, input, tilePx);

  return combat.active;
}
