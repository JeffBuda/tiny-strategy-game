import damageMatrixData from '../../../config/damageMatrix.json';
import factionsData from '../../../config/factions.json';
import rulesData from '../../../config/rules.json';
import terrainData from '../../../config/terrain.json';
import unitsData from '../../../config/units.json';
import weatherData from '../../../config/weather.json';
import { canonicalJson, sha256Hex } from './sha256';
import type {
  DomainKind,
  EliminationRule,
  FactionConfig,
  FuelCostMode,
  HpScalingMode,
  HqCapturePropertyTransfer,
  PlayerId,
  TacticalGameConfig,
  TacticalRulesConfig,
  TerrainArchetypeConfig,
  UnitArchetypeConfig,
  WeatherArchetypeConfig,
} from './types';

export interface RawGameConfigInput {
  readonly rules: unknown;
  readonly units: unknown;
  readonly terrain: unknown;
  readonly damageMatrix: unknown;
  readonly factions: unknown;
  readonly weather?: unknown;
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

function buildCoEnergyRules(
  co: Readonly<Record<string, unknown>>
): TacticalRulesConfig['coEnergy'] {
  return {
    powerThreshold: Number(co.powerThreshold),
    superThreshold: Number(co.superThreshold),
    fundsPerEnergyPoint: isPosNum(co.fundsPerEnergyPoint) ? co.fundsPerEnergyPoint : 900,
    damageDealtMultiplier: isNonNegNum(co.damageDealtMultiplier) ? co.damageDealtMultiplier : 0.5,
    damageTakenMultiplier: isNonNegNum(co.damageTakenMultiplier) ? co.damageTakenMultiplier : 1,
    powerAttackMultiplier: isPosNum(co.powerAttackMultiplier) ? co.powerAttackMultiplier : 1.15,
    powerDefenseMultiplier: isPosNum(co.powerDefenseMultiplier) ? co.powerDefenseMultiplier : 1.1,
    superAttackMultiplier: isPosNum(co.superAttackMultiplier) ? co.superAttackMultiplier : 1.3,
    superDefenseMultiplier: isPosNum(co.superDefenseMultiplier) ? co.superDefenseMultiplier : 1.2,
  };
}

function buildCombatRules(cb: Readonly<Record<string, unknown>>): TacticalRulesConfig['combat'] {
  const hpScalingMode: HpScalingMode = cb.hpScalingMode === 'exact' ? 'exact' : 'visual';
  const domains =
    Array.isArray(cb.terrainDefenseAppliesToDomains) &&
    cb.terrainDefenseAppliesToDomains.every(isDomain)
      ? cb.terrainDefenseAppliesToDomains
      : (['ground', 'sea'] as const);
  return {
    luckMin: Number(cb.luckMin),
    luckMax: Number(cb.luckMax),
    hpScalingMode,
    terrainDefenseScalesWithHp:
      typeof cb.terrainDefenseScalesWithHp === 'boolean' ? cb.terrainDefenseScalesWithHp : true,
    terrainDefenseAppliesToDomains: domains,
    terrainDefensePerStar: isNonNegNum(cb.terrainDefensePerStar) ? cb.terrainDefensePerStar : 10,
    minDefenseMultiplier: isPosNum(cb.minDefenseMultiplier) ? cb.minDefenseMultiplier : 0.25,
    maxDefenseMultiplier: isPosNum(cb.maxDefenseMultiplier) ? cb.maxDefenseMultiplier : 1.1,
    siloDamageHp: isNonNegNum(cb.siloDamageHp) ? cb.siloDamageHp : 30,
    siloRadius: isNonNegNum(cb.siloRadius) ? cb.siloRadius : 2,
    siloMinRemainingHp: isNonNegNum(cb.siloMinRemainingHp) ? cb.siloMinRemainingHp : 10,
  };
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

  const fuelMode: FuelCostMode = raw.fuelCostMode === 'perTile' ? 'perTile' : 'terrainCost';
  const hqTransfer: HqCapturePropertyTransfer =
    raw.hqCapturePropertyTransfer === 'neutral' ? 'neutral' : 'capturer';
  const elimRule: EliminationRule =
    raw.eliminationRule === 'zero_units_and_production'
      ? 'zero_units_and_production'
      : 'zero_units';
  const rules: TacticalRulesConfig = {
    schemaVersion: isPosNum(raw.schemaVersion) ? raw.schemaVersion : 1,
    hpMax: Number(raw.hpMax),
    hpVisualDivisor: Number(raw.hpVisualDivisor),
    capturePointsMax: Number(raw.capturePointsMax),
    repairHpPerTurn: Number(raw.repairHpPerTurn),
    defaultPropertyIncome: Number(raw.defaultPropertyIncome),
    startingFunds: Number(raw.startingFunds),
    maxCarryNestingDepth: Math.trunc(Number(raw.maxCarryNestingDepth)),
    fuelCostMode: fuelMode,
    unloadedUnitCanAct:
      typeof raw.unloadedUnitCanAct === 'boolean' ? raw.unloadedUnitCanAct : false,
    airPassesOverSurfaceEnemies:
      typeof raw.airPassesOverSurfaceEnemies === 'boolean' ? raw.airPassesOverSurfaceEnemies : true,
    minVision: isPosNum(raw.minVision) ? Math.trunc(raw.minVision) : 1,
    hqCapturePropertyTransfer: hqTransfer,
    eliminationRule: elimRule,
    outOfFuelDestroyDomains: oDomains,
    outOfFuelDestroyWhenSubmerged: Boolean(raw.outOfFuelDestroyWhenSubmerged),
    outOfFuelDestroyWhenStealthed: Boolean(raw.outOfFuelDestroyWhenStealthed),
    coEnergy: buildCoEnergyRules(co),
    combat: buildCombatRules(cb),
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

function parseStringArrayOrNull(value: unknown): {
  readonly ok: boolean;
  readonly value: readonly string[] | null;
} {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
    return { ok: true, value };
  }
  return { ok: false, value: null };
}

function parseOptionalDomains(value: unknown): readonly DomainKind[] {
  return Array.isArray(value) ? value.filter(isDomain) : [];
}

function parseUnitIdentity(entry: Readonly<Record<string, unknown>>): {
  readonly id: string;
  readonly domain: DomainKind;
  readonly moveType: string;
  readonly transportClass: string;
} | null {
  const id = typeof entry.id === 'string' && entry.id.trim().length > 0 ? entry.id.trim() : null;
  if (
    !id ||
    !isDomain(entry.domain) ||
    typeof entry.moveType !== 'string' ||
    typeof entry.transportClass !== 'string'
  ) {
    return null;
  }
  return {
    id,
    domain: entry.domain,
    moveType: entry.moveType,
    transportClass: entry.transportClass,
  };
}

function parseUnitEntry(
  entry: unknown,
  index: number
): { readonly unit: UnitArchetypeConfig | null; readonly errors: readonly string[] } {
  if (!isObj(entry)) return { unit: null, errors: [`units[${index}] must be an object`] };
  const identity = parseUnitIdentity(entry);
  if (!identity) {
    return { unit: null, errors: [`units[${index}] invalid id/domain/moveType/transportClass`] };
  }
  const rangeRes = parseUnitRange(entry.range);
  const canCarry =
    Array.isArray(entry.canCarry) && entry.canCarry.every((c) => typeof c === 'string')
      ? entry.canCarry
      : null;
  const allowRes = parseStringArrayOrNull(entry.unloadTerrainAllowlist);
  if (
    !rangeRes.ok ||
    !canCarry ||
    !allowRes.ok ||
    !isNonNegNum(entry.move) ||
    !isNonNegNum(entry.cost) ||
    !isNonNegNum(entry.maxFuel)
  ) {
    return { unit: null, errors: [`units[${identity.id}] invalid stats or range/canCarry`] };
  }
  const defaultMoveAndFire = rangeRes.range?.[0] === 1;
  return {
    unit: {
      ...identity,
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
      canTargetSubmerged: Boolean(entry.canTargetSubmerged),
      canTargetStealthed: Boolean(entry.canTargetStealthed),
      canMoveAndFire:
        typeof entry.canMoveAndFire === 'boolean' ? entry.canMoveAndFire : defaultMoveAndFire,
      resupplyDomains: parseOptionalDomains(entry.resupplyDomains),
      carryCapacity: Math.trunc(parseOptionalNonNeg(entry.carryCapacity, 0)),
      canCarry,
      unloadTerrainAllowlist: allowRes.value,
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

function validateSingleDamageTable(
  rawTable: unknown,
  label: string,
  units: Readonly<Record<string, UnitArchetypeConfig | undefined>>
): {
  readonly table: Readonly<
    Record<string, Readonly<Record<string, number | undefined>> | undefined>
  >;
  readonly errors: readonly string[];
} {
  if (!isObj(rawTable)) {
    return { table: {}, errors: [`${label} must be an object`] };
  }
  return Object.entries(rawTable).reduce<{
    readonly table: Readonly<
      Record<string, Readonly<Record<string, number | undefined>> | undefined>
    >;
    readonly errors: readonly string[];
  }>(
    (acc, [attackerId, row]) => {
      if (units[attackerId] === undefined) {
        return { ...acc, errors: [...acc.errors, `${label} unknown attacker "${attackerId}"`] };
      }
      if (!isObj(row)) {
        return { ...acc, errors: [...acc.errors, `${label}[${attackerId}] must be an object`] };
      }
      const rowRes = Object.entries(row).reduce<{
        readonly map: Readonly<Record<string, number | undefined>>;
        readonly errors: readonly string[];
      }>(
        (rAcc, [defId, dmg]) => {
          if (units[defId] === undefined) {
            return {
              ...rAcc,
              errors: [...rAcc.errors, `${label}[${attackerId}] unknown defender "${defId}"`],
            };
          }
          if (!isNonNegNum(dmg)) {
            return {
              ...rAcc,
              errors: [...rAcc.errors, `${label}[${attackerId}][${defId}] must be >= 0`],
            };
          }
          return { map: { ...rAcc.map, [defId]: dmg }, errors: rAcc.errors };
        },
        { map: {}, errors: [] }
      );
      return {
        table: { ...acc.table, [attackerId]: rowRes.map },
        errors: [...acc.errors, ...rowRes.errors],
      };
    },
    { table: {}, errors: [] }
  );
}

function validateDamageMatrix(
  raw: unknown,
  units: Readonly<Record<string, UnitArchetypeConfig | undefined>>
): {
  readonly damageMatrix: Readonly<
    Record<string, Readonly<Record<string, number | undefined>> | undefined>
  >;
  readonly secondaryDamageMatrix: Readonly<
    Record<string, Readonly<Record<string, number | undefined>> | undefined>
  >;
  readonly errors: readonly string[];
} {
  if (!isObj(raw) || !isObj(raw.damageMatrix)) {
    return {
      damageMatrix: {},
      secondaryDamageMatrix: {},
      errors: ['damageMatrix.json must contain a damageMatrix object'],
    };
  }
  const primaryRes = validateSingleDamageTable(raw.damageMatrix, 'damageMatrix', units);
  if (raw.secondaryDamageMatrix === undefined) {
    return {
      damageMatrix: primaryRes.table,
      secondaryDamageMatrix: {},
      errors: primaryRes.errors,
    };
  }
  const secondaryRes = validateSingleDamageTable(
    raw.secondaryDamageMatrix,
    'secondaryDamageMatrix',
    units
  );
  return {
    damageMatrix: primaryRes.table,
    secondaryDamageMatrix: secondaryRes.table,
    errors: [...primaryRes.errors, ...secondaryRes.errors],
  };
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

function parsePosNumberMap(raw: unknown): Readonly<Record<string, number | undefined>> {
  if (!isObj(raw)) return {};
  return Object.entries(raw).reduce<Readonly<Record<string, number | undefined>>>(
    (acc, [k, v]) => (isPosNum(v) ? { ...acc, [k]: v } : acc),
    {}
  );
}

function parseTerrainMoveOverrides(
  raw: unknown
): Readonly<Record<string, Readonly<Record<string, number | undefined>> | undefined>> {
  if (!isObj(raw)) return {};
  return Object.entries(raw).reduce<
    Readonly<Record<string, Readonly<Record<string, number | undefined>> | undefined>>
  >((acc, [tId, table]) => ({ ...acc, [tId]: parsePosNumberMap(table) }), {});
}

function validateWeather(raw: unknown): {
  readonly defaultWeather: string;
  readonly weather: Readonly<Record<string, WeatherArchetypeConfig | undefined>>;
  readonly weatherIds: readonly string[];
  readonly errors: readonly string[];
} {
  if (!isObj(raw) || typeof raw.defaultWeather !== 'string' || !isObj(raw.weather)) {
    return {
      defaultWeather: '',
      weather: {},
      weatherIds: [],
      errors: ['weather.json must contain defaultWeather and weather map'],
    };
  }
  const parsed = Object.entries(raw.weather).reduce<{
    readonly weather: Readonly<Record<string, WeatherArchetypeConfig | undefined>>;
    readonly weatherIds: readonly string[];
    readonly errors: readonly string[];
  }>(
    (acc, [id, entry]) => {
      if (!isObj(entry) || !isPosNum(entry.fuelBurnMultiplier)) {
        return {
          ...acc,
          errors: [...acc.errors, `weather[${id}] invalid fuelBurnMultiplier`],
        };
      }
      const spec: WeatherArchetypeConfig = {
        id,
        label: typeof entry.label === 'string' ? entry.label : id,
        visionModifier:
          typeof entry.visionModifier === 'number' && Number.isFinite(entry.visionModifier)
            ? Math.trunc(entry.visionModifier)
            : 0,
        fuelBurnMultiplier: entry.fuelBurnMultiplier,
        attackMultiplier: isPosNum(entry.attackMultiplier) ? entry.attackMultiplier : 1,
        defenseMultiplier: isPosNum(entry.defenseMultiplier) ? entry.defenseMultiplier : 1,
        indirectRangeModifier:
          typeof entry.indirectRangeModifier === 'number' &&
          Number.isFinite(entry.indirectRangeModifier)
            ? Math.trunc(entry.indirectRangeModifier)
            : 0,
        moveCostMultipliers: parsePosNumberMap(entry.moveCostMultipliers),
        terrainMoveOverrides: parseTerrainMoveOverrides(entry.terrainMoveOverrides),
      };
      return {
        weather: { ...acc.weather, [id]: spec },
        weatherIds: [...acc.weatherIds, id],
        errors: acc.errors,
      };
    },
    { weather: {}, weatherIds: [], errors: [] }
  );
  const missingDefault =
    parsed.weather[raw.defaultWeather] === undefined
      ? [`weather.json defaultWeather "${raw.defaultWeather}" not found in weather map`]
      : [];
  return {
    defaultWeather: raw.defaultWeather,
    weather: parsed.weather,
    weatherIds: parsed.weatherIds,
    errors: [...parsed.errors, ...missingDefault],
  };
}

function crossCheckConfig(
  units: Readonly<Record<string, UnitArchetypeConfig | undefined>>,
  unitIds: readonly string[],
  terrain: Readonly<Record<string, TerrainArchetypeConfig | undefined>>,
  terrainIds: readonly string[],
  weather: Readonly<Record<string, WeatherArchetypeConfig | undefined>>,
  weatherIds: readonly string[]
): readonly string[] {
  const moveTypes = new Set(
    unitIds.map((id) => units[id]?.moveType).filter((m): m is string => m !== undefined)
  );
  const terrainErrors = terrainIds.reduce<readonly string[]>((errs, tId) => {
    const tSpec = terrain[tId];
    if (!tSpec) return errs;
    const missing = [...moveTypes].filter(
      (mt) => !Object.prototype.hasOwnProperty.call(tSpec.moveCosts, mt)
    );
    return [...errs, ...missing.map((mt) => `terrain[${tId}].moveCosts missing moveType "${mt}"`)];
  }, []);
  const allowlistErrors = unitIds.reduce<readonly string[]>((errs, uId) => {
    const allow = units[uId]?.unloadTerrainAllowlist;
    if (!allow) return errs;
    const bad = allow.filter((tId) => terrain[tId] === undefined);
    return [
      ...errs,
      ...bad.map((tId) => `units[${uId}].unloadTerrainAllowlist unknown terrain "${tId}"`),
    ];
  }, []);
  const weatherErrors = weatherIds.reduce<readonly string[]>((errs, wId) => {
    const wSpec = weather[wId];
    if (!wSpec) return errs;
    const badTerrains = Object.keys(wSpec.terrainMoveOverrides).filter(
      (tId) => terrain[tId] === undefined
    );
    return [
      ...errs,
      ...badTerrains.map((tId) => `weather[${wId}].terrainMoveOverrides unknown terrain "${tId}"`),
    ];
  }, []);
  return [...terrainErrors, ...allowlistErrors, ...weatherErrors];
}

export function validateGameConfig(raw: RawGameConfigInput): ConfigValidationResult {
  const rulesRes = validateRules(raw.rules);
  const unitsRes = validateUnits(raw.units);
  const terrainRes = validateTerrain(raw.terrain);
  const dmgRes = validateDamageMatrix(raw.damageMatrix, unitsRes.units);
  const facRes = validateFactions(raw.factions);
  const weatherRes = validateWeather(raw.weather === undefined ? weatherData : raw.weather);
  const crossErrors = crossCheckConfig(
    unitsRes.units,
    unitsRes.unitIds,
    terrainRes.terrain,
    terrainRes.terrainIds,
    weatherRes.weather,
    weatherRes.weatherIds
  );

  const errors = [
    ...rulesRes.errors,
    ...unitsRes.errors,
    ...terrainRes.errors,
    ...dmgRes.errors,
    ...facRes.errors,
    ...weatherRes.errors,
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
    secondaryDamageMatrix: dmgRes.secondaryDamageMatrix,
    factions: facRes.factions,
    defaultWeather: weatherRes.defaultWeather,
    weather: weatherRes.weather,
  };
  const configHash = sha256Hex(canonicalJson(hashPayload));

  const config: TacticalGameConfig = deepFreeze({
    ...hashPayload,
    unitIds: unitsRes.unitIds,
    terrainIds: terrainRes.terrainIds,
    weatherIds: weatherRes.weatherIds,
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
  weather: weatherData,
});

export function loadDefaultConfig(): TacticalGameConfig {
  if (!DEFAULT_CONFIG_RESULT.ok) {
    throw new Error(`Invalid bundled config: ${DEFAULT_CONFIG_RESULT.errors.join('; ')}`);
  }
  return DEFAULT_CONFIG_RESULT.config;
}
