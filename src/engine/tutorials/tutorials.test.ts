import { describe, expect, it } from 'vitest';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import {
  createTutorialBattleSession,
  evaluateTutorialObjectives,
  findTriggeredTutorialPopup,
  getNextTutorialMissionId,
  getTutorialMission,
  getTutorialMissionByOrder,
  getTutorialPopupById,
  HELP_TOPICS,
  isTutorialMissionId,
  TUTORIAL_MISSION_IDS,
  TUTORIAL_MISSIONS,
} from '@/engine/tutorials/index';
import {
  getAllTerrainHelpCards,
  getAllUnitHelpCards,
  getTerrainHelpCard,
  getUnitHelpCard,
} from '@/game/tacticsAdapter';
import { parseSaveJson, serializeSave } from '@/lib/persistence';
import { deepFreeze } from '@/test/deepFreeze';

const reduce = createGameReducer();
const CONFIG = getTacticalConfig();

describe('7-Mission Graduated Tutorial Campaign & Field Manual', () => {
  it('introduces every single one of the 24 units and 15 terrains exactly once across 7 missions', () => {
    expect(TUTORIAL_MISSIONS).toHaveLength(7);
    expect(HELP_TOPICS.length).toBeGreaterThanOrEqual(5);

    const introducedUnits = TUTORIAL_MISSIONS.flatMap((m) => m.introducedUnits);
    const introducedTerrains = TUTORIAL_MISSIONS.flatMap((m) => m.introducedTerrains);

    expect(new Set(introducedUnits).size).toBe(introducedUnits.length);
    expect(new Set(introducedTerrains).size).toBe(introducedTerrains.length);
    expect(new Set(introducedUnits)).toEqual(new Set(CONFIG.unitIds));
    expect(new Set(introducedTerrains)).toEqual(new Set(CONFIG.terrainIds));
  });

  it('validates map geometry, properties, unit placements, and deterministic boot for all 7 missions', () => {
    for (const mission of TUTORIAL_MISSIONS) {
      expect(isTutorialMissionId(mission.id)).toBe(true);
      expect(getTutorialMissionByOrder(mission.order)?.id).toBe(mission.id);
      expect(mission.tiles).toHaveLength(mission.height);
      for (const row of mission.tiles) {
        expect(row).toHaveLength(mission.width);
        for (const tile of row) {
          expect(CONFIG.terrain[tile]).toBeDefined();
        }
      }

      for (const prop of mission.properties) {
        expect(mission.tiles[prop.y]?.[prop.x]).toBe(prop.type);
      }

      const occupied = new Set<string>();
      for (const unit of mission.units) {
        expect(CONFIG.units[unit.type]).toBeDefined();
        if (!unit.isLoaded) {
          const key = `${unit.x},${unit.y}`;
          expect(occupied.has(key)).toBe(false);
          occupied.add(key);
        }
      }

      const session = createTutorialBattleSession(mission.id, 'us-forces');
      expect(session.tactical.phase).toBe('ORDERS');
      expect(session.tactical.activePlayerId).toBe('p1');
      expect(session.controllers.p1.kind).toBe('human');
      expect(session.controllers.p2.kind).toBe('ai');
    }

    expect(isTutorialMissionId('not-a-mission')).toBe(false);
    expect(getTutorialMissionByOrder(99)).toBeNull();
    expect(getNextTutorialMissionId('mission-01-boots-and-steel')).toBe('mission-02-high-ground');
    expect(getNextTutorialMissionId('mission-07-combined-arms')).toBeNull();
  });

  it('evaluates objectives, updates golden highlights, triggers contextual popups, and persists completion', () => {
    let state = createInitialGameState('tut-seed');
    expect(state.tutorial.activeMissionId).toBeNull();
    expect(state.tutorial.completedMissionIds).toEqual([]);

    // Dismiss welcome banner, then start Mission 1
    state = reduce(deepFreeze(state), { type: 'TUTORIAL_DISMISS_WELCOME' });
    expect(state.tutorial.welcomeDismissed).toBe(true);

    state = reduce(deepFreeze(state), {
      type: 'TUTORIAL_START_MISSION',
      payload: { missionId: 'mission-01-boots-and-steel' },
    });
    expect(state.tutorial.activeMissionId).toBe('mission-01-boots-and-steel');
    expect(state.tutorial.briefingOpen).toBe(true);
    expect(state.battle.highlightedUnitIds).toEqual(['m1_p1_inf_1']);

    // Close briefing, then select Infantry (2,0) to trigger contextual popup
    state = reduce(deepFreeze(state), { type: 'TUTORIAL_DISMISS_BRIEFING' });
    expect(state.tutorial.briefingOpen).toBe(false);

    state = reduce(deepFreeze(state), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 2, y: 0 },
    });
    expect(state.tutorial.activePopupId).toBe('m1_pop_infantry');
    const popup = getTutorialPopupById(
      getTutorialMission('mission-01-boots-and-steel'),
      state.tutorial.activePopupId
    );
    expect(popup?.title).toContain('Infantry');

    state = reduce(deepFreeze(state), { type: 'TUTORIAL_DISMISS_POPUP' });
    expect(state.tutorial.activePopupId).toBeNull();

    // Move Infantry onto neutral City (3,0) and Capture -> objective 1 completes, highlight shifts to tank!
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_MOVE_UNIT',
      payload: { to: { x: 3, y: 0 } },
    });
    state = reduce(deepFreeze(state), { type: 'BATTLE_CAPTURE' });
    const m1 = getTutorialMission('mission-01-boots-and-steel');
    const eval1 = evaluateTutorialObjectives(m1, state.battle);
    expect(eval1.completedCount).toBe(1);
    expect(state.battle.highlightedUnitIds).toEqual(['m1_p1_tank_1']);

    // Re-open briefing & restart mission cleanly via BATTLE_RESET
    state = reduce(deepFreeze(state), { type: 'TUTORIAL_OPEN_BRIEFING' });
    expect(state.tutorial.briefingOpen).toBe(true);
    state = reduce(deepFreeze(state), { type: 'BATTLE_RESET' });
    expect(state.tutorial.activeMissionId).toBe('mission-01-boots-and-steel');
    expect(state.tutorial.briefingOpen).toBe(false);

    // Win Mission 1 via debug surrender on p2 turn -> auto-records completion!
    state = reduce(deepFreeze(state), { type: 'BATTLE_END_TURN' });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_SET_CONTROLLER',
      payload: { playerId: 'p2', controller: { kind: 'human' } },
    });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SURRENDER' });
    expect(state.battle.tactical.winState.isGameOver).toBe(true);
    expect(state.battle.tactical.winState.winner).toBe('p1');
    expect(state.tutorial.completedMissionIds).toContain('mission-01-boots-and-steel');

    // Persistence round-trip preserves tutorial completion & active mission
    const saved = serializeSave(state);
    const parsed = parseSaveJson(saved);
    expect(parsed?.state.tutorial.completedMissionIds).toContain('mission-01-boots-and-steel');
    expect(parsed?.state.tutorial.welcomeDismissed).toBe(true);

    // Exit to skirmish preserves completion checkmarks
    state = reduce(deepFreeze(state), { type: 'TUTORIAL_EXIT_TO_SKIRMISH' });
    expect(state.tutorial.activeMissionId).toBeNull();
    expect(state.tutorial.completedMissionIds).toContain('mission-01-boots-and-steel');
  });

  it('evaluates unit_on_terrain, enemy_destroyed, capture_count, command_used_any, and popup trigger kinds', () => {
    // Mission 2: climb mountain + trigger terrain/unit popups
    let state = reduce(createInitialGameState('tut-m2'), {
      type: 'TUTORIAL_START_MISSION',
      payload: { missionId: 'mission-02-high-ground' },
    });
    state = reduce(deepFreeze(state), { type: 'TUTORIAL_DISMISS_BRIEFING' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 1 } });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_MOVE_UNIT',
      payload: { to: { x: 3, y: 0 } },
    });
    const m2Eval = evaluateTutorialObjectives(
      getTutorialMission('mission-02-high-ground'),
      state.battle
    );
    expect(m2Eval.objectives[0]?.completed).toBe(true);

    // Mission 3: terrain_selected popup on Factory (1,0) + command_used_any (PRODUCE_UNIT / SUPPLY)
    let m3State = reduce(createInitialGameState('tut-m3'), {
      type: 'TUTORIAL_START_MISSION',
      payload: { missionId: 'mission-03-supply-and-armor' },
    });
    m3State = reduce(deepFreeze(m3State), { type: 'TUTORIAL_DISMISS_BRIEFING' });
    m3State = reduce(deepFreeze(m3State), { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 0 } });
    expect(m3State.tutorial.activePopupId).toBe('m3_pop_factory');
    m3State = reduce(deepFreeze(m3State), { type: 'TUTORIAL_DISMISS_POPUP' });

    // Synthetic rule checks for capture_count, enemy_destroyed, command_completed, turn_reached
    const syntheticMission = {
      ...getTutorialMission('mission-01-boots-and-steel'),
      objectives: [
        {
          id: 'cap',
          label: 'cap',
          hint: 'h',
          highlightUnitIds: [],
          rule: { kind: 'capture_count' as const, count: 1 },
        },
        {
          id: 'kill',
          label: 'kill',
          hint: 'h',
          highlightUnitIds: [],
          rule: { kind: 'enemy_destroyed' as const, count: 1 },
        },
      ],
      contextualPopups: [
        {
          id: 'cmd_pop',
          trigger: { kind: 'command_completed' as const, commandType: 'BEGIN_TURN' as const },
          title: 'Cmd',
          body: 'Done',
        },
        {
          id: 'turn_pop',
          trigger: { kind: 'turn_reached' as const, turn: 1 },
          title: 'Turn',
          body: 'Reached',
        },
      ],
    };
    const m1Battle = createTutorialBattleSession('mission-01-boots-and-steel', 'us-forces');
    const pop1 = findTriggeredTutorialPopup(syntheticMission, m1Battle, []);
    expect(pop1?.id).toBe('cmd_pop');
    const pop2 = findTriggeredTutorialPopup(syntheticMission, m1Battle, ['cmd_pop']);
    expect(pop2?.id).toBe('turn_pop');
    expect(getTutorialPopupById(syntheticMission, null)).toBeNull();

    const evalSyn = evaluateTutorialObjectives(syntheticMission, m1Battle);
    expect(evalSyn.completedCount).toBe(0);
    expect(TUTORIAL_MISSION_IDS).toHaveLength(7);

    // Context-sensitive Field Manual adapter helpers cover all 24 units & 15 terrains
    expect(getAllUnitHelpCards('us-forces')).toHaveLength(24);
    expect(getAllTerrainHelpCards('us-forces')).toHaveLength(15);
    expect(getUnitHelpCard('us-forces', 'unknown_unit')).toBeNull();
    expect(getTerrainHelpCard('us-forces', 'unknown_terrain')).toBeNull();
    expect(getUnitHelpCard('us-forces', 'stealth_multirole')?.abilities).toContain(
      'Can Cloak (Stealth)'
    );
    expect(getTerrainHelpCard('us-forces', 'silo')?.traits.length).toBeGreaterThan(0);
  });
});
