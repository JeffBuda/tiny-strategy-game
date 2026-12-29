import damageMatrixData from '../../../config/damageMatrix.json';
import factionsData from '../../../config/factions.json';
import rulesData from '../../../config/rules.json';
import terrainData from '../../../config/terrain.json';
import unitsData from '../../../config/units.json';
import { canonicalJson, sha256Hex } from './sha256';
import type {
  DomainKind,
  FactionConfig,
  PlayerId,
  TacticalGameConfig,
  TacticalRulesConfig,
  TerrainArchetypeConfig,
  UnitArchetypeConfig,
} from './types';

export interface RawGameConfigInput {
  readonly rules: unknown;
  readonly units: unknown;
  readonly terrain: unknown;
  readonly damageMatrix: unknown;
  readonly factions: unknown;
}

export type ConfigValidationResult =
  | { readonly ok: true; readonly config: TacticalGameConfig }
  | { readonly ok: false; readonly errors: readonly string[] };

const VALID_DOMAINS: readonly DomainKind[] = ['ground', 'air', 'sea'];
const VALID_PLAYERS: readonly PlayerId[] = ['p1', 'p2', 'p3', 'p4'];

function isObj(v: unknown): v is Readonly<Record<string, unknown>> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isDomain(v: unknown): v is DomainKind {
  return typeof v === 'string' && VALID_DOMAINS.some((d) => d === v);
}

function isPlayerId(v: unknown): v is PlayerId {
  return typeof v === 'string' && VALID_PLAYERS.some((p) => p === v);
}

function isNonNegNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isPosNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const prop of Object.values(value)) {
    deepFreeze(prop);
  }
  return value;
}

