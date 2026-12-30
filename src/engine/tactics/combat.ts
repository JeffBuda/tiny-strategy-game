import { resetPropertyCaptureAtCoord } from './capture';
import { collectNestedCargoIds } from './economy';
import { nextRngInt } from './prng';
import type {
  ActionResolution,
  CombatPreview,
  Coordinates,
  DomainEvent,
  PlayerId,
  PRNGState,
  TacticalGameConfig,
  TacticalGameState,
  TacticalProperty,
  TacticalUnit,
  UnitArchetypeConfig,
  WeaponSlot,
} from './types';
import {
  coordsEqual,
  getTerrainAt,
  inBounds,
  isUnitVisibleToPlayer,
  manhattanDistance,
} from './visibility';

interface SelectedWeapon {
  readonly slot: WeaponSlot;
  readonly baseDamage: number;
  readonly usesAmmo: boolean;
}

function makeEvent(
  seq: number,
  idx: number,
  type: string,
  payload: Readonly<Record<string, unknown>>
): DomainEvent {
  return { eventId: `evt-${seq}-${idx}`, type, payload };
}

function hpRatio(hp: number, config: TacticalGameConfig): number {
  const { hpMax, hpVisualDivisor, combat } = config.rules;
  if (combat.hpScalingMode === 'exact') {
    return Math.max(0, Math.min(1, hp / Math.max(1, hpMax)));
  }
  const maxVisual = Math.max(1, Math.round(hpMax / Math.max(1, hpVisualDivisor)));
  const visualHp = Math.max(0, Math.min(maxVisual, Math.ceil(hp / Math.max(1, hpVisualDivisor))));
  return visualHp / maxVisual;
}

function getEffectiveRange(
  state: TacticalGameState,
  config: TacticalGameConfig,
  spec: UnitArchetypeConfig
): readonly [number, number] | null {
  if (!spec.range) return null;
  const [minR, maxR] = spec.range;
  if (minR <= 1) return spec.range;
  const mod = config.weather[state.weather]?.indirectRangeModifier ?? 0;
  const nextMax = Math.max(minR, maxR + mod);
  return [minR, nextMax];
}

function canTargetConcealedUnit(
  attackerSpec: UnitArchetypeConfig,
  defender: TacticalUnit
): string | null {
  if (defender.isSubmerged && !attackerSpec.canTargetSubmerged) {
    return `${attackerSpec.id} cannot target submerged units`;
  }
  if (defender.isStealthed && !attackerSpec.canTargetStealthed) {
    return `${attackerSpec.id} cannot target stealthed units`;
  }
  return null;
}

function selectWeapon(
  attacker: TacticalUnit,
  defender: TacticalUnit,
  config: TacticalGameConfig
): SelectedWeapon | null {
  const attackerSpec = config.units[attacker.type];
  if (!attackerSpec) return null;
  const primaryDmg = config.damageMatrix[attacker.type]?.[defender.type] ?? 0;
  const secondaryDmg = config.secondaryDamageMatrix[attacker.type]?.[defender.type] ?? 0;
  const hasPrimaryAmmo = attackerSpec.maxAmmo < 0 || attacker.ammo > 0;
  const primaryUsable = primaryDmg > 0 && hasPrimaryAmmo;

  if (primaryUsable && primaryDmg >= secondaryDmg) {
    return { slot: 'primary', baseDamage: primaryDmg, usesAmmo: attackerSpec.maxAmmo > 0 };
  }
  if (secondaryDmg > 0) {
    return { slot: 'secondary', baseDamage: secondaryDmg, usesAmmo: false };
  }
  if (primaryUsable) {
    return { slot: 'primary', baseDamage: primaryDmg, usesAmmo: attackerSpec.maxAmmo > 0 };
  }
  return null;
}

function getTerrainDefenseStars(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit
): number {
  const spec = config.units[unit.type];
  if (!spec) return 0;
  if (!config.rules.combat.terrainDefenseAppliesToDomains.includes(spec.domain)) return 0;
  const terrainId = getTerrainAt(state, unit.position);
  return terrainId ? (config.terrain[terrainId]?.defenseStars ?? 0) : 0;
}

function coAttackMultiplier(
  state: TacticalGameState,
  config: TacticalGameConfig,
  playerId: PlayerId
): number {
  const tier = state.activeCoTier[playerId];
  if (tier === 'super') return config.rules.coEnergy.superAttackMultiplier;
  if (tier === 'power') return config.rules.coEnergy.powerAttackMultiplier;
  return 1;
}

