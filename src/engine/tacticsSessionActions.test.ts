import { describe, expect, it } from 'vitest';
import type { BattleState, BattleUnit } from '@/engine/battle.types';
import { getPlayerShortLabel, getTacticalConfig, getUnitChrome } from '@/engine/tacticsCatalog';
import {
  createInitialBattleSession,
  handleBattleCancel,
  handleBattleCenterMap,
  handleBattleCloseProduction,
  handleBattleConfirmSilo,
  handleBattleDebugSetFow,
  handleBattleDebugSetFunds,
  handleBattleDebugSetHp,
  handleBattleDebugSpawn,
  handleBattleDismissPrivacyCurtain,
  handleBattleEndTurn,
  handleBattleMove,
  handleBattleProduce,
  handleBattleSelectTile,
  handleBattleSetHighlights,
  handleBattleSetTheme,
  handleBattleSetWeather,
  handleBattleStartSilo,
  handleBattleSurrender,
  handleBattleToggleStealth,
  handleBattleToggleSubmerge,
  handleBattleWait,
} from '@/engine/tacticsSession';

const HUMAN = { kind: 'human' } as const;
const AI = { kind: 'ai', strategy: 'balanced', difficulty: 'tactical' } as const;

/** Island Strait opening: Abrams at (3,2) for Crimson (p1), the F-35 at (3,1), the submarine at (5,4). */
function islandSession(seed: string): BattleState {
  return createInitialBattleSession(seed, { controllers: { p1: HUMAN, p2: HUMAN } });
}

function patchUnit(session: BattleState, unitId: string, patch: Partial<BattleUnit>): BattleState {
  const unit = session.tactical.units[unitId];
  if (!unit) throw new Error(`missing unit ${unitId}`);
  return {
    ...session,
    tactical: {
      ...session.tactical,
      units: { ...session.tactical.units, [unitId]: { ...unit, ...patch } },
    },
  };
}

function selectAndMove(
  session: BattleState,
  from: { x: number; y: number },
  to: { x: number; y: number }
): BattleState {
  const selected = handleBattleSelectTile(session, from);
  return handleBattleMove(selected, to, [from, to]);
}

describe('battle selection and highlight handlers', () => {
  it('reports how many units are highlighted, or that the highlights were cleared', () => {
    const session = islandSession('highlights');
    const lit = handleBattleSetHighlights(session, ['p1-tank-1', 'p2-tank-1']);
    expect(lit.highlightedUnitIds).toEqual(['p1-tank-1', 'p2-tank-1']);
    expect(lit.statusMessage).toBe('Highlighted 2 unit(s).');

    const one = handleBattleSetHighlights(session, ['p1-tank-1']);
    expect(one.statusMessage).toBe('Highlighted 1 unit(s).');

    const cleared = handleBattleSetHighlights(lit, []);
    expect(cleared.highlightedUnitIds).toEqual([]);
    expect(cleared.statusMessage).toBe('Cleared unit highlights.');
  });

  it('clears the selection with a status line when nothing is pending', () => {
    const selected = handleBattleSelectTile(islandSession('clear-selection'), { x: 3, y: 2 });
    expect(selected.selectedUnitId).toBe('p1-tank-1');
    const cleared = handleBattleCancel(selected);
    expect(cleared.selectedUnitId).toBeNull();
    expect(cleared.plannedPath).toEqual([]);
    expect(cleared.targetMode).toBeNull();
    expect(cleared.statusMessage).toBe('Selection cleared.');
  });

  it('cancels a targeting mode first, then a production sheet, before touching the selection', () => {
    const session = islandSession('cancel-order');
    const targeting = {
      ...session,
      targetMode: { kind: 'attack' as const, targetUnitId: 'p2-tank-1' },
    };
    const targetingCancelled = handleBattleCancel(targeting);
    expect(targetingCancelled.targetMode).toBeNull();
    expect(targetingCancelled.statusMessage).toBe('Targeting cancelled.');

    const producing = { ...session, productionPropertyId: 'p1-fac-n' };
    const productionClosed = handleBattleCancel(producing);
    expect(productionClosed.productionPropertyId).toBeNull();
    expect(productionClosed.statusMessage).toBe('Production closed.');
  });

  it('undoes a pending move back to its origin and keeps the unit selected', () => {
    const moved = selectAndMove(islandSession('undo-move'), { x: 3, y: 2 }, { x: 4, y: 2 });
    expect(moved.tactical.pendingAction?.unitId).toBe('p1-tank-1');

    const undone = handleBattleCancel(moved);
    expect(undone.tactical.pendingAction).toBeNull();
    expect(undone.cursor).toEqual({ x: 3, y: 2 });
    expect(undone.selectedUnitId).toBe('p1-tank-1');
    expect(undone.plannedPath).toEqual([{ x: 3, y: 2 }]);
    expect(undone.targetMode).toBeNull();
    expect(undone.statusMessage).toBe('Move undone.');
  });

  it('closes the production sheet without a status line', () => {
    const session = { ...islandSession('close-production'), productionPropertyId: 'p1-fac-n' };
    expect(handleBattleCloseProduction(session).productionPropertyId).toBeNull();
  });
});

