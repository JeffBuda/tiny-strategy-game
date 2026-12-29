import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import type { BattleState, DamageForecast, GridCoord, UnitState } from '@/engine/battle.types';
import { LOW_AMMO_THRESHOLD, LOW_FUEL_RATIO, UNIT_SPECS } from '@/engine/battleSpecs';
import type { AtlasImageSource, LoadedAtlasSet } from './atlasTypes';
import { classifyPathTile, evaluateCombatVisuals, type ActiveStrikeVisual } from './combatTimeline';
import { drawPixelText, measurePixelText } from './pixelFont';

export interface BattleRenderInput {
  readonly battle: BattleState;
  readonly atlas: LoadedAtlasSet;
  readonly scale: ZoomScale;
  readonly nowMs: number;
  readonly reachableCoords: readonly GridCoord[];
  readonly attackRangeCoords: readonly GridCoord[];
  readonly lockedForecast: DamageForecast | null;
  readonly combatStartMs: number | null;
}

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

/** Layer 1: Terrain & Animated Properties (5.5 FPS cadence). */
function renderTerrainLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  baseTick: number,
  tilePx: number
): void {
  const { battle, atlas } = input;
  for (const tile of battle.tiles) {
    const dx = tile.x * tilePx;
    const dy = tile.y * tilePx;
    const t = tile.terrain;
    let frame = 0;
    if (t === 'sea' || t === 'shoal' || t === 'bridge_h') {
      frame = baseTick % 3;
    } else if (t === 'city' || t === 'hq') {
      frame = baseTick % 2;
    }
    const faction = tile.owner ?? 'neutral';
    const source = atlas.ready[faction];
    drawAtlasFrame(ctx, atlas, source, `terrain:${t}:${frame}`, dx, dy, tilePx);
  }
}

