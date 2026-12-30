import type { FxTileId } from '@/art/fx';
import { STATE_VISUALS } from '@/art/state-visuals.config';
import type { CombatEvent, GridCoord } from '@/engine/battle.types';

export type ProjectileStyle = 'tracer' | 'shell' | 'torpedo' | 'missile';

export interface ActiveStrikeVisual {
  readonly attackerId: string;
  readonly defenderId: string;
  readonly from: GridCoord;
  readonly to: GridCoord;
  readonly projectileStyle: ProjectileStyle;
  readonly damageHp: number;
  readonly isAttacking: boolean;
  readonly attackFrame: number;
  readonly projectileProgress: number | null;
  readonly defenderHitFlash: boolean;
  readonly defenderShakePx: number;
  readonly explosionFrame: number | null;
  readonly damageFloatProgress: number | null;
}

export interface CombatVisualSnapshot {
  readonly active: boolean;
  readonly strikes: readonly ActiveStrikeVisual[];
}

const SHELL_UNITS: Readonly<Record<string, true | undefined>> = {
  sp_artillery: true,
  heavy_tank: true,
  main_battle_tank: true,
};

const TORPEDO_UNITS: Readonly<Record<string, true | undefined>> = {
  attack_submarine: true,
};

const MISSILE_UNITS: Readonly<Record<string, true | undefined>> = {
  anti_armor_squad: true,
  rocket_artillery: true,
  sam_battery: true,
  attack_copter: true,
  strike_uav: true,
  attack_jet: true,
  air_superiority_fighter: true,
  stealth_multirole: true,
  guided_destroyer: true,
  missile_cruiser: true,
};

export function projectileStyleForUnit(unitType: string): ProjectileStyle {
  if (TORPEDO_UNITS[unitType]) return 'torpedo';
  if (MISSILE_UNITS[unitType]) return 'missile';
  if (SHELL_UNITS[unitType]) return 'shell';
  return 'tracer';
}

const ATTACK_START_MS = 0;
const PROJECTILE_START_MS = 60;
const IMPACT_MS = PROJECTILE_START_MS + STATE_VISUALS.projectileDurationMs; // 280ms
const HIT_FLASH_MS = 45; // ~2 frames at 60fps
const EXPLOSION_TOTAL_MS = STATE_VISUALS.explosionFrames * STATE_VISUALS.explosionFrameDurationMs;
const COUNTER_OFFSET_MS = 560;
const STRIKE_TOTAL_MS = IMPACT_MS + STATE_VISUALS.floatingDamageDurationMs;

function evaluateStrike(
  elapsedMs: number,
  attackerId: string,
  defenderId: string,
  attackerType: string,
  from: GridCoord,
  to: GridCoord,
  damageHp: number
): ActiveStrikeVisual | null {
  if (elapsedMs < 0 || elapsedMs > STRIKE_TOTAL_MS) return null;
  const isAttacking = elapsedMs >= ATTACK_START_MS && elapsedMs < IMPACT_MS;
  const attackFrame = Math.min(2, Math.floor(elapsedMs / 90));

  const projectileProgress =
    elapsedMs >= PROJECTILE_START_MS && elapsedMs <= IMPACT_MS
      ? (elapsedMs - PROJECTILE_START_MS) / STATE_VISUALS.projectileDurationMs
      : null;

  const sinceImpact = elapsedMs - IMPACT_MS;
  const defenderHitFlash = sinceImpact >= 0 && sinceImpact < HIT_FLASH_MS;
  const defenderShakePx =
    sinceImpact >= 0 && sinceImpact < STATE_VISUALS.hitShakeDurationMs
      ? (Math.floor(sinceImpact / 30) % 2 === 0 ? 1 : -1) * STATE_VISUALS.hitShakeAmplitudePx
      : 0;

  const explosionFrame =
    sinceImpact >= 0 && sinceImpact < EXPLOSION_TOTAL_MS
      ? Math.min(
          STATE_VISUALS.explosionFrames - 1,
          Math.floor(sinceImpact / STATE_VISUALS.explosionFrameDurationMs)
        )
      : null;

  const damageFloatProgress =
    sinceImpact >= 0 && sinceImpact <= STATE_VISUALS.floatingDamageDurationMs
      ? sinceImpact / STATE_VISUALS.floatingDamageDurationMs
      : null;

  return {
    attackerId,
    defenderId,
    from,
    to,
    projectileStyle: projectileStyleForUnit(attackerType),
    damageHp,
    isAttacking,
    attackFrame,
    projectileProgress,
    defenderHitFlash,
    defenderShakePx,
    explosionFrame,
    damageFloatProgress,
  };
}