function coDefenseMultiplier(
  state: TacticalGameState,
  config: TacticalGameConfig,
  playerId: PlayerId
): number {
  const tier = state.activeCoTier[playerId];
  if (tier === 'super') return config.rules.coEnergy.superDefenseMultiplier;
  if (tier === 'power') return config.rules.coEnergy.powerDefenseMultiplier;
  return 1;
}

function computeStrikeDamage(
  state: TacticalGameState,
  config: TacticalGameConfig,
  attacker: TacticalUnit,
  defender: TacticalUnit,
  attackerHp: number,
  defenderHp: number,
  baseDamage: number,
  luckRoll: number
): number {
  const defenderSpec = config.units[defender.type];
  const weather = config.weather[state.weather];
  const atkMult =
    coAttackMultiplier(state, config, attacker.owner) * (weather?.attackMultiplier ?? 1);
  const defMult =
    coDefenseMultiplier(state, config, defender.owner) * (weather?.defenseMultiplier ?? 1);
  const stars = getTerrainDefenseStars(state, config, defender);
  const {
    terrainDefensePerStar,
    terrainDefenseScalesWithHp,
    minDefenseMultiplier,
    maxDefenseMultiplier,
  } = config.rules.combat;
  const terrainBonus =
    stars * terrainDefensePerStar * (terrainDefenseScalesWithHp ? hpRatio(defenderHp, config) : 1);
  const unitDefBonus = defenderSpec?.defenseModifier ?? 0;
  const rawDefFactor = (200 - (defMult * 100 + terrainBonus + unitDefBonus)) / 100;
  const defFactor = Math.max(minDefenseMultiplier, Math.min(maxDefenseMultiplier, rawDefFactor));
  const raw = (baseDamage * atkMult + luckRoll) * hpRatio(attackerHp, config) * defFactor;
  return Math.max(0, Math.floor(raw));
}

function checkTurnAttackConstraints(
  state: TacticalGameState,
  attacker: TacticalUnit,
  attackerSpec: UnitArchetypeConfig
): string | null {
  if (attacker.owner !== state.activePlayerId) {
    return 'attacker does not belong to active player';
  }
  if (attacker.hasActed) {
    return 'attacker has already acted this turn';
  }
  if (
    state.pendingAction?.unitId === attacker.id &&
    state.pendingAction.moved &&
    !attackerSpec.canMoveAndFire
  ) {
    return `${attacker.type} cannot fire after moving`;
  }
  return null;
}

function validateAttackEligibility(
  state: TacticalGameState,
  config: TacticalGameConfig,
  attackerId: string,
  defenderId: string,
  enforceActiveTurn: boolean
):
  | {
      readonly ok: true;
      readonly attacker: TacticalUnit;
      readonly defender: TacticalUnit;
      readonly distance: number;
      readonly weapon: SelectedWeapon;
    }
  | { readonly ok: false; readonly reason: string } {
  const attacker = state.units[attackerId];
  const defender = state.units[defenderId];
  if (!attacker || !defender) return { ok: false, reason: 'attacker or defender unit not found' };
  if (attacker.isLoaded || defender.isLoaded) {
    return { ok: false, reason: 'loaded units cannot attack or be attacked' };
  }
  if (attacker.owner === defender.owner)
    return { ok: false, reason: 'cannot attack friendly unit' };
  const attackerSpec = config.units[attacker.type];
  if (!attackerSpec) return { ok: false, reason: `unknown attacker archetype "${attacker.type}"` };
  if (enforceActiveTurn) {
    const turnErr = checkTurnAttackConstraints(state, attacker, attackerSpec);
    if (turnErr !== null) return { ok: false, reason: turnErr };
  }
  if (!isUnitVisibleToPlayer(state, config, defenderId, attacker.owner)) {
    return { ok: false, reason: 'target unit is not visible' };
  }
  const concealErr = canTargetConcealedUnit(attackerSpec, defender);
  if (concealErr !== null) return { ok: false, reason: concealErr };

  const effRange = getEffectiveRange(state, config, attackerSpec);
  if (!effRange) return { ok: false, reason: `${attacker.type} has no weapons` };
  const distance = manhattanDistance(attacker.position, defender.position);
  if (distance < effRange[0] || distance > effRange[1]) {
    return {
      ok: false,
      reason: `target distance ${distance} outside range [${effRange[0]}, ${effRange[1]}]`,
    };
  }
  const weapon = selectWeapon(attacker, defender, config);
  if (!weapon) return { ok: false, reason: `${attacker.type} cannot damage ${defender.type}` };

  return { ok: true, attacker, defender, distance, weapon };
}

