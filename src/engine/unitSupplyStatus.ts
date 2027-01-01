/**
 * Pure fuel/ammo readiness classification and status-line copy shared by the session
 * reducer and the UI adapter so a starved or disarmed unit is never silent.
 */
import type { BattleThemeId, BattleUnit } from './battle.types';
import { getPlayerShortLabel, getUnitChrome } from './tacticsCatalog';
import type { DomainEvent } from './tactics/index';

export type FuelStatus = 'ok' | 'low' | 'empty';
export type AmmoStatus = 'ok' | 'empty';

/** A unit at or below this share of its tank is flagged `low`. */
const LOW_FUEL_FRACTION = 0.25;

const FUEL_WARNING_LABEL: Readonly<Record<FuelStatus, string | null>> = {
  ok: null,
  low: 'Low fuel',
  empty: 'No fuel',
};

export function getFuelStatus(fuel: number, maxFuel: number): FuelStatus {
  if (maxFuel <= 0) return 'ok';
  if (fuel <= 0) return 'empty';
  return fuel <= maxFuel * LOW_FUEL_FRACTION ? 'low' : 'ok';
}

/** Units with unlimited (`-1`) or no (`0` max) ammunition are never reported as empty. */
export function getAmmoStatus(ammo: number, maxAmmo: number): AmmoStatus {
  return maxAmmo > 0 && ammo <= 0 ? 'empty' : 'ok';
}

/** `No ammo · Low fuel` style summary, or an empty string when the unit is fully supplied. */
export function describeSupplyWarnings(
  fuel: number,
  maxFuel: number,
  ammo: number,
  maxAmmo: number
): string {
  const fuelLabel = FUEL_WARNING_LABEL[getFuelStatus(fuel, maxFuel)];
  return [...(getAmmoStatus(ammo, maxAmmo) === 'empty' ? ['No ammo'] : []), fuelLabel]
    .filter((label): label is string => label !== null)
    .join(' · ');
}

/**
 * Summarize turn-start `UNIT_DESTROYED` (`out_of_fuel`) events, naming each lost unit from the
 * pre-upkeep unit table. Returns `null` when nothing crashed or sank.
 */
export function describeFuelLosses(
  events: readonly DomainEvent[],
  unitsBeforeUpkeep: Readonly<Record<string, BattleUnit | undefined>>,
  themeId: BattleThemeId
): string | null {
  const names = events
    .filter((evt) => evt.type === 'UNIT_DESTROYED' && evt.payload.reason === 'out_of_fuel')
    .map((evt) => {
      const unitId = evt.payload.unitId;
      const unit = typeof unitId === 'string' ? unitsBeforeUpkeep[unitId] : undefined;
      return unit
        ? `${getPlayerShortLabel(unit.owner)} ${getUnitChrome(themeId, unit.type).shortName}`
        : null;
    })
    .filter((name): name is string => name !== null);
  return names.length > 0 ? `Out of fuel: ${names.join(', ')} lost.` : null;
}