function validateRules(raw: unknown): {
  readonly value: TacticalRulesConfig | null;
  readonly errors: readonly string[];
} {
  if (!isObj(raw)) return { value: null, errors: ['rules.json must be an object'] };
  const co = raw.coEnergy;
  const cb = raw.combat;
  const oDomains = raw.outOfFuelDestroyDomains;
  if (!isObj(co) || !isObj(cb) || !Array.isArray(oDomains) || !oDomains.every(isDomain)) {
    return {
      value: null,
      errors: ['rules.json missing valid coEnergy, combat, or outOfFuelDestroyDomains'],
    };
  }
  const checks: readonly (readonly [string, boolean])[] = [
    ['hpMax > 0', isPosNum(raw.hpMax)],
    ['hpVisualDivisor > 0', isPosNum(raw.hpVisualDivisor)],
    ['capturePointsMax > 0', isPosNum(raw.capturePointsMax)],
    ['repairHpPerTurn >= 0', isNonNegNum(raw.repairHpPerTurn)],
    ['defaultPropertyIncome >= 0', isNonNegNum(raw.defaultPropertyIncome)],
    ['startingFunds >= 0', isNonNegNum(raw.startingFunds)],
    ['maxCarryNestingDepth >= 1', isPosNum(raw.maxCarryNestingDepth)],
    [
      'outOfFuelDestroyWhenSubmerged boolean',
      typeof raw.outOfFuelDestroyWhenSubmerged === 'boolean',
    ],
    [
      'outOfFuelDestroyWhenStealthed boolean',
      typeof raw.outOfFuelDestroyWhenStealthed === 'boolean',
    ],
    ['coEnergy.powerThreshold > 0', isPosNum(co.powerThreshold)],
    ['coEnergy.superThreshold >= powerThreshold', isPosNum(co.superThreshold)],
    ['combat.luckMin >= 0', isNonNegNum(cb.luckMin)],
    ['combat.luckMax >= luckMin', isNonNegNum(cb.luckMax)],
  ];
  const errors = checks.filter(([, ok]) => !ok).map(([msg]) => `rules.json invalid: ${msg}`);
  if (errors.length > 0) return { value: null, errors };

  const rules: TacticalRulesConfig = {
    schemaVersion: isPosNum(raw.schemaVersion) ? raw.schemaVersion : 1,
    hpMax: Number(raw.hpMax),
    hpVisualDivisor: Number(raw.hpVisualDivisor),
    capturePointsMax: Number(raw.capturePointsMax),
    repairHpPerTurn: Number(raw.repairHpPerTurn),
    defaultPropertyIncome: Number(raw.defaultPropertyIncome),
    startingFunds: Number(raw.startingFunds),
    maxCarryNestingDepth: Math.trunc(Number(raw.maxCarryNestingDepth)),
    outOfFuelDestroyDomains: oDomains,
    outOfFuelDestroyWhenSubmerged: Boolean(raw.outOfFuelDestroyWhenSubmerged),
    outOfFuelDestroyWhenStealthed: Boolean(raw.outOfFuelDestroyWhenStealthed),
    coEnergy: {
      powerThreshold: Number(co.powerThreshold),
      superThreshold: Number(co.superThreshold),
      damageDealtMultiplier: isNonNegNum(co.damageDealtMultiplier) ? co.damageDealtMultiplier : 0.5,
      damageTakenMultiplier: isNonNegNum(co.damageTakenMultiplier) ? co.damageTakenMultiplier : 1,
      powerAttackMultiplier: isPosNum(co.powerAttackMultiplier) ? co.powerAttackMultiplier : 1.15,
      powerDefenseMultiplier: isPosNum(co.powerDefenseMultiplier) ? co.powerDefenseMultiplier : 1.1,
      superAttackMultiplier: isPosNum(co.superAttackMultiplier) ? co.superAttackMultiplier : 1.3,
      superDefenseMultiplier: isPosNum(co.superDefenseMultiplier) ? co.superDefenseMultiplier : 1.2,
    },
    combat: {
      luckMin: Number(cb.luckMin),
      luckMax: Number(cb.luckMax),
      terrainDefensePerStar: isNonNegNum(cb.terrainDefensePerStar) ? cb.terrainDefensePerStar : 10,
      minDefenseMultiplier: isPosNum(cb.minDefenseMultiplier) ? cb.minDefenseMultiplier : 0.25,
      maxDefenseMultiplier: isPosNum(cb.maxDefenseMultiplier) ? cb.maxDefenseMultiplier : 1.1,
      siloDamageHp: isNonNegNum(cb.siloDamageHp) ? cb.siloDamageHp : 30,
      siloRadius: isNonNegNum(cb.siloRadius) ? cb.siloRadius : 2,
    },
  };
  return { value: rules, errors: [] };
}

function parseUnitRange(raw: unknown): {
  readonly ok: boolean;
  readonly range: readonly [number, number] | null;
} {
  if (raw === null) return { ok: true, range: null };
  if (Array.isArray(raw) && raw.length === 2 && isPosNum(raw.at(0)) && isPosNum(raw.at(1))) {
    const min = Number(raw.at(0));
    const max = Number(raw.at(1));
    if (min <= max) return { ok: true, range: [min, max] };
  }
  return { ok: false, range: null };
}

function parseOptionalNonNeg(value: unknown, fallback: number): number {
  return isNonNegNum(value) ? value : fallback;
}

