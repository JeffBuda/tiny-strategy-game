/**
 * Pure config-driven AI production planner informed by both currently visible
 * enemies and long-term remembered enemies from `AiMemorySnapshot`.
 */
import type {
  FogOfWarPlayerView,
  TacticalCommand,
  TacticalGameConfig,
  TacticalProperty,
  UnitArchetypeConfig,
} from '../tactics/index';
import type {
  AiDifficultyConfig,
  AiMemorySnapshot,
  AiRoleTargets,
  AiStrategyConfig,
} from './types';

type UnitRole = keyof AiRoleTargets;

function classifyRole(spec: UnitArchetypeConfig): UnitRole {
  if (spec.canCapture) return 'capturer';
  if (spec.canSupply && !spec.range) return 'supply';
  if (spec.carryCapacity > 0 && !spec.range) return 'transport';
  if (spec.domain === 'sea') return 'sea';
  if (spec.domain === 'air') return 'air';
  if (spec.id === 'mobile_aa' || spec.id === 'sam_battery') return 'antiAir';
  if (spec.range && spec.range[1] > 1) return 'indirect';
  return 'armor';
}

function countOwnRoles(
  view: FogOfWarPlayerView,
  config: TacticalGameConfig
): Readonly<Record<UnitRole, number>> {
  const initial: Record<UnitRole, number> = {
    capturer: 0,
    armor: 0,
    indirect: 0,
    antiAir: 0,
    air: 0,
    sea: 0,
    transport: 0,
    supply: 0,
  };
  return Object.values(view.visibleUnits).reduce<Readonly<Record<UnitRole, number>>>((acc, u) => {
    if (u?.owner !== view.viewerPlayerId) return acc;
    const spec = config.units[u.type];
    if (!spec) return acc;
    const role = classifyRole(spec);
    return { ...acc, [role]: acc[role] + 1 };
  }, initial);
}

function detectRememberedAirThreat(
  view: FogOfWarPlayerView,
  config: TacticalGameConfig,
  memory: AiMemorySnapshot
): boolean {
  const visibleAir = Object.values(view.visibleUnits).some(
    (u) => u && u.owner !== view.viewerPlayerId && config.units[u.type]?.domain === 'air'
  );
  if (visibleAir) return true;
  return Object.values(memory.lastSeenEnemies).some(
    (m) => m !== undefined && config.units[m.type]?.domain === 'air'
  );
}

function isPropertyOpen(view: FogOfWarPlayerView, prop: TacticalProperty): boolean {
  return !Object.values(view.visibleUnits).some(
    (u) =>
      u !== undefined &&
      !u.isLoaded &&
      u.position.x === prop.position.x &&
      u.position.y === prop.position.y
  );
}

/** 6. PRODUCTION evaluator: deploy units from open owned facilities based on strategy & FoW memory. */
export function evaluateProductionAction(
  view: FogOfWarPlayerView,
  config: TacticalGameConfig,
  diff: AiDifficultyConfig,
  strat: AiStrategyConfig,
  memory: AiMemorySnapshot
): TacticalCommand | null {
  const spendableFunds = view.funds - diff.productionReserveFunds;
  if (spendableFunds <= 0) return null;

  const openFacilities = Object.values(view.properties)
    .filter(
      (p): p is TacticalProperty =>
        p?.owner === view.viewerPlayerId &&
        (config.terrain[p.type]?.produces.length ?? 0) > 0 &&
        isPropertyOpen(view, p)
    )
    .toSorted((a, b) => a.id.localeCompare(b.id));

  if (openFacilities.length === 0) return null;

  const ownRoles = countOwnRoles(view, config);
  const airThreat = detectRememberedAirThreat(view, config, memory);

  const bestCandidate = openFacilities.reduce<{
    readonly factoryId: string;
    readonly unitType: string;
    readonly score: number;
  } | null>((best, facility) => {
    const domains = config.terrain[facility.type]?.produces ?? [];
    const producible = config.unitIds
      .map((id) => config.units[id])
      .filter(
        (spec): spec is UnitArchetypeConfig =>
          spec !== undefined && domains.includes(spec.domain) && spec.cost <= spendableFunds
      );

    return producible.reduce((innerBest, spec) => {
      const role = classifyRole(spec);
      const targetCount = strat.roleTargets[role] + (role === 'antiAir' && airThreat ? 2 : 0);
      const deficit = targetCount - ownRoles[role];
      if (deficit <= 0 && role !== 'armor' && role !== 'air' && role !== 'sea') return innerBest;
      const score = deficit * 100 + Math.min(50, Math.floor(spec.cost / 400));
      if (!innerBest || score > innerBest.score) {
        return { factoryId: facility.id, unitType: spec.id, score };
      }
      return innerBest;
    }, best);
  }, null);

  if (!bestCandidate) return null;
  return {
    type: 'PRODUCE_UNIT',
    factoryId: bestCandidate.factoryId,
    unitType: bestCandidate.unitType,
  };
}