function resolveCounterWeapon(
  state: TacticalGameState,
  config: TacticalGameConfig,
  attacker: TacticalUnit,
  defender: TacticalUnit,
  distance: number
): SelectedWeapon | null {
  if (distance !== 1) return null;
  const defSpec = config.units[defender.type];
  if (!defSpec) return null;
  const defRange = getEffectiveRange(state, config, defSpec);
  if (!defRange || distance < defRange[0] || distance > defRange[1]) return null;
  if (canTargetConcealedUnit(defSpec, attacker) !== null) return null;
  return selectWeapon(defender, attacker, config);
}

function emptyPreview(reason: string): CombatPreview {
  return {
    canAttack: false,
    reason,
    attackerWeapon: null,
    defenderWeapon: null,
    minAttackerDamage: 0,
    expectedAttackerDamage: 0,
    maxAttackerDamage: 0,
    willCounter: false,
    minCounterDamage: 0,
    expectedCounterDamage: 0,
    maxCounterDamage: 0,
    attackerTerrainStars: 0,
    defenderTerrainStars: 0,
  };
}

/**
 * Pure, non-mutating combat damage forecast (never mutates state or advances PRNG).
 * Reports min, expected, and max damage bounds across the configured luck range.
 */
export function previewCombat(
  state: TacticalGameState,
  config: TacticalGameConfig,
  attackerId: string,
  defenderId: string
): CombatPreview {
  const elig = validateAttackEligibility(state, config, attackerId, defenderId, false);
  if (!elig.ok) return emptyPreview(elig.reason);

  const { attacker, defender, distance, weapon } = elig;
  const luckMin = state.luckEnabled ? config.rules.combat.luckMin : 0;
  const luckMax = state.luckEnabled ? config.rules.combat.luckMax : 0;
  const luckMid = (luckMin + luckMax) / 2;

  const minAtk = computeStrikeDamage(
    state,
    config,
    attacker,
    defender,
    attacker.hp,
    defender.hp,
    weapon.baseDamage,
    luckMin
  );
  const expAtk = computeStrikeDamage(
    state,
    config,
    attacker,
    defender,
    attacker.hp,
    defender.hp,
    weapon.baseDamage,
    luckMid
  );
  const maxAtk = computeStrikeDamage(
    state,
    config,
    attacker,
    defender,
    attacker.hp,
    defender.hp,
    weapon.baseDamage,
    luckMax
  );

  const expectedDefenderHp = Math.max(0, defender.hp - expAtk);
  const counterWeapon =
    expectedDefenderHp > 0
      ? resolveCounterWeapon(state, config, attacker, defender, distance)
      : null;
  const willCounter = counterWeapon !== null;
  const minCnt = counterWeapon
    ? computeStrikeDamage(
        state,
        config,
        defender,
        attacker,
        expectedDefenderHp,
        attacker.hp,
        counterWeapon.baseDamage,
        luckMin
      )
    : 0;
  const expCnt = counterWeapon
    ? computeStrikeDamage(
        state,
        config,
        defender,
        attacker,
        expectedDefenderHp,
        attacker.hp,
        counterWeapon.baseDamage,
        luckMid
      )
    : 0;
  const maxCnt = counterWeapon
    ? computeStrikeDamage(
        state,
        config,
        defender,
        attacker,
        expectedDefenderHp,
        attacker.hp,
        counterWeapon.baseDamage,
        luckMax
      )
    : 0;

  return {
    canAttack: true,
    reason: null,
    attackerWeapon: weapon.slot,
    defenderWeapon: counterWeapon?.slot ?? null,
    minAttackerDamage: minAtk,
    expectedAttackerDamage: expAtk,
    maxAttackerDamage: maxAtk,
    willCounter,
    minCounterDamage: minCnt,
    expectedCounterDamage: expCnt,
    maxCounterDamage: maxCnt,
    attackerTerrainStars: getTerrainDefenseStars(state, config, attacker),
    defenderTerrainStars: getTerrainDefenseStars(state, config, defender),
  };
}