/** Layer 2: Move Range, Attack Range, and 4-Tile Segmented Path Arrow. */
function renderTacticalOverlayLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  tilePx: number
): void {
  const { battle, atlas, scale, nowMs, reachableCoords, attackRangeCoords } = input;

  // Cyan move range tiles with 1px warm-white border
  for (const c of reachableCoords) {
    const dx = c.x * tilePx;
    const dy = c.y * tilePx;
    ctx.fillStyle = STATE_VISUALS.moveRangeFill;
    ctx.fillRect(dx, dy, tilePx, tilePx);
    ctx.strokeStyle = STATE_VISUALS.moveRangeBorder;
    ctx.lineWidth = Math.max(1, scale);
    ctx.strokeRect(dx + 0.5 * scale, dy + 0.5 * scale, tilePx - scale, tilePx - scale);
  }

  // Crimson/orange dashed attack range tiles
  const dashToggle = Math.floor(nowMs / 220) % 2;
  const dashColor = STATE_VISUALS.attackRangeDashColors[dashToggle] ?? '#E83B28';
  for (const c of attackRangeCoords) {
    const dx = c.x * tilePx;
    const dy = c.y * tilePx;
    ctx.fillStyle = STATE_VISUALS.attackRangeFill;
    ctx.fillRect(dx, dy, tilePx, tilePx);
    ctx.save();
    ctx.strokeStyle = dashColor;
    ctx.lineWidth = Math.max(1, scale);
    ctx.setLineDash([4 * scale, 3 * scale]);
    ctx.strokeRect(dx + scale, dy + scale, tilePx - 2 * scale, tilePx - 2 * scale);
    ctx.restore();
  }

  // Segmented movement path arrow (4 shared 32x32 tiles)
  if (battle.plannedPath.length >= 2 && battle.pendingMove === null) {
    const fxSource = atlas.ready.crimson;
    for (let i = 0; i < battle.plannedPath.length; i += 1) {
      const step = battle.plannedPath.at(i);
      const orientation = classifyPathTile(battle.plannedPath, i);
      if (!step || !orientation) continue;
      const rect = atlas.manifest.frames[`fx:${orientation.fxId}`];
      if (!rect) continue;
      const cx = step.x * tilePx + tilePx / 2;
      const cy = step.y * tilePx + tilePx / 2;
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

/** Layer 4 helper: Fired Up sheen sweep & rising golden sparks. */
function renderFiredUpFx(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  dx: number,
  dy: number,
  tilePx: number,
  scale: ZoomScale,
  nowMs: number
): void {
  const phaseMs = (nowMs + (unit.x * 137 + unit.y * 251)) % STATE_VISUALS.firedUpSheenPeriodMs;
  if (phaseMs < STATE_VISUALS.firedUpSheenDurationMs) {
    const t = phaseMs / STATE_VISUALS.firedUpSheenDurationMs;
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

  // Rising golden/orange spark motes
  for (let i = 0; i < 3; i += 1) {
    const cycle = ((nowMs + i * 380 + unit.x * 91) % 1100) / 1100;
    const sx = dx + Math.round((6 + ((i * 11 + unit.y * 5) % 20)) * scale);
    const sy = dy + Math.round((27 - cycle * 24) * scale);
    ctx.fillStyle = STATE_VISUALS.firedUpSparkColors[i % 3] ?? '#FFF05A';
    ctx.fillRect(sx, sy, 2 * scale, 2 * scale);
  }
}

/** Layer 4 helper: Low-HP smoke puffs + HP digit + corner micro-badges. */
function renderUnitStatusLayer(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  atlas: LoadedAtlasSet,
  dx: number,
  dy: number,
  tilePx: number,
  scale: ZoomScale,
  nowMs: number,
  firedUp: boolean
): void {
  if (firedUp) {
    renderFiredUpFx(ctx, unit, dx, dy, tilePx, scale, nowMs);
  }

  // Low HP (<= 4) dark -> light pixel smoke puffs
  if (unit.hp <= STATE_VISUALS.lowHpThreshold) {
    for (let i = 0; i < 2; i += 1) {
      const cycle = ((nowMs + i * 520 + unit.x * 73) % 1040) / 1040;
      const sx = dx + Math.round((13 + (i === 0 ? -3 : 4) + Math.sin(cycle * 4) * 2) * scale);
      const sy = dy + Math.round((20 - cycle * 16) * scale);
      const colorIdx = Math.min(2, Math.floor(cycle * 3));
      const size = (cycle > 0.55 ? 3 : 2) * scale;
      ctx.fillStyle = STATE_VISUALS.lowHpSmokeColors[colorIdx] ?? '#4B556B';
      ctx.fillRect(sx, sy, size, size);
    }
  }

  // Top-left 6x6 micro-badge (Capture / Repair / Low Supply / Dive)
  const spec = UNIT_SPECS[unit.type];
  const lowFuel = unit.fuel <= Math.ceil(spec.maxFuel * LOW_FUEL_RATIO);
  const lowAmmo = spec.maxAmmo > 0 && unit.ammo <= LOW_AMMO_THRESHOLD;
  const blinkOn = Math.floor(nowMs / 350) % 2 === 0;
  let badgeKey: string | null = null;
  if (unit.capturing && blinkOn) badgeKey = 'fx:badge_capture';
  else if (unit.repairedThisTurn && blinkOn) badgeKey = 'fx:badge_repair';
  else if (unit.submerged) badgeKey = 'fx:badge_dive';
  else if ((lowFuel || lowAmmo) && blinkOn) badgeKey = 'fx:badge_low_supply';

  if (badgeKey !== null) {
    drawAtlasFrame(ctx, atlas, atlas.ready.crimson, badgeKey, dx, dy, tilePx);
  }

  // Yellow pixel HP digit (1..9, hidden at 10 HP) in bottom-right
  if (unit.hp < 10) {
    const label = String(unit.hp);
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

/** Layer 3 & 4: Air Shadows, Units (Ready / Wait / Selected / Attack / Hit-Flash), and Status FX. */
function renderUnitsLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  baseTick: number,
  tilePx: number,
  activeStrikes: readonly ActiveStrikeVisual[]
): void {
  const { battle, atlas, scale, nowMs } = input;
  const rotorTick = Math.floor(
    (nowMs / 1000) * STATE_VISUALS.baseFps * STATE_VISUALS.copterRotorMultiplier
  );
  const moveTick = Math.floor(
    (nowMs / 1000) * STATE_VISUALS.baseFps * STATE_VISUALS.moveCadenceMultiplier
  );

  for (const unit of battle.units) {
    const spec = UNIT_SPECS[unit.type];
    const strikeAsAttacker = activeStrikes.find((s) => s.attackerId === unit.id && s.isAttacking);
    const strikeAsDefender = activeStrikes.find((s) => s.defenderId === unit.id);

    const shakeX = (strikeAsDefender?.defenderShakePx ?? 0) * scale;
    const isAir = spec.domain === 'air';
    const hoverY =
      isAir && !unit.acted
        ? Math.round(Math.sin(nowMs / 260 + unit.x) * STATE_VISUALS.airHoverAmplitudePx * scale)
        : 0;

    const dx = unit.x * tilePx + shakeX;
    const dy = unit.y * tilePx + hoverY;

    // Ground shadow beneath air units
    if (isAir) {
      ctx.fillStyle = STATE_VISUALS.airShadowColor;
      ctx.beginPath();
      ctx.ellipse(
        unit.x * tilePx + tilePx / 2,
        unit.y * tilePx + tilePx - 4 * scale,
        10 * scale,
        3 * scale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Choose state & frame index
    let animState: 'idle' | 'move' | 'attack' | 'submerged' = 'idle';
    let frame = 0;
    if (unit.submerged && unit.type === 'submarine') {
      animState = 'submerged';
      frame = unit.acted ? 0 : baseTick % 2;
    } else if (strikeAsAttacker) {
      animState = 'attack';
      frame = strikeAsAttacker.attackFrame;
    } else if (unit.acted) {
      animState = 'idle';
      frame = 0; // Frozen at 0 FPS when exhausted/Wait
    } else if (battle.selectedUnitId === unit.id) {
      animState = 'move';
      frame = moveTick % 4;
    } else {
      animState = 'idle';
      frame = unit.type === 'copter' ? rotorTick % 4 : baseTick % 2;
    }

    const frameKey = `unit:${unit.type}:${animState}:${frame}`;
    const mirror = unit.facing === 'west';
    const source = strikeAsDefender?.defenderHitFlash
      ? atlas.hitFlash
      : unit.acted
        ? atlas.exhausted[unit.faction]
        : atlas.ready[unit.faction];

    drawAtlasFrame(ctx, atlas, source, frameKey, dx, dy, tilePx, mirror);

    const firedUp = battle.economies[unit.faction].coPowerActive;
    renderUnitStatusLayer(ctx, unit, atlas, dx, dy, tilePx, scale, nowMs, firedUp);
  }
}

/** Layer 5: Target Lock-On Reticle, Aim Line, Damage Forecast Pill, Projectiles, Explosions, Floating Damage. */
function renderCombatAndTargetingLayer(
  ctx: CanvasRenderingContext2D,
  input: BattleRenderInput,
  tilePx: number,
  activeStrikes: readonly ActiveStrikeVisual[]
): void {
  const { battle, atlas, scale, nowMs, lockedForecast } = input;

  // Target Lock-On Reticle + Aim Line + Damage Forecast Pill
  if (lockedForecast && battle.selectedUnitId !== null) {
    const att = battle.units.find((u) => u.id === lockedForecast.attackerId);
    const def = battle.units.find((u) => u.id === lockedForecast.defenderId);
    if (att && def) {
      const ax = att.x * tilePx + tilePx / 2;
      const ay = att.y * tilePx + tilePx / 2;
      const bx = def.x * tilePx + tilePx / 2;
      const by = def.y * tilePx + tilePx / 2;

      // Animated dashed aim line (straight for direct, dotted parabolic arc for indirect)
      ctx.save();
      ctx.strokeStyle = lockedForecast.isIndirect ? '#FFF05A' : '#E83B28';
      ctx.lineWidth = Math.max(2, scale * 1.5);
      ctx.setLineDash(lockedForecast.isIndirect ? [3 * scale, 4 * scale] : [6 * scale, 4 * scale]);
      ctx.lineDashOffset = -((nowMs / 25) % (10 * scale));
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      if (lockedForecast.isIndirect) {
        const midX = (ax + bx) / 2;
        const midY = Math.min(ay, by) - tilePx * 1.2;
        ctx.quadraticCurveTo(midX, midY, bx, by);
      } else {
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.restore();

      // Tightening corner crosshair reticle over defender tile
      const squeeze = Math.round(((Math.sin(nowMs / 140) + 1) / 2) * 3 * scale);
      const rx = def.x * tilePx + squeeze;
      const ry = def.y * tilePx + squeeze;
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

      // Floating pixel damage forecast pill (e.g. -62%)
      const pillText = `-${lockedForecast.damagePercent}%`;
      const px = Math.max(1, scale);
      const metrics = measurePixelText(pillText, px);
      const padX = 4 * scale;
      const padY = 3 * scale;
      const pillW = metrics.width + padX * 2;
      const pillH = metrics.height + padY * 2;
      const pillX = Math.max(2, Math.min(battle.width * tilePx - pillW - 2, bx - pillW / 2));
      const pillY = Math.max(2, def.y * tilePx - pillH - 2 * scale);

      ctx.fillStyle = '#1B1E2E';
      ctx.fillRect(pillX, pillY, pillW, pillH);
      ctx.strokeStyle = '#FFF05A';
      ctx.lineWidth = Math.max(1, scale);
      ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1);
      drawPixelText(ctx, pillText, pillX + padX, pillY + padY, px, '#FFFDF0', '#1B1E2E');
    }
  }

  // Active combat sequence projectiles, explosions, and gravity-bouncing damage numbers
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
      // Gravity bounce parabola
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
  const widthPx = input.battle.width * tilePx;
  const heightPx = input.battle.height * tilePx;

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, widthPx, heightPx);

  const baseTick = Math.floor((input.nowMs / 1000) * STATE_VISUALS.baseFps);
  const combatElapsed = input.combatStartMs !== null ? input.nowMs - input.combatStartMs : -1;
  const combat = evaluateCombatVisuals(input.battle.lastCombatEvent, combatElapsed);

  renderTerrainLayer(ctx, input, baseTick, tilePx);
  renderTacticalOverlayLayer(ctx, input, tilePx);
  renderUnitsLayer(ctx, input, baseTick, tilePx, combat.strikes);
  renderCombatAndTargetingLayer(ctx, input, tilePx, combat.strikes);
  renderCursorLayer(ctx, input, tilePx);

  return combat.active;
}