describe('battle unit order handlers', () => {
  it('holds position with the unit label and moves focus to the next unit without selecting it', () => {
    const selected = handleBattleSelectTile(islandSession('wait-order'), { x: 3, y: 2 });
    const waited = handleBattleWait(selected);
    expect(waited.statusMessage).toBe(
      `${getUnitChrome('us-forces', 'main_battle_tank').shortName} holding position.`
    );
    expect(waited.tactical.units['p1-tank-1']?.hasActed).toBe(true);
    expect(waited.selectedUnitId).toBeNull();
    expect(waited.plannedPath).toEqual([]);
    expect(waited.targetMode).toBeNull();
    expect(waited.cursor).toEqual(waited.tactical.units['p1-inf-1']?.position);
    expect(waited.focusRequest?.coord).toEqual(waited.cursor);
  });

  it('submerges and surfaces the submarine, announcing each change', () => {
    const selected = handleBattleSelectTile(islandSession('submerge'), { x: 5, y: 4 });
    const submerged = handleBattleToggleSubmerge(selected);
    expect(submerged.tactical.units['p1-sub-1']?.isSubmerged).toBe(true);
    expect(submerged.statusMessage).toBe('Submarine submerged.');
    expect(submerged.selectedUnitId).toBeNull();

    const ready = patchUnit(selected, 'p1-sub-1', { hasActed: false, isSubmerged: true });
    const surfaced = handleBattleToggleSubmerge({ ...ready, selectedUnitId: 'p1-sub-1' });
    expect(surfaced.tactical.units['p1-sub-1']?.isSubmerged).toBe(false);
    expect(surfaced.statusMessage).toBe('Submarine surfaced.');
  });

  it('engages and disengages stealth, announcing each change', () => {
    const selected = handleBattleSelectTile(islandSession('stealth'), { x: 3, y: 1 });
    const engaged = handleBattleToggleStealth(selected);
    expect(engaged.tactical.units['p1-stealth-1']?.isStealthed).toBe(true);
    expect(engaged.statusMessage).toBe('Stealth engaged.');

    const stealthed = patchUnit(selected, 'p1-stealth-1', { isStealthed: true, hasActed: false });
    const disengaged = handleBattleToggleStealth(stealthed);
    expect(disengaged.tactical.units['p1-stealth-1']?.isStealthed).toBe(false);
    expect(disengaged.statusMessage).toBe('Stealth disengaged.');
  });

  it('starts a silo strike on the cursor, and only for a silo-capable unit', () => {
    const infantryOnSilo = createInitialBattleSession('silo-start', {
      controllers: { p1: HUMAN, p2: HUMAN },
    });
    const selected = handleBattleSelectTile(infantryOnSilo, { x: 2, y: 3 });
    const moved = handleBattleMove(selected, { x: 3, y: 3 }, [
      { x: 2, y: 3 },
      { x: 3, y: 3 },
    ]);
    const aimed = handleBattleStartSilo({ ...moved, cursor: { x: 8, y: 2 } });
    expect(aimed.targetMode).toEqual({ kind: 'silo', targetCoord: { x: 8, y: 2 } });
    expect(aimed.selectedUnitId).toBe('p1-inf-1');
    expect(aimed.statusMessage).toBe(
      'Tap target tile for Missile Silo strike, then Confirm Launch.'
    );

    const tankSession = handleBattleSelectTile(islandSession('silo-denied'), { x: 3, y: 2 });
    expect(handleBattleStartSilo(tankSession)).toBe(tankSession);
  });

  it('fires the silo at an explicit or aimed tile, and ignores launches with no target', () => {
    const infantry = handleBattleMove(
      handleBattleSelectTile(
        createInitialBattleSession('silo-fire', { controllers: { p1: HUMAN, p2: HUMAN } }),
        { x: 2, y: 3 }
      ),
      { x: 3, y: 3 },
      [
        { x: 2, y: 3 },
        { x: 3, y: 3 },
      ]
    );
    const fired = handleBattleConfirmSilo(infantry, { x: 8, y: 2 });
    expect(fired.tactical.properties['n-silo-w']?.siloSpent).toBe(true);
    expect(fired.statusMessage).toBe('Missile Silo detonated at (8, 2)!');
    expect(fired.targetMode).toBeNull();

    expect(handleBattleConfirmSilo(infantry)).toBe(infantry);
  });

  it('deploys a produced unit from its factory, closes the sheet, and points at the next idle base', () => {
    const session = { ...islandSession('produce'), productionPropertyId: 'p1-fac-n' };
    const produced = handleBattleProduce(session, 'p1-fac-n', 'infantry_squad');
    expect(produced.statusMessage).toContain(
      `Deployed ${getUnitChrome('us-forces', 'infantry_squad').shortName}.`
    );
    expect(produced.statusMessage).toContain('ready to deploy');
    expect(produced.productionPropertyId).toBeNull();
    expect(produced.selectedUnitId).toBeNull();
    expect(produced.targetMode).toBeNull();
    const idle = Object.values(produced.tactical.properties).find(
      (p) =>
        p?.owner === 'p1' &&
        p.position.x === produced.cursor.x &&
        p.position.y === produced.cursor.y
    );
    expect(idle).toBeDefined();
    expect(idle?.id).not.toBe('p1-fac-n');
    expect(produced.focusRequest?.coord).toEqual(produced.cursor);
  });
});