function rollLuck(
  rngState: PRNGState,
  luckEnabled: boolean,
  config: TacticalGameConfig
): { readonly luck: number; readonly nextRngState: PRNGState } {
  if (!luckEnabled) return { luck: 0, nextRngState: rngState };
  const { value, nextRngState } = nextRngInt(
    rngState,
    config.rules.combat.luckMin,
    config.rules.combat.luckMax
  );
  return { luck: value, nextRngState };
}

function computeCoGain(
  hpLost: number,
  victimCost: number,
  multiplier: number,
  config: TacticalGameConfig
): number {
  if (hpLost <= 0 || victimCost <= 0 || multiplier <= 0) return 0;
  const fundsLost = (hpLost / Math.max(1, config.rules.hpMax)) * victimCost;
  return Math.floor(
    (fundsLost / Math.max(1, config.rules.coEnergy.fundsPerEnergyPoint)) * multiplier
  );
}

function scrubUnits(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  removedIds: readonly string[]
): Readonly<Record<string, TacticalUnit | undefined>> {
  const removed = new Set(removedIds);
  return Object.entries(units).reduce<Readonly<Record<string, TacticalUnit | undefined>>>(
    (acc, [id, u]) => (removed.has(id) ? acc : { ...acc, [id]: u }),
    {}
  );
}

function applyCounterStrike(
  state: TacticalGameState,
  config: TacticalGameConfig,
  attacker: TacticalUnit,
  survivingDefender: TacticalUnit,
  counterWeapon: SelectedWeapon,
  rngState: PRNGState,
  seq: number,
  eventOffset: number
): {
  readonly nextAttacker: TacticalUnit | null;
  readonly nextDefender: TacticalUnit;
  readonly destroyedAttackerIds: readonly string[];
  readonly rngState: PRNGState;
  readonly attackerCoDelta: number;
  readonly defenderCoDelta: number;
  readonly events: readonly DomainEvent[];
} {
  const roll = rollLuck(rngState, state.luckEnabled, config);
  const rawDmg = computeStrikeDamage(
    state,
    config,
    survivingDefender,
    attacker,
    survivingDefender.hp,
    attacker.hp,
    counterWeapon.baseDamage,
    roll.luck
  );
  const actualLoss = Math.min(attacker.hp, rawDmg);
  const nextAttackerHp = Math.max(0, attacker.hp - actualLoss);
  const nextDefender: TacticalUnit = {
    ...survivingDefender,
    ammo: counterWeapon.usesAmmo ? Math.max(0, survivingDefender.ammo - 1) : survivingDefender.ammo,
  };
  const atkCost = config.units[attacker.type]?.cost ?? 0;
  const attackerCoDelta = computeCoGain(
    actualLoss,
    atkCost,
    config.rules.coEnergy.damageTakenMultiplier,
    config
  );
  const defenderCoDelta = computeCoGain(
    actualLoss,
    atkCost,
    config.rules.coEnergy.damageDealtMultiplier,
    config
  );
  const dmgEvent = makeEvent(seq, eventOffset, 'UNIT_DAMAGED', {
    attackerId: survivingDefender.id,
    defenderId: attacker.id,
    weapon: counterWeapon.slot,
    damage: actualLoss,
    remainingHp: nextAttackerHp,
    luckRoll: roll.luck,
    isCounter: true,
  });
  if (nextAttackerHp <= 0) {
    const lostIds = collectNestedCargoIds(state.units, attacker.id);
    const destroyEvents = lostIds.map((id, i) =>
      makeEvent(seq, eventOffset + 1 + i, 'UNIT_DESTROYED', {
        unitId: id,
        byUnitId: survivingDefender.id,
        reason: 'combat',
      })
    );
    return {
      nextAttacker: null,
      nextDefender,
      destroyedAttackerIds: lostIds,
      rngState: roll.nextRngState,
      attackerCoDelta,
      defenderCoDelta,
      events: [dmgEvent, ...destroyEvents],
    };
  }
  return {
    nextAttacker: { ...attacker, hp: nextAttackerHp },
    nextDefender,
    destroyedAttackerIds: [],
    rngState: roll.nextRngState,
    attackerCoDelta,
    defenderCoDelta,
    events: [dmgEvent],
  };
}