function parseUnitEntry(
  entry: unknown,
  index: number
): { readonly unit: UnitArchetypeConfig | null; readonly errors: readonly string[] } {
  if (!isObj(entry)) return { unit: null, errors: [`units[${index}] must be an object`] };
  const id = typeof entry.id === 'string' && entry.id.trim().length > 0 ? entry.id.trim() : null;
  if (
    !id ||
    !isDomain(entry.domain) ||
    typeof entry.moveType !== 'string' ||
    typeof entry.transportClass !== 'string'
  ) {
    return { unit: null, errors: [`units[${index}] invalid id/domain/moveType/transportClass`] };
  }
  const rangeRes = parseUnitRange(entry.range);
  const canCarry =
    Array.isArray(entry.canCarry) && entry.canCarry.every((c) => typeof c === 'string')
      ? entry.canCarry
      : null;
  if (
    !rangeRes.ok ||
    !canCarry ||
    !isNonNegNum(entry.move) ||
    !isNonNegNum(entry.cost) ||
    !isNonNegNum(entry.maxFuel)
  ) {
    return { unit: null, errors: [`units[${id}] invalid stats or range/canCarry`] };
  }
  return {
    unit: {
      id,
      domain: entry.domain,
      moveType: entry.moveType,
      transportClass: entry.transportClass,
      move: entry.move,
      cost: entry.cost,
      maxFuel: entry.maxFuel,
      dailyFuelBurn: parseOptionalNonNeg(entry.dailyFuelBurn, 0),
      stealthFuelBurn: parseOptionalNonNeg(entry.stealthFuelBurn, 0),
      maxAmmo:
        typeof entry.maxAmmo === 'number' && Number.isFinite(entry.maxAmmo) ? entry.maxAmmo : 0,
      range: rangeRes.range,
      vision: parseOptionalNonNeg(entry.vision, 1),
      defenseModifier: typeof entry.defenseModifier === 'number' ? entry.defenseModifier : 0,
      canCapture: Boolean(entry.canCapture),
      canSupply: Boolean(entry.canSupply),
      canSubmerge: Boolean(entry.canSubmerge),
      canStealth: Boolean(entry.canStealth),
      carryCapacity: Math.trunc(parseOptionalNonNeg(entry.carryCapacity, 0)),
      canCarry,
    },
    errors: [],
  };
}

function validateUnits(raw: unknown): {
  readonly units: Readonly<Record<string, UnitArchetypeConfig | undefined>>;
  readonly unitIds: readonly string[];
  readonly errors: readonly string[];
} {
  if (!isObj(raw) || !Array.isArray(raw.units) || raw.units.length === 0) {
    return { units: {}, unitIds: [], errors: ['units.json must contain a non-empty units array'] };
  }
  return raw.units.reduce<{
    readonly units: Readonly<Record<string, UnitArchetypeConfig | undefined>>;
    readonly unitIds: readonly string[];
    readonly errors: readonly string[];
  }>(
    (acc, item, idx) => {
      const res = parseUnitEntry(item, idx);
      if (!res.unit) return { ...acc, errors: [...acc.errors, ...res.errors] };
      if (acc.units[res.unit.id] !== undefined) {
        return { ...acc, errors: [...acc.errors, `duplicate unit id "${res.unit.id}"`] };
      }
      return {
        units: { ...acc.units, [res.unit.id]: res.unit },
        unitIds: [...acc.unitIds, res.unit.id],
        errors: acc.errors,
      };
    },
    { units: {}, unitIds: [], errors: [] }
  );
}