describe('battle surrender, turn, and curtain handlers', () => {
  it('eliminates a surrendering seat and announces it on a four-player board', () => {
    const session = createInitialBattleSession('surrender-basin', {
      mapId: 'four-way-basin',
      controllers: { p1: HUMAN, p2: HUMAN, p3: HUMAN, p4: HUMAN },
    });
    const surrendered = handleBattleSurrender(session);
    expect(surrendered.tactical.eliminatedPlayers).toContain('p1');
    expect(surrendered.lastEliminatedPlayer).toBe('p1');
    expect(surrendered.tactical.activePlayerId).toBe('p2');
    expect(surrendered.statusMessage).toBe(`Day 1 · ${getPlayerShortLabel('p2')} turn.`);
  });

  it('ends a two-seat match the moment one side surrenders', () => {
    const surrendered = handleBattleSurrender(islandSession('surrender-duel'));
    expect(surrendered.tactical.winState.isGameOver).toBe(true);
    expect(surrendered.tactical.winState.winner).toBe('p2');
    expect(surrendered.victoryReason).toBe('Opponent Surrendered');
    expect(surrendered.statusMessage).toBe(
      `${getPlayerShortLabel('p2')} wins (Opponent Surrendered)`
    );
  });

  it('hands the turn to the next seat and raises a curtain between two humans under fog', () => {
    const session = createInitialBattleSession('end-turn-curtain', {
      mapId: 'four-way-basin',
      fogOfWar: true,
      controllers: { p1: HUMAN, p2: HUMAN, p3: AI, p4: AI },
    });
    const ended = handleBattleEndTurn(session);
    expect(ended.tactical.activePlayerId).toBe('p2');
    expect(ended.statusMessage.startsWith(`Day 1 · ${getPlayerShortLabel('p2')} turn.`)).toBe(true);
    expect(ended.commandLog.at(-2)).toEqual({ type: 'END_TURN' });
    expect(ended.commandLog.at(-1)).toEqual({ type: 'BEGIN_TURN' });
    expect(ended.privacyCurtainActive).toBe(true);
    expect(ended.aiStepAccumulatorSec).toBe(0);
    expect(ended.selectedUnitId).toBeNull();

    const skipped = handleBattleEndTurn({ ...session, skipPrivacyCurtain: true });
    expect(skipped.privacyCurtainActive).toBe(false);
  });

  it('declares the turn-limit winner when the last day closes', () => {
    const session = createInitialBattleSession('end-turn-limit', {
      maxTurns: 1,
      controllers: { p1: HUMAN, p2: HUMAN },
    });
    const first = handleBattleEndTurn(session);
    expect(first.tactical.winState.isGameOver).toBe(false);

    const finished = handleBattleEndTurn(first);
    expect(finished.tactical.winState.isGameOver).toBe(true);
    expect(finished.victoryReason).toBe('Turn Limit Score Victory');
    expect(finished.statusMessage).toBe(
      `${getPlayerShortLabel('p2')} wins (Turn Limit Score Victory).`
    );
    expect(finished.commandLog.at(-1)).toEqual({ type: 'END_TURN' });
    expect(finished.targetMode).toBeNull();

    expect(handleBattleEndTurn(finished)).toBe(finished);
  });

  it('dismisses the privacy curtain without other changes', () => {
    const session = { ...islandSession('dismiss'), privacyCurtainActive: true };
    const dismissed = handleBattleDismissPrivacyCurtain(session);
    expect(dismissed.privacyCurtainActive).toBe(false);
    expect(dismissed.tactical).toBe(session.tactical);
  });
});

