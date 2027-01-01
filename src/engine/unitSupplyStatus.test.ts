import { describe, expect, it } from 'vitest';
import type { BattleUnit } from '@/engine/battle.types';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameState } from '@/engine/gameStateMachine.types';
import { getTacticalConfig, getUnitChrome } from '@/engine/tacticsCatalog';
import type { DomainEvent } from '@/engine/tactics/index';
import {
  describeFuelLosses,
  describeSupplyWarnings,
  getAmmoStatus,
  getFuelStatus,
} from '@/engine/unitSupplyStatus';
import { deepFreeze } from '@/test/deepFreeze';

const reduce = createGameReducer();

function patchUnit(state: GameState, unitId: string, patch: Partial<BattleUnit>): GameState {
  const unit = state.battle.tactical.units[unitId];
  if (!unit) throw new Error(`fixture unit ${unitId} missing`);
  return {
    ...state,
    battle: {
      ...state.battle,
      tactical: {
        ...state.battle.tactical,
        units: { ...state.battle.tactical.units, [unitId]: { ...unit, ...patch } },
      },
    },
  };
}

function keepUnits(state: GameState, keep: (unit: BattleUnit) => boolean): GameState {
  const units = Object.fromEntries(
    Object.entries(state.battle.tactical.units).filter(
      (entry): entry is [string, BattleUnit] => entry[1] !== undefined && keep(entry[1])
    )
  );
  return {
    ...state,
    battle: { ...state.battle, tactical: { ...state.battle.tactical, units } },
  };
}

describe('fuel and ammo status classification', () => {
  it('flags fuel at or below a quarter tank as low and a dry tank as empty', () => {
    expect(getFuelStatus(90, 90)).toBe('ok');
    expect(getFuelStatus(23, 90)).toBe('ok');
    expect(getFuelStatus(22, 90)).toBe('low');
    expect(getFuelStatus(12, 90)).toBe('low');
    expect(getFuelStatus(1, 90)).toBe('low');
    expect(getFuelStatus(0, 90)).toBe('empty');
    expect(getFuelStatus(0, 0)).toBe('ok');
  });

  it('only reports empty ammo for units that actually carry finite ammunition', () => {
    expect(getAmmoStatus(6, 6)).toBe('ok');
    expect(getAmmoStatus(1, 6)).toBe('ok');
    expect(getAmmoStatus(0, 6)).toBe('empty');
    expect(getAmmoStatus(-1, -1)).toBe('ok');
    expect(getAmmoStatus(0, 0)).toBe('ok');
  });

  it('summarizes ammo then fuel warnings and stays silent for fully supplied units', () => {
    expect(describeSupplyWarnings(90, 90, 6, 6)).toBe('');
    expect(describeSupplyWarnings(12, 90, 0, 6)).toBe('No ammo · Low fuel');
    expect(describeSupplyWarnings(0, 90, 6, 6)).toBe('No fuel');
    expect(describeSupplyWarnings(0, 90, 0, 6)).toBe('No ammo · No fuel');
    expect(describeSupplyWarnings(96, 99, -1, -1)).toBe('');
  });

  it('matches the real Crimson F-35 from the reported match: 12/90 fuel and 0/6 ammo', () => {
    const spec = getTacticalConfig().units.stealth_multirole;
    expect(spec?.maxFuel).toBe(90);
    expect(spec?.maxAmmo).toBe(6);
    expect(describeSupplyWarnings(12, spec?.maxFuel ?? 0, 0, spec?.maxAmmo ?? 0)).toBe(
      'No ammo · Low fuel'
    );
  });
});