/** Pure combat animation evaluator for primary strike + surviving defender counter-attack. */
export function evaluateCombatVisuals(
  event: CombatEvent | null,
  elapsedMs: number
): CombatVisualSnapshot {
  if (!event || elapsedMs < 0) return { active: false, strikes: [] };

  const primary = evaluateStrike(
    elapsedMs,
    event.attackerId,
    event.defenderId,
    event.attackerType,
    event.attackerPos,
    event.defenderPos,
    event.damageHp
  );

  const counter =
    event.defenderSurvived && event.counterDamageHp > 0
      ? evaluateStrike(
          elapsedMs - COUNTER_OFFSET_MS,
          event.defenderId,
          event.attackerId,
          event.defenderType,
          event.defenderPos,
          event.attackerPos,
          event.counterDamageHp
        )
      : null;

  const strikes = [primary, counter].filter((s): s is ActiveStrikeVisual => s !== null);
  return { active: strikes.length > 0, strikes };
}

export interface PathTileOrientation {
  readonly fxId: FxTileId;
  readonly rotationRad: number;
}

function dirToAngle(dx: number, dy: number): number {
  if (dx === 1) return 0;
  if (dy === 1) return Math.PI / 2;
  if (dx === -1) return Math.PI;
  return -Math.PI / 2;
}

function cornerRotation(inDx: number, inDy: number, outDx: number, outDy: number): number {
  // Canonical arrow_corner connects West (-1,0) and South (0,1).
  const mask =
    (inDx === -1 || outDx === -1 ? 1 : 0) |
    (inDy === 1 || outDy === 1 ? 2 : 0) |
    (inDx === 1 || outDx === 1 ? 4 : 0) |
    (inDy === -1 || outDy === -1 ? 8 : 0);
  if (mask === 3) return 0; // W + S
  if (mask === 9) return Math.PI / 2; // W + N
  if (mask === 12) return Math.PI; // E + N
  return -Math.PI / 2; // E + S
}

/**
 * Map each step in a contiguous drag path to one of the 4 shared 32x32 arrow tiles
 * (tail, straight, corner, arrowhead) plus its exact 90-degree rotation.
 */
export function classifyPathTile(
  path: readonly GridCoord[],
  index: number
): PathTileOrientation | null {
  if (path.length < 2) return null;
  const cur = path.at(index);
  if (!cur) return null;

  if (index === 0) {
    const next = path.at(1);
    return next
      ? { fxId: 'arrow_tail', rotationRad: dirToAngle(next.x - cur.x, next.y - cur.y) }
      : null;
  }
  if (index === path.length - 1) {
    const prev = path.at(index - 1);
    return prev
      ? { fxId: 'arrow_head', rotationRad: dirToAngle(cur.x - prev.x, cur.y - prev.y) }
      : null;
  }

  const prev = path.at(index - 1);
  const next = path.at(index + 1);
  if (!prev || !next) return null;

  const inDx = prev.x - cur.x;
  const inDy = prev.y - cur.y;
  const outDx = next.x - cur.x;
  const outDy = next.y - cur.y;

  if (inDx + outDx === 0 && inDy + outDy === 0) {
    return { fxId: 'arrow_straight', rotationRad: inDx !== 0 ? 0 : Math.PI / 2 };
  }
  return { fxId: 'arrow_corner', rotationRad: cornerRotation(inDx, inDy, outDx, outDy) };
}