describe('battle debug and display handlers', () => {
  it('sets a unit to a clamped visual HP and reports it in visual pips', () => {
    const session = islandSession('debug-hp');
    const config = getTacticalConfig();
    const tenth = handleBattleDebugSetHp(session, 'p1-tank-1', 5);
    expect(tenth.tactical.units['p1-tank-1']?.hp).toBe(5 * config.rules.hpVisualDivisor);
    expect(tenth.statusMessage).toBe('Set p1-tank-1 HP to 5/10.');

    const floored = handleBattleDebugSetHp(session, 'p1-tank-1', 0);
    expect(floored.tactical.units['p1-tank-1']?.hp).toBe(1);
    expect(floored.statusMessage).toBe('Set p1-tank-1 HP to 1/10.');

    const capped = handleBattleDebugSetHp(session, 'p1-tank-1', 999);
    expect(capped.tactical.units['p1-tank-1']?.hp).toBe(config.rules.hpMax);
    expect(capped.statusMessage).toBe(
      `Set p1-tank-1 HP to ${config.rules.hpMax / config.rules.hpVisualDivisor}/10.`
    );

    expect(handleBattleDebugSetHp(session, 'ghost', 5).statusMessage).toBe(
      'Unit "ghost" not found.'
    );
  });

  it('spawns a unit on an empty tile facing the far side, and refuses occupied or off-map tiles', () => {
    const session = islandSession('debug-spawn');
    const config = getTacticalConfig();
    const width = session.tactical.map.width;
    const label = getUnitChrome(session.themeId, 'infantry_squad').shortName;

    const leftSpawn = handleBattleDebugSpawn(session, 'infantry_squad', 'p2', 0, 0);
    const id = `dbg-p2-${session.tactical.nextUnitSeq}`;
    expect(leftSpawn.tactical.units[id]?.owner).toBe('p2');
    expect(leftSpawn.tactical.units[id]?.hp).toBe(config.rules.hpMax);
    expect(leftSpawn.tactical.units[id]?.position).toEqual({ x: 0, y: 0 });
    expect(leftSpawn.tactical.nextUnitSeq).toBe(session.tactical.nextUnitSeq + 1);
    expect(leftSpawn.unitFacing[id]).toBe('east');
    expect(leftSpawn.statusMessage).toBe(`Spawned Cobalt ${label} (${id}) at (0, 0).`);

    const rightSpawn = handleBattleDebugSpawn(session, 'infantry_squad', 'p1', width - 1, 0);
    const rightId = `dbg-p1-${session.tactical.nextUnitSeq}`;
    expect(rightSpawn.unitFacing[rightId]).toBe('west');

    const occupied = handleBattleDebugSpawn(session, 'infantry_squad', 'p2', 3, 2);
    expect(occupied.statusMessage).toBe('Tile (3, 2) is already occupied.');
    expect(occupied.tactical.units).toBe(session.tactical.units);

    expect(handleBattleDebugSpawn(session, 'infantry_squad', 'p2', -1, 0)).toBe(session);
    expect(handleBattleDebugSpawn(session, 'no_such_unit', 'p2', 0, 0)).toBe(session);
  });

  it('sets a seat to whole gold, never below zero', () => {
    const session = islandSession('debug-funds');
    const rich = handleBattleDebugSetFunds(session, 'p2', 500.7);
    expect(rich.tactical.funds.p2).toBe(500);
    expect(rich.statusMessage).toBe('Set Cobalt funds to 500G.');

    const broke = handleBattleDebugSetFunds(session, 'p2', -40);
    expect(broke.tactical.funds.p2).toBe(0);
    expect(broke.statusMessage).toBe('Set Cobalt funds to 0G.');
  });

  it('toggles fog of war and drops any open curtain', () => {
    const session = { ...islandSession('debug-fow'), privacyCurtainActive: true };
    const on = handleBattleDebugSetFow(session, true);
    expect(on.tactical.fogOfWar).toBe(true);
    expect(on.privacyCurtainActive).toBe(false);
    expect(on.statusMessage).toBe('Fog of War enabled.');

    const off = handleBattleDebugSetFow(on, false);
    expect(off.tactical.fogOfWar).toBe(false);
    expect(off.statusMessage).toBe('Fog of War disabled.');
  });

  it('changes the weather to a known preset and rejects unknown ones', () => {
    const session = islandSession('weather');
    const config = getTacticalConfig();
    const target =
      Object.keys(config.weather).find((id) => id !== session.tactical.weather) ?? 'clear';
    const changed = handleBattleSetWeather(session, target);
    expect(changed.tactical.weather).toBe(target);
    expect(changed.statusMessage).toBe(`Weather changed to ${config.weather[target]?.label}.`);

    const rejected = handleBattleSetWeather(session, 'hailstorm');
    expect(rejected.tactical.weather).toBe(session.tactical.weather);
    expect(rejected.statusMessage).toBe('Unknown weather "hailstorm".');
  });

  it('switches the display theme and confirms it', () => {
    const session = islandSession('theme');
    const themed = handleBattleSetTheme(session, 'generic-functional');
    expect(themed.themeId).toBe('generic-functional');
    expect(themed.statusMessage).toBe('Display theme updated.');
  });
});