describe('describeFuelLosses', () => {
  const state = createInitialGameState('fuel-loss-copy');
  const units = state.battle.tactical.units;

  function destroyed(unitId: string, reason: string): DomainEvent {
    return { eventId: `evt-${unitId}`, type: 'UNIT_DESTROYED', payload: { unitId, reason } };
  }

  it('names every out-of-fuel casualty with its owner and ignores combat kills', () => {
    const message = describeFuelLosses(
      [
        destroyed('p1-stealth-1', 'out_of_fuel'),
        destroyed('p2-fighter-1', 'out_of_fuel'),
        destroyed('p2-tank-1', 'combat'),
        { eventId: 'evt-noise', type: 'UPKEEP_RESOLVED', payload: { reason: 'out_of_fuel' } },
      ],
      units,
      'us-forces'
    );
    const f35 = getUnitChrome('us-forces', 'stealth_multirole').shortName;
    const fighter = getUnitChrome('us-forces', 'air_superiority_fighter').shortName;
    expect(message).toBe(`Out of fuel: Crimson ${f35}, Cobalt ${fighter} lost.`);
  });

  it('returns null when nothing ran dry or the unit id is unknown', () => {
    expect(describeFuelLosses([], units, 'us-forces')).toBeNull();
    expect(describeFuelLosses([destroyed('p2-tank-1', 'combat')], units, 'us-forces')).toBeNull();
    expect(
      describeFuelLosses([destroyed('ghost-unit', 'out_of_fuel')], units, 'us-forces')
    ).toBeNull();
  });
});

describe('session status line surfaces starved units', () => {
  it('appends No ammo · Low fuel when inspecting a visible enemy jet', () => {
    const base = patchUnit(createInitialGameState('inspect-supply'), 'p2-fighter-1', {
      fuel: 10,
      ammo: 0,
    });
    const inspected = reduce(deepFreeze(base), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 8, y: 1 },
    });
    const name = getUnitChrome('us-forces', 'air_superiority_fighter').shortName;
    expect(inspected.battle.statusMessage).toBe(
      `Inspecting Cobalt ${name} (8, 1). No ammo · Low fuel.`
    );
  });

  it('keeps the plain inspect message for a fully supplied unit', () => {
    const inspected = reduce(deepFreeze(createInitialGameState('inspect-supply-ok')), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 8, y: 1 },
    });
    expect(inspected.battle.statusMessage).toMatch(/^Inspecting Cobalt .+ \(8, 1\)\.$/);
  });

  it('reports a jet that crashed at turn start when a human ends their turn', () => {
    const base = patchUnit(createInitialGameState('human-end-turn-crash'), 'p2-fighter-1', {
      fuel: 3,
    });
    expect(base.battle.tactical.units['p2-fighter-1']).toBeDefined();

    const next = reduce(deepFreeze(base), { type: 'BATTLE_END_TURN' });
    const name = getUnitChrome('us-forces', 'air_superiority_fighter').shortName;
    expect(next.battle.tactical.units['p2-fighter-1']).toBeUndefined();
    expect(next.battle.statusMessage).toBe(
      `Day 1 · Cobalt turn. Out of fuel: Cobalt ${name} lost.`
    );
  });

  it('reports a crash when the AI turn hands control back to the human', () => {
    // Cobalt keeps one rifleman so the AI cannot shoot the low-fuel osprey first.
    const isolated = keepUnits(
      patchUnit(createInitialGameState('ai-end-turn-crash'), 'p1-osprey-1', { fuel: 2 }),
      (unit) => unit.owner === 'p1' || unit.id === 'p2-inf-1'
    );
    const afterHuman = reduce(deepFreeze(isolated), { type: 'BATTLE_END_TURN' });
    expect(afterHuman.battle.tactical.activePlayerId).toBe('p2');
    expect(afterHuman.battle.tactical.units['p1-osprey-1']?.fuel).toBe(2);

    const afterAi = reduce(deepFreeze(afterHuman), { type: 'BATTLE_SKIP_AI_TURN' });
    const name = getUnitChrome('us-forces', 'heavy_tiltrotor').shortName;
    expect(afterAi.battle.tactical.activePlayerId).toBe('p1');
    expect(afterAi.battle.tactical.units['p1-osprey-1']).toBeUndefined();
    expect(afterAi.battle.statusMessage).toBe(
      `Day 2 · Crimson turn. Out of fuel: Crimson ${name} lost.`
    );
  });
});