/** Execute deterministic `ATTACK_UNIT` with primary/secondary ammo, counterattack, nested destruction & CO energy. */
export function resolveAttackUnit(
  state: TacticalGameState,
  attackerId: string,
  defenderId: string,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  const elig = validateAttackEligibility(state, config, attackerId, defenderId, true);
  if (!elig.ok) return elig;
  const { attacker, defender, distance, weapon } = elig;

  const atkRoll = rollLuck(state.rngState, state.luckEnabled, config);
  const rawAtkDmg = computeStrikeDamage(
    state,
    config,
    attacker,
    defender,
    attacker.hp,
    defender.hp,
    weapon.baseDamage,
    atkRoll.luck
  );
  const defLoss = Math.min(defender.hp, rawAtkDmg);
  const nextDefHp = Math.max(0, defender.hp - defLoss);
  const attackerAfterShot: TacticalUnit = {
    ...attacker,
    ammo: weapon.usesAmmo ? Math.max(0, attacker.ammo - 1) : attacker.ammo,
    hasActed: true,
  };
  const defCost = config.units[defender.type]?.cost ?? 0;
  const atkCo1 = computeCoGain(
    defLoss,
    defCost,
    config.rules.coEnergy.damageDealtMultiplier,
    config
  );
  const defCo1 = computeCoGain(
    defLoss,
    defCost,
    config.rules.coEnergy.damageTakenMultiplier,
    config
  );

  const strikeEvent = makeEvent(seq, 1, 'UNIT_DAMAGED', {
    attackerId,
    defenderId,
    weapon: weapon.slot,
    damage: defLoss,
    remainingHp: nextDefHp,
    luckRoll: atkRoll.luck,
    isCounter: false,
  });

  if (nextDefHp <= 0) {
    const lostDefIds = collectNestedCargoIds(state.units, defenderId);
    const unitsAfter = scrubUnits({ ...state.units, [attackerId]: attackerAfterShot }, lostDefIds);
    const propsAfter = resetPropertyCaptureAtCoord(
      state.properties,
      defender.position,
      config
    ).properties;
    const destroyEvents = lostDefIds.map((id, i) =>
      makeEvent(seq, 2 + i, 'UNIT_DESTROYED', {
        unitId: id,
        byUnitId: attackerId,
        reason: 'combat',
      })
    );
    const nextCo = {
      ...state.coEnergy,
      [attacker.owner]: state.coEnergy[attacker.owner] + atkCo1,
      [defender.owner]: state.coEnergy[defender.owner] + defCo1,
    };
    const coEvents =
      atkCo1 > 0 || defCo1 > 0
        ? [
            makeEvent(seq, 2 + destroyEvents.length, 'CO_ENERGY_UPDATED', {
              attackerOwner: attacker.owner,
              attackerDelta: atkCo1,
              defenderOwner: defender.owner,
              defenderDelta: defCo1,
            }),
          ]
        : [];
    return {
      ok: true,
      nextState: {
        ...state,
        units: unitsAfter,
        properties: propsAfter,
        coEnergy: nextCo,
        rngState: atkRoll.nextRngState,
        pendingAction: null,
        traceSequence: seq,
      },
      events: [strikeEvent, ...destroyEvents, ...coEvents],
    };
  }

  const survivingDef: TacticalUnit = { ...defender, hp: nextDefHp };
  const counterWeapon = resolveCounterWeapon(
    state,
    config,
    attackerAfterShot,
    survivingDef,
    distance
  );
  const counter = counterWeapon
    ? applyCounterStrike(
        state,
        config,
        attackerAfterShot,
        survivingDef,
        counterWeapon,
        atkRoll.nextRngState,
        seq,
        2
      )
    : {
        nextAttacker: attackerAfterShot,
        nextDefender: survivingDef,
        destroyedAttackerIds: [],
        rngState: atkRoll.nextRngState,
        attackerCoDelta: 0,
        defenderCoDelta: 0,
        events: [],
      };

  const baseUpdated: Readonly<Record<string, TacticalUnit | undefined>> = {
    ...state.units,
    [defenderId]: counter.nextDefender,
    ...(counter.nextAttacker ? { [attackerId]: counter.nextAttacker } : {}),
  };
  const finalUnits =
    counter.destroyedAttackerIds.length > 0
      ? scrubUnits(baseUpdated, counter.destroyedAttackerIds)
      : baseUpdated;
  const finalProperties =
    counter.destroyedAttackerIds.length > 0
      ? resetPropertyCaptureAtCoord(state.properties, attacker.position, config).properties
      : state.properties;
  const totalAtkCo = atkCo1 + counter.attackerCoDelta;
  const totalDefCo = defCo1 + counter.defenderCoDelta;
  const nextCo = {
    ...state.coEnergy,
    [attacker.owner]: state.coEnergy[attacker.owner] + totalAtkCo,
    [defender.owner]: state.coEnergy[defender.owner] + totalDefCo,
  };
  const coEvents =
    totalAtkCo > 0 || totalDefCo > 0
      ? [
          makeEvent(seq, 2 + counter.events.length, 'CO_ENERGY_UPDATED', {
            attackerOwner: attacker.owner,
            attackerDelta: totalAtkCo,
            defenderOwner: defender.owner,
            defenderDelta: totalDefCo,
          }),
        ]
      : [];

  return {
    ok: true,
    nextState: {
      ...state,
      units: finalUnits,
      properties: finalProperties,
      coEnergy: nextCo,
      rngState: counter.rngState,
      pendingAction: null,
      traceSequence: seq,
    },
    events: [strikeEvent, ...counter.events, ...coEvents],
  };
}