function validateTerrain(raw: unknown): {
  readonly terrain: Readonly<Record<string, TerrainArchetypeConfig | undefined>>;
  readonly terrainIds: readonly string[];
  readonly errors: readonly string[];
} {
  if (!isObj(raw) || !isObj(raw.terrain) || Object.keys(raw.terrain).length === 0) {
    return {
      terrain: {},
      terrainIds: [],
      errors: ['terrain.json must contain a non-empty terrain map'],
    };
  }
  return Object.entries(raw.terrain).reduce<{
    readonly terrain: Readonly<Record<string, TerrainArchetypeConfig | undefined>>;
    readonly terrainIds: readonly string[];
    readonly errors: readonly string[];
  }>(
    (acc, [id, entry]) => {
      if (!isObj(entry) || !isObj(entry.moveCosts) || !isNonNegNum(entry.defenseStars)) {
        return {
          ...acc,
          errors: [...acc.errors, `terrain[${id}] invalid defenseStars or moveCosts`],
        };
      }
      const moveCosts = Object.entries(entry.moveCosts).reduce<
        Readonly<Record<string, number | null>>
      >((mc, [mt, val]) => ({ ...mc, [mt]: val === null ? null : isPosNum(val) ? val : null }), {});
      const parseDomains = (v: unknown): readonly DomainKind[] =>
        Array.isArray(v) ? v.filter(isDomain) : [];
      const spec: TerrainArchetypeConfig = {
        id,
        defenseStars: entry.defenseStars,
        moveCosts,
        isProperty: Boolean(entry.isProperty),
        capturable: Boolean(entry.capturable),
        income: isNonNegNum(entry.income) ? entry.income : 0,
        repairs: parseDomains(entry.repairs),
        resupplies: parseDomains(entry.resupplies),
        produces: parseDomains(entry.produces),
        isHQ: Boolean(entry.isHQ),
        isSilo: Boolean(entry.isSilo),
        hidesUnitsInFoW: Boolean(entry.hidesUnitsInFoW),
        visionBonus: isNonNegNum(entry.visionBonus) ? entry.visionBonus : 0,
      };
      return {
        terrain: { ...acc.terrain, [id]: spec },
        terrainIds: [...acc.terrainIds, id],
        errors: acc.errors,
      };
    },
    { terrain: {}, terrainIds: [], errors: [] }
  );
}

function validateDamageMatrix(
  raw: unknown,
  units: Readonly<Record<string, UnitArchetypeConfig | undefined>>
): {
  readonly damageMatrix: Readonly<
    Record<string, Readonly<Record<string, number | undefined>> | undefined>
  >;
  readonly errors: readonly string[];
} {
  if (!isObj(raw) || !isObj(raw.damageMatrix)) {
    return { damageMatrix: {}, errors: ['damageMatrix.json must contain a damageMatrix object'] };
  }
  return Object.entries(raw.damageMatrix).reduce<{
    readonly damageMatrix: Readonly<
      Record<string, Readonly<Record<string, number | undefined>> | undefined>
    >;
    readonly errors: readonly string[];
  }>(
    (acc, [attackerId, row]) => {
      if (units[attackerId] === undefined) {
        return { ...acc, errors: [...acc.errors, `damageMatrix unknown attacker "${attackerId}"`] };
      }
      if (!isObj(row)) {
        return { ...acc, errors: [...acc.errors, `damageMatrix[${attackerId}] must be an object`] };
      }
      const rowRes = Object.entries(row).reduce<{
        readonly map: Readonly<Record<string, number | undefined>>;
        readonly errors: readonly string[];
      }>(
        (rAcc, [defId, dmg]) => {
          if (units[defId] === undefined) {
            return {
              ...rAcc,
              errors: [...rAcc.errors, `damageMatrix[${attackerId}] unknown defender "${defId}"`],
            };
          }
          if (!isNonNegNum(dmg)) {
            return {
              ...rAcc,
              errors: [...rAcc.errors, `damageMatrix[${attackerId}][${defId}] must be >= 0`],
            };
          }
          return { map: { ...rAcc.map, [defId]: dmg }, errors: rAcc.errors };
        },
        { map: {}, errors: [] }
      );
      return {
        damageMatrix: { ...acc.damageMatrix, [attackerId]: rowRes.map },
        errors: [...acc.errors, ...rowRes.errors],
      };
    },
    { damageMatrix: {}, errors: [] }
  );
}