describe('battle move and attack handlers', () => {
  it('refuses to move while another order is still pending', () => {
    const moved = selectAndMove(islandSession('double-move'), { x: 3, y: 2 }, { x: 4, y: 2 });
    expect(handleBattleMove(moved, { x: 3, y: 2 })).toBe(moved);
  });
});

function onlyReady(session: BattleState, keepId: string): BattleState {
  return Object.values(session.tactical.units).reduce(
    (acc, u) =>
      u?.owner === 'p1' && u.id !== keepId ? patchUnit(acc, u.id, { hasActed: true }) : acc,
    session
  );
}

function withP1Funds(session: BattleState, funds: number): BattleState {
  return {
    ...session,
    tactical: { ...session.tactical, funds: { ...session.tactical.funds, p1: funds } },
  };
}

describe('focus after an order (cursor moves, selection stays explicit)', () => {
  it('keeps the moved unit selected while its move is still pending', () => {
    const moved = selectAndMove(islandSession('advance-pending'), { x: 3, y: 2 }, { x: 4, y: 2 });
    expect(moved.tactical.pendingAction?.unitId).toBe('p1-tank-1');
    expect(moved.tactical.units['p1-tank-1']?.hasActed).toBe(false);
  });

  it('moves the cursor and map focus to the next unit after a unit finishes, without selecting it', () => {
    const waited = handleBattleWait(
      handleBattleSelectTile(islandSession('advance-wait'), { x: 3, y: 2 })
    );
    expect(waited.selectedUnitId).toBeNull();
    const nextUnit = Object.values(waited.tactical.units).find(
      (u) => u?.position.x === waited.cursor.x && u.position.y === waited.cursor.y
    );
    expect(nextUnit?.owner).toBe('p1');
    expect(nextUnit?.hasActed).toBe(false);
    expect(nextUnit?.id).not.toBe('p1-tank-1');
    expect(waited.focusRequest?.coord).toEqual(waited.cursor);
  });

  it('reminds the player of an idle base once every unit has acted', () => {
    const base = withP1Funds(onlyReady(islandSession('advance-base'), 'p1-tank-1'), 4000);
    const waited = handleBattleWait(handleBattleSelectTile(base, { x: 3, y: 2 }));
    expect(waited.selectedUnitId).toBeNull();
    const focused = Object.values(waited.tactical.properties).find(
      (p) => p?.position.x === waited.cursor.x && p.position.y === waited.cursor.y
    );
    expect(focused?.owner).toBe('p1');
    expect(waited.statusMessage).toContain('ready to deploy');
    expect(waited.focusRequest?.coord).toEqual(waited.cursor);
  });

  it('does not remind about a base the player cannot afford to build at', () => {
    const base = withP1Funds(onlyReady(islandSession('advance-broke'), 'p1-tank-1'), 0);
    const selected = handleBattleSelectTile(base, { x: 3, y: 2 });
    const waited = handleBattleWait(selected);
    expect(waited.cursor).toEqual(selected.cursor);
    expect(waited.statusMessage).not.toContain('ready to deploy');
    expect(waited.focusRequest).toBeNull();
  });

  it('centers the map on a coordinate without changing the selection', () => {
    const session = islandSession('center-only');
    const centered = handleBattleCenterMap(session, { x: 7, y: 3 });
    expect(centered.focusRequest).toEqual({ coord: { x: 7, y: 3 }, seq: 1 });
    expect(centered.selectedUnitId).toBe(session.selectedUnitId);
    expect(handleBattleCenterMap(centered, { x: 7, y: 3 }).focusRequest?.seq).toBe(2);
  });
});