/**
 * Execute `FIRE_SILO`: capturer unit on an unspent silo fires a non-lethal area strike
 * dealing `siloDamageHp` across Manhattan radius `siloRadius` (down to `siloMinRemainingHp`).
 */
export function resolveFireSilo(
  state: TacticalGameState,
  unitId: string,
  targetCoord: Coordinates,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, reason: `unit "${unitId}" does not exist` };
  if (unit.owner !== state.activePlayerId) {
    return { ok: false, reason: 'firing unit does not belong to active player' };
  }
  if (unit.isLoaded || unit.hasActed) {
    return { ok: false, reason: 'unit cannot fire silo right now' };
  }
  const spec = config.units[unit.type];
  if (!spec?.canCapture) return { ok: false, reason: `${unit.type} cannot launch a missile silo` };
  if (!inBounds(state, targetCoord))
    return { ok: false, reason: 'silo target coordinate out of bounds' };

  const siloProp = Object.values(state.properties).find(
    (p): p is TacticalProperty => p !== undefined && coordsEqual(p.position, unit.position)
  );
  const terrainSpec = siloProp ? config.terrain[siloProp.type] : undefined;
  if (!siloProp || !terrainSpec?.isSilo) {
    return { ok: false, reason: 'unit is not standing on a missile silo' };
  }
  if (siloProp.siloSpent) return { ok: false, reason: 'missile silo has already been fired' };

  const { siloDamageHp, siloRadius, siloMinRemainingHp } = config.rules.combat;
  const sortedIds = Object.keys(state.units).toSorted((a, b) => a.localeCompare(b));
  const blast = sortedIds.reduce<{
    readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
    readonly hitEvents: readonly DomainEvent[];
  }>(
    (acc, id) => {
      const target = acc.units[id];
      if (!target || target.isLoaded) return acc;
      if (manhattanDistance(target.position, targetCoord) > siloRadius) return acc;
      const floorHp = Math.min(target.hp, siloMinRemainingHp);
      const nextHp = Math.max(floorHp, target.hp - siloDamageHp);
      const damage = target.hp - nextHp;
      const updatedTarget: TacticalUnit = {
        ...target,
        hp: nextHp,
        hasActed: id === unitId ? true : target.hasActed,
      };
      return {
        units: { ...acc.units, [id]: updatedTarget },
        hitEvents: [
          ...acc.hitEvents,
          makeEvent(seq, 2 + acc.hitEvents.length, 'UNIT_DAMAGED', {
            attackerId: unitId,
            defenderId: id,
            weapon: 'silo',
            damage,
            remainingHp: nextHp,
            isCounter: false,
          }),
        ],
      };
    },
    { units: state.units, hitEvents: [] }
  );

  const finalizedUnits: Readonly<Record<string, TacticalUnit | undefined>> = {
    ...blast.units,
    [unitId]: { ...(blast.units[unitId] ?? unit), hasActed: true },
  };
  const updatedProperties: Readonly<Record<string, TacticalProperty | undefined>> = {
    ...state.properties,
    [siloProp.id]: { ...siloProp, siloSpent: true },
  };
  const firedEvent = makeEvent(seq, 1, 'SILO_FIRED', {
    unitId,
    siloId: siloProp.id,
    targetCoord,
    radius: siloRadius,
    affectedCount: blast.hitEvents.length,
  });

  return {
    ok: true,
    nextState: {
      ...state,
      units: finalizedUnits,
      properties: updatedProperties,
      pendingAction: null,
      traceSequence: seq,
    },
    events: [firedEvent, ...blast.hitEvents],
  };
}