function validateFactions(raw: unknown): {
  readonly factions: readonly FactionConfig[];
  readonly errors: readonly string[];
} {
  if (!isObj(raw) || !Array.isArray(raw.factions) || raw.factions.length < 2) {
    return { factions: [], errors: ['factions.json must define at least 2 playable factions'] };
  }
  return raw.factions.reduce<{
    readonly factions: readonly FactionConfig[];
    readonly errors: readonly string[];
  }>(
    (acc, item, idx) => {
      if (
        !isObj(item) ||
        typeof item.id !== 'string' ||
        !isPlayerId(item.playerSlot) ||
        !isObj(item.ramp)
      ) {
        return { ...acc, errors: [...acc.errors, `factions[${idx}] invalid entry`] };
      }
      const r1 = item.ramp['1'];
      const r2 = item.ramp['2'];
      const r3 = item.ramp['3'];
      const r4 = item.ramp['4'];
      if (
        typeof r1 !== 'string' ||
        typeof r2 !== 'string' ||
        typeof r3 !== 'string' ||
        typeof r4 !== 'string'
      ) {
        return {
          ...acc,
          errors: [...acc.errors, `factions[${item.id}] ramp requires hex keys 1..4`],
        };
      }
      return {
        factions: [
          ...acc.factions,
          {
            id: item.id,
            playerSlot: item.playerSlot,
            label: typeof item.label === 'string' ? item.label : item.id,
            shortLabel: typeof item.shortLabel === 'string' ? item.shortLabel : item.id,
            ramp: { '1': r1, '2': r2, '3': r3, '4': r4 },
          },
        ],
        errors: acc.errors,
      };
    },
    { factions: [], errors: [] }
  );
}

function crossCheckConfig(
  units: Readonly<Record<string, UnitArchetypeConfig | undefined>>,
  unitIds: readonly string[],
  terrain: Readonly<Record<string, TerrainArchetypeConfig | undefined>>,
  terrainIds: readonly string[]
): readonly string[] {
  const moveTypes = new Set(
    unitIds.map((id) => units[id]?.moveType).filter((m): m is string => m !== undefined)
  );
  return terrainIds.reduce<readonly string[]>((errs, tId) => {
    const tSpec = terrain[tId];
    if (!tSpec) return errs;
    const missing = [...moveTypes].filter(
      (mt) => !Object.prototype.hasOwnProperty.call(tSpec.moveCosts, mt)
    );
    return [...errs, ...missing.map((mt) => `terrain[${tId}].moveCosts missing moveType "${mt}"`)];
  }, []);
}

export function validateGameConfig(raw: RawGameConfigInput): ConfigValidationResult {
  const rulesRes = validateRules(raw.rules);
  const unitsRes = validateUnits(raw.units);
  const terrainRes = validateTerrain(raw.terrain);
  const dmgRes = validateDamageMatrix(raw.damageMatrix, unitsRes.units);
  const facRes = validateFactions(raw.factions);
  const crossErrors = crossCheckConfig(
    unitsRes.units,
    unitsRes.unitIds,
    terrainRes.terrain,
    terrainRes.terrainIds
  );

  const errors = [
    ...rulesRes.errors,
    ...unitsRes.errors,
    ...terrainRes.errors,
    ...dmgRes.errors,
    ...facRes.errors,
    ...crossErrors,
  ];
  if (errors.length > 0 || !rulesRes.value) {
    return { ok: false, errors };
  }

  const hashPayload = {
    rules: rulesRes.value,
    units: unitsRes.units,
    terrain: terrainRes.terrain,
    damageMatrix: dmgRes.damageMatrix,
    factions: facRes.factions,
  };
  const configHash = sha256Hex(canonicalJson(hashPayload));

  const config: TacticalGameConfig = deepFreeze({
    ...hashPayload,
    unitIds: unitsRes.unitIds,
    terrainIds: terrainRes.terrainIds,
    configHash,
  });
  return { ok: true, config };
}

const DEFAULT_CONFIG_RESULT = validateGameConfig({
  rules: rulesData,
  units: unitsData,
  terrain: terrainData,
  damageMatrix: damageMatrixData,
  factions: factionsData,
});

export function loadDefaultConfig(): TacticalGameConfig {
  if (!DEFAULT_CONFIG_RESULT.ok) {
    throw new Error(`Invalid bundled config: ${DEFAULT_CONFIG_RESULT.errors.join('; ')}`);
  }
  return DEFAULT_CONFIG_RESULT.config;
}
