# Tiny Strategy Game — Contract Spec & Slice Prompts

Architectural playbook and delivery specification for shipping a Tiny Strategy Game engine and iOS PWA client via strict functional slicing.

## Core Principles & Non-Negotiable Invariants

- Purpose: Serves as the authoritative architectural blueprint for implementing a deterministic Tiny Strategy Game turn-based engine and iOS-optimized PWA shell on top of the validated Finite State Machine (FSM) proof of concept. Development proceeds through isolated, spec-anchored vertical slices designed to minimize Neon token burn and prevent cross-cutting refactors.
- DRY & SOLID Boundaries: Core domain math, terrain matrices, unit statistics, and combat formulas remain single-source-of-truth constants. Domain rules are decoupled from UI rendering, canvas operations, browser APIs, and storage layers.
- Pure Functional Core: Every mutation in game state is governed by pure state transition functions: (state, command, rngState) -> { nextState, events, nextRngState, traceEntry }. Zero in-place mutations, zero hidden side effects, and zero direct calls to unseeded non-deterministic APIs (Math.random(), Date.now(), or system timers).
- Guaranteed Determinism: All procedural resolution relies on an explicit linear congruential generator or Mersenne Twister PRNG seed captured in the engine context. Supplying an identical initial state snapshot, starting seed, and ordered command sequence guarantees an identical final state and state hash across platforms.
- Complete Trace & Replay Logging: Every dispatched and accepted domain command yields an immutable, append-only trace record containing execution indices, payloads, pre/post-state hashes, PRNG counters, and emitted domain events. Replaying this log against the baseline state serves as the ultimate regression harness.
- Baked-In Quality Standard: Testing is treated as an operational requirement per vertical slice. Code passes validation gates only when all corresponding unit, invariant, matrix, and golden replay tests pass cleanly.

## Section 1: Contract Spec (Freeze Before Coding)

Lock all type contracts, state models, and function signatures in this section prior to invoking implementation slices.

### Tech Stack & Module Boundaries

| Module Layer         | Allowed Dependencies                              | Forbidden Dependencies                         | Primary Responsibilities                                                                                     |
| -------------------- | ------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Pure Domain Engine   | TypeScript core standard library only             | Web APIs, DOM, Canvas, LocalStorage, IndexedDB | Unit statistics, movement costs, damage previews, turn resolution, pure state transition functions           |
| FSM Orchestrator     | Pure Domain Engine, State Types                   | UI framework, Canvas renderers                 | Enforcing phase order, input validation guards, command dispatch, lifecycle event propagation                |
| Trace & Replay Core  | Pure Domain Engine, SHA-256 / MurmurHash          | External networks, dynamic timers              | Command serialization, state hashing, append-only JSONL event stream, replay verification                    |
| Platform / PWA Shell | React/Preact/Vanilla Canvas, IndexedDB, Audio API | Core rules reimplementation (no custom math)   | Viewport constraints, safe-area layout, touch gestures, asset delivery, offline service worker, audio unlock |

### Data / Config Layer (Single Source of Truth JSON)

- **Zero hardcoded game constants in code**: All rules, balance numbers, unit definitions, terrain costs, damage values, factions, and display themes live in `config/`:
  - `config/rules.json`: Core rules constants (`hpMax: 100`, `hpVisualDivisor: 10`, `capturePointsMax: 20`, `repairHpPerTurn: 20`, `defaultIncomePerProperty: 1000`, `maxCarryNestingDepth: 3`, `outOfFuelDestroyDomains: ["air"]`, `outOfFuelDestroySubmerged: true`, CO energy thresholds & multipliers).
  - `config/units.json`: Data-driven, generic functional unit archetypes (`infantry_squad`, `anti_armor_squad`, `scout_car`, `supply_truck`, `ifv`, `main_battle_tank`, `heavy_tank`, `sp_artillery`, `rocket_artillery`, `mobile_aa`, `sam_battery`, `utility_copter`, `heavy_tiltrotor`, `attack_copter`, `strike_uav`, `attack_jet`, `air_superiority_fighter`, `stealth_multirole`, `tactical_airlifter`, `strategic_airlifter`, `guided_destroyer`, `missile_cruiser`, `attack_submarine`, `amphibious_lander`) with `transportClass`, `canCarry`, `carryCapacity`, and recursive nested transport support (e.g., ship -> helicopter -> vehicle -> foot troops). Adding or swapping unit rosters requires only JSON edits—never an engine recompile.
  - `config/terrain.json`: All 15 terrain types (`plain`, `forest`, `mountain`, `road`, `river`, `bridge`, `shoal`, `sea`, `reef`, `city`, `factory`, `airport`, `port`, `hq`, `silo`) with defense stars, movement costs, property flags, and vision/concealment attributes.
  - `config/damageMatrix.json`: 2D generic-ID `attackerUnitId -> defenderUnitId -> baseDamage` lookup table.
  - `config/factions.json`: 100% original, IP-safe playable factions (`crimson`, `cobalt`, `amber`, `emerald`, plus `neutral`) with 4-tone palette ramps.
  - `config/themes/us-forces.json`: Swappable visual/naming chrome mapping generic unit IDs to US military vehicle display names, weapon labels, flavor notes, and 32×32 sprite IDs (so non-US or custom armies can be added purely via JSON).
- **Validation & Immutability**: Validate all `config/*.json` files via a zero-dependency pure-TS schema & cross-reference validator (`validateGameConfig`) so typos, unknown unit/terrain/transport references, or negative costs fail CI immediately. Deep-freeze loaded configs via `deepFreeze()` at runtime so base stats can never be mutated.
- **Determinism / Replay Invariant**: Compute and store a pure-TS synchronous SHA-256 `configHash` inside the initial `GameState` and replay header. Replays MUST verify `configHash` matches before replaying commands so balance tweaks never silently corrupt golden replays.

### Hard Engine / UI Boundary (ESLint + Dependency Cruiser + Engine-Only Typecheck)

- The tactical engine lives under `src/engine/tactics/` and is 100% standalone (zero knowledge of React, Canvas, DOM, `GamePhase`, `minigames`, or PWA shell fields).
- **Single Public Barrel**: External code (`src/game/`, `src/hooks/`, `src/components/`, `src/lib/`, CLI/server adapters) may ONLY import from `src/engine/tactics/index.ts`, enforced by `eslint-plugin-boundaries` and `.dependency-cruiser.cjs`.
- **Zero-DOM Standalone Compilation**: `tsconfig.engine.json` compiles `src/engine/tactics/**` with `"lib": ["ES2023"]` (no `"DOM"`), enforced by `npm run typecheck:engine` in CI.
- **Never-Throw Command Contract**: `step(state, cmd)` never throws on invalid commands; rejections return `{ ok: false, reason, nextState: state, events: [], traceEntry: null }` with strict referential identity (`nextState === state`).

### Architectural Decisions Locked (Pre-Slice 1 & Slice 2)

- **Players**: 2–4 players (`p1..p4`), configurable per match, automatically skipping eliminated/surrendered players in turn order.
- **Economy & Upkeep**: Start-of-turn property repairs cost proportional funds (`Math.floor(unitCost * repairedVisualHp / 10)`), capped at available funds so funds never drop below 0. Air units and submerged/stealthed units reaching 0 fuel during `TURN_START` upkeep are destroyed (`UNIT_DESTROYED`, `reason: 'out_of_fuel'`); ground/surface units at 0 fuel remain immobile.
- **Production**: `PRODUCE_UNIT` is included in Slice 1 (`factory -> ground`, `airport -> air`, `port -> sea`, spawning with `hasActed: true`).
- **Hashing**: Pure-TS synchronous SHA-256 for `hashState()` and `configHash`.
- **Art Pipeline**: `1024×1024` power-of-two extruded atlas covering all 24 chunky US-vehicle-inspired 32×32 units (including stealth state for `stealth_multirole` / F-35 and submerged state for `attack_submarine`) and all 15 terrains (including `silo` ready & spent states), 100% original IP, plus a live Sprite & Terrain Roster Gallery.
- **Slice 2 Movement, Weather, FoW & Composable Transports**:
  - **Move-then-Act Sub-State**: `MOVE_UNIT` enters `pendingAction` (allowing `UNDO_MOVE`, `WAIT_UNIT`, `UNLOAD_UNIT`, `SUPPLY_ADJACENT`, `SUBMERGE_UNIT`/`SURFACE_UNIT`, or `ENABLE_STEALTH`/`DISABLE_STEALTH` before committing). Hidden-unit ambushes immediately halt the unit before the occupied tile, emit `UNIT_AMBUSHED`, set `hasActed: true`, and lock out undo.
  - **Multi-Domain Pass-Through**: Friendly units pass through friendly tiles without stacking; air units fly over enemy ground & sea units (`airPassesOverSurfaceEnemies: true` in `config/rules.json`) while enemy air blocks enemy air.
  - **Composable Nested Transports**: Cargo-initiated `LOAD_UNIT` and multi-slot recursive `UNLOAD_UNIT` preserve nested cargo trees (`Ship → Tiltrotor → IFV → Squad`) with synchronized coordinates, data-driven `unloadTerrainAllowlist` in `config/units.json`, and `unloadedUnitCanAct: false` in `config/rules.json`.
  - **Join, Supply, FoW & Weather**: `JOIN_UNITS` merges HP/fuel/ammo, refunds proportional excess funds, and merges cargo if combined count fits `carryCapacity`. `TURN_START` auto-supply + manual `SUPPLY_ADJACENT` obey per-unit `resupplyDomains`. Pure `computeVisibilityMap` & `isUnitVisibleToPlayer` enforce FoW, mountain vision bonuses, forest/reef concealment, and stealth/submerged adjacency detection. Weather (`config/weather.json`: `clear`, `rain`, `snow`) modulates movement costs, vision, and upkeep fuel burn deterministically.
- **Slice 3 Combat Resolution, Damage Preview & Silo Strikes**:
  - **Primary & Secondary Weapons**: `config/damageMatrix.json` supports finite-ammo `damageMatrix` (primary) and infinite-ammo `secondaryDamageMatrix` (fallback when primary ammo hits 0 or against soft targets).
  - **Damage Math & Modes**: Visual-HP scaling (`hpScalingMode: "visual"`, configurable to `"exact"`), HP-scaled terrain defense stars (`terrainDefenseScalesWithHp: true`), air terrain-defense immunity (`terrainDefenseAppliesToDomains: ["ground", "sea"]`), optional weather combat/range multipliers (`config/weather.json`), and CO power attack/defense tier multipliers.
  - **Deterministic PRNG & Chess Mode**: Stateless Mulberry32 counter PRNG advancing `state.rngState.callCount` on luck rolls; optional `luckEnabled: false` match mode disables luck rolls cleanly.
  - **Counterattacks, Concealed Targeting & Nested Destruction**: Direct attacks trigger reactive counterattack using defender's post-hit HP; indirect attacks (`dist > 1`) receive no counterattack and obey `canMoveAndFire`. Targeting submerged subs & stealthed jets is data-driven via `canTargetSubmerged` / `canTargetStealthed` in `config/units.json`. Destroying a carrier recursively destroys all nested cargo units.
  - **CO Energy & Silos**: Funds-value CO energy accretion (`fundsPerEnergyPoint: 900`, `CO_ENERGY_UPDATED`); `FIRE_SILO` launches non-lethal area strikes (`siloDamageHp: 30`, `siloRadius: 2`, `siloMinRemainingHp: 10`) hitting all domains (friendly & enemy) and flipping `property.siloSpent = true`. Pure `previewCombat()` reports min/expected/max bounds without mutating state or PRNG. Victory checks remain unified in Slice 4.
- **Slice 4 Capture, Multi-Player Victory Conditions & Lossless Serialization**:
  - **Capture & Lossless Undo**: `CAPTURE_PROPERTY` decrements `capturePoints` by `ceil(hp / hpVisualDivisor)` (works stationary and post-move via `pendingAction`). Moving away or destruction resets progress to `capturePointsMax`; `MOVE_UNIT` stores `interruptedCapture` on `pendingAction` so `UNDO_MOVE` restores exact prior progress. Surviving damage or incoming `JOIN_UNITS` merges preserve progress.
  - **Multi-Player HQ & Elimination Victory**: Config-driven `hqCapturePropertyTransfer: "capturer" | "neutral"` (downgrading captured HQ to `city` on both `properties` and `map.tiles`) and `eliminationRule: "zero_units" | "zero_units_and_production"` in `config/rules.json`. Surrendered players' properties turn neutral in 3–4 player games. Optional scenario win conditions (`propertyWinTarget`, `maxTurns` score-based tie-breaking) supported cleanly on `TacticalGameState`.
  - **Checksummed Serialization & Portable Replays**: Never-throw `serializeGameState`/`deserializeGameState` (`schemaVersion: 1`, `configHash`, `stateHash` SHA-256 tamper verification, deep structural invariant validation) and `serializeReplay`/`deserializeReplay` for deterministic cross-device match portability.

### Core Data Schemas

```typescript
export type PlayerId = 'p1' | 'p2' | 'p3' | 'p4';
export type UnitType =
  'infantry' | 'mech' | 'recon' | 'tank' | 'md_tank' | 'apc' | 'artillery' | 'rocket';
export type TerrainType =
  'plain' | 'mountain' | 'forest' | 'road' | 'river' | 'city' | 'factory' | 'hq';

export interface PRNGState {
  readonly seed: number;
  readonly callCount: number;
}

export interface Coordinates {
  readonly x: number;
  readonly y: number;
}

export interface Unit {
  readonly id: string;
  readonly owner: PlayerId;
  readonly type: UnitType;
  readonly hp: number; // 1-100 (displayed as 1-10)
  readonly ammo: number;
  readonly fuel: number;
  readonly position: Coordinates;
  readonly hasActed: boolean;
  readonly isLoaded: boolean;
  readonly loadedUnits?: readonly string[];
}

export interface Property {
  readonly id: string;
  readonly owner: PlayerId | null;
  readonly type: 'city' | 'factory' | 'hq';
  readonly position: Coordinates;
  readonly capturePoints: number; // Max 20
}

export interface GameState {
  readonly turn: number;
  readonly activePlayerId: PlayerId;
  readonly phase: 'TURN_START' | 'ORDERS' | 'RESOLVING' | 'GAME_OVER';
  readonly rngState: PRNGState;
  readonly configHash: string;
  readonly map: {
    readonly width: number;
    readonly height: number;
    readonly tiles: readonly (readonly TerrainType[])[];
  };
  readonly units: Record<string, Unit>;
  readonly properties: Record<string, Property>;
  readonly funds: Record<PlayerId, number>;
  readonly coEnergy: Record<PlayerId, number>;
  readonly winState: {
    readonly isGameOver: boolean;
    readonly winner: PlayerId | null;
  };
}

export type Command =
  | { type: 'BEGIN_TURN' }
  | { type: 'END_TURN' }
  | { type: 'PRODUCE_UNIT'; factoryId: string; unitType: UnitType }
  | { type: 'MOVE_UNIT'; unitId: string; path: readonly Coordinates[] }
  | { type: 'WAIT_UNIT'; unitId: string }
  | { type: 'ATTACK_UNIT'; attackerId: string; defenderId: string }
  | { type: 'CAPTURE_PROPERTY'; unitId: string; propertyId: string }
  | { type: 'SUPPLY_ADJACENT'; unitId: string }
  | { type: 'LOAD_UNIT'; cargoUnitId: string; transportId: string }
  | { type: 'UNLOAD_UNIT'; transportId: string; cargoUnitId: string; destination: Coordinates }
  | { type: 'JOIN_UNITS'; sourceUnitId: string; targetUnitId: string }
  | { type: 'SUBMERGE_UNIT'; unitId: string }
  | { type: 'SURFACE_UNIT'; unitId: string }
  | { type: 'FIRE_SILO'; unitId: string; targetCoord: Coordinates }
  | { type: 'ACTIVATE_CO_POWER'; playerId: PlayerId; tier: 'power' | 'super' }
  | { type: 'SURRENDER'; playerId: PlayerId };

export interface DomainEvent {
  readonly eventId: string;
  readonly type: string;
  readonly payload: Record<string, unknown>;
  readonly timestamp: number;
}

export interface TraceEntry {
  readonly sequence: number;
  readonly command: Command;
  readonly preStateHash: string;
  readonly postStateHash: string;
  readonly rngCursor: number;
  readonly emittedEvents: readonly DomainEvent[];
}
```

### FSM States & Allowed Transitions

| State          | Allowed Commands                 | Guard Conditions                                                          | Next State                  | Emitted Events                                         |
| :------------- | :------------------------------- | :------------------------------------------------------------------------ | :-------------------------- | :----------------------------------------------------- |
| **TURN_START** | `BEGIN_TURN`                     | System/auto tick; active player has state to process                      | `ORDERS`                    | `TURN_BEGAN`, `INCOME_ACQUIRED`, `UPKEEP_RESOLVED`     |
| **ORDERS**     | `MOVE_UNIT`                      | Valid path, fuel available, tile unobstructed (stops early on FoW ambush) | `ORDERS`                    | `UNIT_MOVED`, `FUEL_CONSUMED`, `AMBUSHED` (optional)   |
| **ORDERS**     | `WAIT_UNIT`                      | Unit has not yet acted                                                    | `ORDERS`                    | `UNIT_WAITED`                                          |
| **ORDERS**     | `ATTACK_UNIT`                    | Range verified, attacker active, ammo > 0                                 | `ORDERS`                    | `UNIT_DAMAGED`, `UNIT_DESTROYED`, `CO_ENERGY_UPDATED`  |
| **ORDERS**     | `CAPTURE_PROPERTY`               | Unit is infantry/mech on capturable tile                                  | `ORDERS`                    | `CAPTURE_ADVANCED`, `PROPERTY_CAPTURED`, `HQ_CAPTURED` |
| **ORDERS**     | `SUPPLY_ADJACENT`                | Unit is APC with adjacent friendly units                                  | `ORDERS`                    | `UNITS_SUPPLIED`                                       |
| **ORDERS**     | `LOAD_UNIT`                      | Eligible cargo unit moving onto transport with capacity                   | `ORDERS`                    | `UNIT_LOADED`                                          |
| **ORDERS**     | `UNLOAD_UNIT`                    | Transport holds cargo; destination adjacent & legal                       | `ORDERS`                    | `UNIT_UNLOADED`                                        |
| **ORDERS**     | `JOIN_UNITS`                     | Same owner & unit type; target HP < 100                                   | `ORDERS`                    | `UNITS_JOINED`, `FUNDS_REFUNDED`                       |
| **ORDERS**     | `SUBMERGE_UNIT` / `SURFACE_UNIT` | Unit is submarine                                                         | `ORDERS`                    | `UNIT_STEALTH_CHANGED`                                 |
| **ORDERS**     | `FIRE_SILO`                      | Infantry/mech on unspent silo; valid targetCoord                          | `ORDERS`                    | `SILO_FIRED`, `UNIT_DAMAGED`                           |
| **ORDERS**     | `PRODUCE_UNIT`                   | Owned factory empty; sufficient player funds                              | `ORDERS`                    | `UNIT_PRODUCED`, `FUNDS_DEDUCTED`                      |
| **ORDERS**     | `ACTIVATE_CO_POWER`              | CO energy gauge >= tier threshold                                         | `ORDERS`                    | `CO_POWER_ACTIVATED`                                   |
| **ORDERS**     | `END_TURN`                       | All transient actions settled                                             | `TURN_START`                | `TURN_ENDED`                                           |
| **ORDERS**     | `SURRENDER`                      | Active or participating player concedes                                   | `TURN_START` or `GAME_OVER` | `PLAYER_SURRENDERED`, `VICTORY_DECLARED` (optional)    |
| **ORDERS**     | Any Command                      | Victory condition satisfied                                               | `GAME_OVER`                 | `VICTORY_DECLARED`                                     |
| **GAME_OVER**  | None                             | Terminal state reached                                                    | None                        | None                                                   |

### Pure Function Signatures & Determinism Contract

```typescript
export interface StepResult {
  readonly nextState: GameState;
  readonly events: readonly DomainEvent[];
  readonly traceEntry: TraceEntry;
}

export interface ReplayResult {
  readonly finalState: GameState;
  readonly isValid: boolean;
  readonly initialHash: string;
  readonly finalHash: string;
  readonly mismatches: readonly string[];
}

export interface CombatPreview {
  readonly estimatedAttackerLoss: number;
  readonly estimatedDefenderLoss: number;
  readonly willCounter: boolean;
  readonly attackerDamagePercent: number;
  readonly defenderDamagePercent: number;
}

export function step(state: GameState, cmd: Command): StepResult;
export function replay(initialState: GameState, log: readonly Command[]): ReplayResult;
export function hashState(state: GameState): string;
export function previewCombat(
  state: GameState,
  attackerId: string,
  defenderId: string
): CombatPreview;
```

## Section 2: Test Pyramid & Automated QA Standard

Every engineering slice must implement tests across all layers before proceeding.

| Testing Layer     | Target Scope & Verification Criteria                                                                                                   | Test Runner / Assertion Strategy                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Unit Tests        | Direct mathematical evaluation of damage formulas, movement cost tables, daily income ticks, fuel/ammo depletion, and guard functions. | Vitest/Jest; zero mock reliance; execution target < 1s for the full suite.         |
| Property Tests    | Randomized command sequences verifying non-negotiable invariants: no negative HP, units never stack, funds >= 0, zero NaN occurrences. | fast-check generative sweeps asserting invariant validity across 10,000 runs.      |
| Transition Matrix | Complete Cartesian sweep across (States × Commands). Rejects illegal transitions gracefully with zero state mutation.                  | Table-driven transition runner asserting stateBefore === stateAfter on rejection.  |
| Golden Replay     | Identical initial states and command vectors generate matching Murmur/SHA-256 hashes across repeated runs.                             | Pre-recorded JSON fixtures asserting binary parity across cross-platform runs.     |
| Integration Tests | Multi-turn scenarios: building armies, full property capture chains, fuel depletion traps, and HQ conquest.                            | End-to-end engine executions checking win-condition and serialization round-trips. |
| E2E / PWA Tests   | Touch boundaries (>= 48px), viewport lock (no pinch-zoom drift), safe-area margins, and offline loading.                               | Playwright mobile emulation targeting WebKit Safari iOS profiles.                  |

### Quality Gates (Executed on Every Slice)

- Strict Type Safety: tsc --noEmit --strict passes with zero type assertions (as unknown) or any escapes.
- Static Analysis: eslint passes with zero warnings on functional and security rules.
- Regression Standard: 100% pass rate on all prior golden replay snapshots.
- Code Coverage: Domain engine files must maintain >= 95% branch and statement coverage.

## Section 3: The 6 Scoped Slice Prompts

### Slice 1: Turn & Economy Loop

```markdown
PROMPT: Implement Tiny Strategy Engine Slice 1 (Turn & Economy Loop)

GOAL: Establish the deterministic turn lifecycle, income distribution, repair/resupply phases, and trace logging.

SCOPE / FILES TO TOUCH:

- src/core/types.ts (GameState, Player, Economy interfaces)
- src/core/economy.ts (Income, fuel/ammo upkeep, building production checks)
- src/core/turn.ts (step() implementation for END_TURN and TURN_START)
- src/core/trace.ts (Hashing and trace log appending)
- tests/slice1_turn_economy.test.ts

HARD CONSTRAINTS:

- Pure functional approach: (state, cmd) -> StepResult with zero mutation.
- Fully deterministic PRNG integration: No native Math.random().
- Upkeep cost rules: Daily income (1,000 funds per owned city/factory/HQ).
- Invariants: Funds cannot drop below zero; unsupplied deployed units tick daily maintenance.
- Append a valid TraceEntry containing pre/post state hash to the game context.

REQUIRED TESTS:

1. Unit: Player rotation order (P1 -> P2 -> P1) and correct increment of turn counters.
2. Unit: Property income credit matches exact captured property counts.
3. Property-Based: Verify funds invariants (never negative) over 500 randomized turn cycles.
4. Matrix: Validate that END_TURN is accepted during ORDERS and rejected in GAME_OVER.
5. Replay: Two complete 50-turn pass loops produce matching post-state hashes.

DEFINITION OF DONE:

- All Slice 1 tests pass cleanly.
- Strict typecheck passes with no errors.
- Exported step() correctly handles END_TURN with deterministic state transition.
```

### Slice 2: Movement Ranges, Pathfinding & Terrain Costs

```markdown
PROMPT: Implement Tiny Strategy Engine Slice 2 (Movement & Pathfinding)

GOAL: Build pure BFS/Dijkstra reachability calculations, terrain traversal matrices, and movement command dispatch.

SCOPE / FILES TO TOUCH:

src/core/terrain.ts (Terrain cost lookup table by unit movement type)
src/core/pathfinding.ts (Pure reachability graph, path validation, fuel cost calculator)
src/core/movement.ts (step() handler for MOVE_UNIT)
tests/slice2_movement.test.ts

HARD CONSTRAINTS:

Movement models: Foot, Mech, Tires, Treads, Air, Sea across all terrain types.
Path validity: Verify paths step-by-step; units cannot traverse enemy units or impassable tiles.
Fuel depletion: Path execution decreases fuel strictly according to terrain burn rates.
Trapped units: APCs/Units with 0 fuel cannot move.
Invariants: No two units can share a single coordinate at the end of a command.

REQUIRED TESTS:

Unit: Verify movement bounds for Infantry on Mountains (2 move points) vs Road (1 point).
Unit: Units cannot pass through coordinates occupied by opposing units.
Unit: Fuel drops correctly by the precise distance traversed.
Property-Based: Ensure unit placement coordinates remain unique across 1,000 valid move operations.
Invariant: Assert that failed/rejected paths leave the original state bit-for-bit unchanged.

DEFINITION OF DONE:

Pure getReachableTiles(state, unitId) returns exact legal coordinate arrays.
MOVE_UNIT correctly transitions state, updates unit position, and flags hasActed.
Full pathfinding suite passes with zero regressions in Slice 1 suites.
```

### Slice 3: Combat Resolution & Damage Preview

```markdown
PROMPT: Implement Tiny Strategy Engine Slice 3 (Combat Resolution & Preview)

GOAL: Deliver the non-mutating combat preview and the deterministic combat resolution pipeline.

SCOPE / FILES TO TOUCH:

- src/core/combat/formulas.ts (Base damage tables, terrain defense star math, HP scaling)
- src/core/combat/preview.ts (previewCombat pure function)
- src/core/combat/resolve.ts (step() handler for ATTACK_UNIT)
- tests/slice3_combat.test.ts

HARD CONSTRAINTS:

- Damage Formula: Pure Tiny Strategy Game base-damage lookup adjusted by attacker HP, terrain stars, and luck roll.
- Deterministic Luck: Luck variation [0, luckMax] derived strictly from state.rngState; advance PRNG cursor.
- Counterattacks: Defenders counterattack if and only if they survive the initial strike and target is in range.
- Elimination: Units reaching 0 HP are scrubbed from state.units; emit UNIT_DESTROYED event.
- Non-mutating preview: previewCombat() must not alter state, invoke PRNG, or produce trace logs.

REQUIRED TESTS:

1. Unit: Tank attacking Infantry calculates base damage + terrain reductions matching spec sheet.
2. Unit: Long-range units (Artillery) inflict damage without receiving counterattacks.
3. Unit: Dead units are cleanly unmounted from state.units.
4. Invariant: previewCombat() executed 1,000 times on identical state generates identical output without side effects.
5. Replay: Combat resolution with an identical PRNG seed yields bit-for-bit identical final health values.

DEFINITION OF DONE:

- previewCombat returns accurate projected values matching actual median resolution.
- ATTACK_UNIT cleanly steps state, alters ammo/health, and records deterministic trace.
- All Slice 1-3 test suites pass.
```

### Slice 4: Capture Mechanics, HQ Victory & State Serialization

```markdown
PROMPT: Implement Tiny Strategy Engine Slice 4 (Capture, Win State & Serialization)

GOAL: Implement property capture lifecycles, HQ-based victory triggers, and lossless JSON serialization round-trips.

SCOPE / FILES TO TOUCH:

- src/core/capture.ts (step() handler for CAPTURE_PROPERTY)
- src/core/victory.ts (Win condition checks: HQ capture or total elimination)
- src/core/serialization.ts (serializeGameState, deserializeGameState, validation schema)
- tests/slice4_capture_victory.test.ts

HARD CONSTRAINTS:

- Capture mechanics: Decrement property.capturePoints by ceil(unit.hp / 10). If points <= 0, flip ownership and reset points to 20.
- Interruption: Moving off a property or unit destruction resets uncompleted capture progress to 20.
- Victory conditions: If an HQ property flips ownership, or an active player has no remaining units/production facilities, declare GAME_OVER.
- Lossless serialization: serializeGameState(state) -> JSON string -> deserializeGameState(json) must match original state hash.

REQUIRED TESTS:

1. Unit: 10 HP Mech captures city in exactly two turns (10 points + 10 points).
2. Unit: Capturing enemy HQ immediately flips state.winState.isGameOver = true.
3. Unit: Property capture points reset to 20 if the capturing unit is destroyed mid-process.
4. Round-Trip Serialization: Initial state -> 25 random actions -> Serialize -> Deserialize -> Compare hashState == original post-hash.
5. Matrix: Disallow any further command executions once state.winState.isGameOver is true.

DEFINITION OF DONE:

- Captures correctly alter property ownership and economy yields.
- Win state accurately locks game loop.
- Golden replay deserialization test passes with strict equality.
```

### Slice 5: Basic AI Turn Controller & CO Power Hook

```markdown
PROMPT: Implement Tiny Strategy Engine Slice 5 (AI Controller & CO Systems)

GOAL: Implement a pure, heuristic-driven AI command sequence generator and CO power gauge logic.

SCOPE / FILES TO TOUCH:

src/core/ai/heuristics.ts (Pure tactical evaluation: threat scores, capture priority)
src/core/ai/controller.ts (generateAICommands(state, playerId) -> Command[])
src/core/co.ts (CO energy accretion on damage taken/dealt, ACTIVATE_POWER handler)
tests/slice5_ai_co.test.ts

HARD CONSTRAINTS:

Pure AI: AI generates standard Command objects. It has zero privileged backdoors and must submit commands to step().
Zero async/timer logic in AI core: Operates as a pure batch function over GameState.
Rule compliance: All AI-generated commands must pass standard FSM guards without errors.
Deterministic behavior: AI runs with identical state inputs must output identical command queues.
CO Meters: Charge meters based on damage values; ACTIVATE_POWER executes as a standard traceable command.

REQUIRED TESTS:

Unit: AI prioritizes uncaptured HQs and cities within movement range over idle movement.
Unit: AI correctly commands damaged units to retreat or attack vulnerable targets.
Unit: Damage taken increments CO power meter according to fixed unit value ratios.
Determinism: AI generates the exact same sequence of commands over 50 runs on a static snapshot.
Invariant: Feeding AI-generated commands to step() produces zero rejected commands or crashes.

DEFINITION OF DONE:

generateAICommands() returns a verified, executable array of valid commands.
AI turn can be executed start-to-finish purely through the standard step() loop.
All game engine tests pass across Slices 1-5.
```

### Slice 6: iOS PWA Polish & Hardening

```markdown
PROMPT: Implement Tiny Strategy Engine Slice 6 (iOS PWA Shell & Production Hardening)

GOAL: Integrate the engine into an iOS Safari-optimized PWA shell with touch gestures, safe area support, and offline persistence.

SCOPE / FILES TO TOUCH:

- src/platform/viewport.css (Mobile safari viewport locks, touch-action, safe-area-insets)
- src/platform/touch.ts (Tap, double tap, drag-pan handling with >= 48px hit targets)
- src/platform/audio.ts (Web Audio context unlock on initial user gesture)
- src/platform/storage.ts (IndexedDB auto-save and trace log streaming)
- public/manifest.json & public/sw.js (Service worker offline caching)
- tests/slice6_pwa_smoke.test.ts

HARD CONSTRAINTS:

- Viewport lock: Prevent Safari elastic bounce, gesture pinch-to-zoom, and address bar jumping.
- Safe Area Handling: Respect env(safe-area-inset-top) and env(safe-area-inset-bottom) for iPhone home bar/island.
- Touch ergonomics: All interactive buttons must adhere to Apple Human Interface Guidelines (>= 44x44pt).
- Web Audio: Initialize muted/suspended AudioContext and resume on first user touch start.
- Offline-First: All application shells and assets load offline via Service Worker cache-first strategy.

REQUIRED TESTS:

1. E2E: Verify viewport meta settings prevent standard user scale / zoom behaviors.
2. E2E: Confirm audio context transitions to 'running' state upon primary screen tap.
3. E2E: Simulate offline mode; confirm page reloads and state resumes from IndexedDB seamlessly.
4. E2E: Verify touch coordinates map accurately to map grid tiles across various device pixel ratios.

DEFINITION OF DONE:

- App runs smoothly on iOS Safari with zero layout shifts or zoom anomalies.
- Offline reloads preserve the active game state via IndexedDB.
- Full automated test pyramid passes across all 6 slices.
```

## Section 4: Session Protocol (Token Conservation Strategy)

To minimize context churn and avoid LLM token exhaustion, adhere to this operational protocol for every programming session:

- Session Isolation: Open a brand-new Neon conversation for each individual slice. Do not reuse conversations across slices.
- Context Payload Minimization: Paste strictly the following materials into the prompt:
- Section 1 Contract Spec (Types and Signatures).
- The single, active Slice Prompt from Section 3.
- Only the source files explicitly designated in that slice's scope.
- The current state of the Status & Diff Log (Section 5).
- Defer Cosmetic Tweaks: Prohibit on-the-fly UI styling or styling changes during Slices 1 through 5. All interface, touch handling, and visual layout optimizations are isolated to Slice 6.
- Verification Gate Before Close: Neon must present a passing test execution log and a matching golden replay state hash before any slice is signed off as complete.

## Section 5: Status & Diff Log

Track slice execution state, code modifications, and golden replay validation hashes across development cycles.

| Slice                           | Status    | Date | Files Changed            | State Hash / Replay Verified | Notes / Contract Updates                                           |
| ------------------------------- | --------- | ---- | ------------------------ | ---------------------------- | ------------------------------------------------------------------ |
| Slice 0: Existing FSM PoC       | Completed | Date | poc/fsm.ts, poc/state.ts | HASH_POC_BASELINE_VERIFIED   | Baseline state machine and movement validation logic confirmed.    |
| Slice 1: Turn & Economy Loop    | Pending   | Date | None                     | Unverified                   | Awaiting implementation of income, fuel ticks, and trace logging.  |
| Slice 2: Movement & Pathfinding | Pending   | Date | None                     | Unverified                   | Awaiting pure Dijkstra pathfinder and terrain cost matrices.       |
| Slice 3: Combat Resolution      | Pending   | Date | None                     | Unverified                   | Awaiting preview math, counterattack flow, and PRNG luck system.   |
| Slice 4: Capture & Victory      | Pending   | Date | None                     | Unverified                   | Awaiting property flipping, HQ conquest, and serialization suites. |
| Slice 5: AI & CO Power Hook     | Pending   | Date | None                     | Unverified                   | Awaiting heuristic AI planner and CO power charge hooks.           |
| Slice 6: iOS PWA Hardening      | Pending   | Date | None                     | Unverified                   | Awaiting safe-area layouts, touch event maps, and offline worker.  |

## Appendix A: US Military Unit Roster & Standardized JSON Config

This appendix maps classic classic turn-based tactics archetypes 1-to-1 to primary US military units, bridging doctrinal operational gaps across infantry/anti-armor squads, field artillery, integrated air defense, combat aviation, and naval fleet assets. Below is the standardized config/units.json data structure ready for startup schema validation and runtime deepFreeze(). As established in Section 1, the 2D attacker-to-defender base damage tables remain isolated in config/damageMatrix.json.

### Unit Roster Summary Mapping Table

| Unit ID        | Real-World US Unit      | Tactical Role             | Move Type | Move | Cost   | Fuel | Ammo | Range | Carry | Vision |
| -------------- | ----------------------- | ------------------------- | --------- | ---- | ------ | ---- | ---- | ----- | ----- | ------ |
| rifleman       | US Army Rifle Squad     | Infantry                  | foot      | 3    | 1,000  | 99   | —    | 1-1   | 0     | 2      |
| javelin_team   | Javelin Anti-Armor Team | Mech                      | mech      | 2    | 3,000  | 70   | 3    | 1-1   | 0     | 2      |
| humvee         | HMMWV Scout             | Recon                     | tires     | 8    | 4,000  | 80   | —    | 1-1   | 0     | 5      |
| lmtv_supply    | LMTV Supply Truck       | APC / Supply Truck        | tires     | 6    | 5,000  | 70   | 0    | —     | 1     | 1      |
| bradley_ifv    | M2 Bradley IFV          | Light Tank / Transport    | treads    | 6    | 7,000  | 70   | 9    | 1-1   | 1     | 2      |
| abrams_m1a2    | M1A2 Abrams             | Tank / MBT                | treads    | 5    | 16,000 | 50   | 8    | 1-1   | 0     | 1      |
| abrams_sepv3   | M1A2 SEPv3 Heavy        | Heavy MBT / Md Tank       | treads    | 6    | 22,000 | 99   | 9    | 1-1   | 0     | 1      |
| paladin_m109   | M109A7 Paladin          | Artillery                 | treads    | 5    | 6,000  | 50   | 9    | 2-3   | 0     | 1      |
| himars         | M142 HIMARS             | Rocket Truck              | tires     | 5    | 15,000 | 50   | 6    | 3-5   | 0     | 1      |
| avenger_aa     | AN/TWQ-1 Avenger        | Anti-Air                  | treads    | 6    | 8,000  | 60   | 9    | 1-1   | 0     | 2      |
| patriot_sam    | MIM-104 Patriot         | Missiles                  | tires     | 4    | 12,000 | 50   | 6    | 3-5   | 0     | 5      |
| uh60_blackhawk | UH-60 Black Hawk        | T-Copter                  | air       | 6    | 5,000  | 99   | 0    | —     | 1     | 2      |
| v22_osprey     | MV-22 Osprey            | Heavy Tiltrotor Transport | air       | 7    | 9,000  | 85   | 0    | —     | 2     | 3      |
| ah64_apache    | AH-64 Apache            | Battle Copter             | air       | 6    | 9,000  | 99   | 6    | 1-1   | 0     | 3      |
| mq9_reaper     | MQ-9 Reaper Drone       | Recon / Strike UAV        | air       | 7    | 11,000 | 99   | 4    | 1-2   | 0     | 5      |
| a10_warthog    | A-10 Thunderbolt II     | Bomber / CAS              | air       | 7    | 22,000 | 99   | 9    | 1-1   | 0     | 2      |
| f15_eagle      | F-15C/EX Eagle          | Fighter                   | air       | 9    | 20,000 | 99   | 9    | 1-1   | 0     | 2      |
| f35_lightning  | F-35 Lightning II       | Stealth / Multirole       | air       | 8    | 25,000 | 90   | 6    | 1-1   | 0     | 4      |
| c130_hercules  | C-130J Hercules         | Tactical Airlift          | air       | 7    | 14,000 | 99   | 0    | —     | 2     | 3      |
| c5_galaxy      | C-5M Super Galaxy       | Strategic Airlift         | air       | 8    | 24,000 | 99   | 0    | —     | 2     | 2      |
| arleigh_burke  | Arleigh Burke Destroyer | Cruiser / Destroyer       | sea       | 6    | 18,000 | 99   | 9    | 1-1   | 2     | 3      |
| ticonderoga_cg | Ticonderoga / Zumwalt   | Battleship                | sea       | 5    | 28,000 | 99   | 9    | 2-6   | 0     | 2      |
| virginia_sub   | Virginia Submarine      | Submarine                 | sea       | 5    | 20,000 | 60   | 6    | 1-1   | 0     | 5      |
| lcu_lander     | LCU / LCAC Lander       | Lander                    | lander    | 6    | 12,000 | 99   | 0    | —     | 2     | 1      |

### Standardized `config/units.json`

```json
{
  "units": [
    {
      "id": "rifleman",
      "name": "US Army Rifle Squad",
      "tacticalRole": "Infantry",
      "domain": "ground",
      "moveType": "foot",
      "move": 3,
      "cost": 1000,
      "maxFuel": 99,
      "dailyFuelBurn": 0,
      "maxAmmo": -1,
      "range": [1, 1],
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": true,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "M4A1 Carbine / M249 SAW",
      "secondaryWeapon": null,
      "notes": "Primary capture unit; low survivability against vehicles."
    },
    {
      "id": "javelin_team",
      "name": "Javelin Anti-Armor Team",
      "tacticalRole": "Mech",
      "domain": "ground",
      "moveType": "mech",
      "move": 2,
      "cost": 3000,
      "maxFuel": 70,
      "dailyFuelBurn": 0,
      "maxAmmo": 3,
      "range": [1, 1],
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": true,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "FGM-148 Javelin",
      "secondaryWeapon": "M4A1 Carbine",
      "notes": "Anti-armor infantry; traverses mountains at 1 move cost."
    },
    {
      "id": "humvee",
      "name": "HMMWV Scout",
      "tacticalRole": "Recon",
      "domain": "ground",
      "moveType": "tires",
      "move": 8,
      "cost": 4000,
      "maxFuel": 80,
      "dailyFuelBurn": 0,
      "maxAmmo": -1,
      "range": [1, 1],
      "vision": 5,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "M2 .50 Cal HMG",
      "secondaryWeapon": null,
      "notes": "High-mobility reconnaissance vehicle with superior vision."
    },
    {
      "id": "lmtv_supply",
      "name": "LMTV Supply Truck",
      "tacticalRole": "APC",
      "domain": "ground",
      "moveType": "tires",
      "move": 6,
      "cost": 5000,
      "maxFuel": 70,
      "dailyFuelBurn": 0,
      "maxAmmo": 0,
      "range": null,
      "vision": 1,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": true,
      "carryCapacity": 1,
      "canCarry": ["foot", "mech"],
      "primaryWeapon": null,
      "secondaryWeapon": null,
      "notes": "Replenishes adjacent friendly fuel/ammo; transports 1 infantry or mech."
    },
    {
      "id": "bradley_ifv",
      "name": "M2 Bradley IFV",
      "tacticalRole": "Light Tank / Troop Transport",
      "domain": "ground",
      "moveType": "treads",
      "move": 6,
      "cost": 7000,
      "maxFuel": 70,
      "dailyFuelBurn": 0,
      "maxAmmo": 9,
      "range": [1, 1],
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 1,
      "canCarry": ["foot", "mech"],
      "primaryWeapon": "BGM-71 TOW Missile",
      "secondaryWeapon": "25mm M242 Bushmaster",
      "notes": "Hybrid light armor and combat transport carrying 1 infantry or mech."
    },
    {
      "id": "abrams_m1a2",
      "name": "M1A2 Abrams",
      "tacticalRole": "Tank",
      "domain": "ground",
      "moveType": "treads",
      "move": 5,
      "cost": 16000,
      "maxFuel": 50,
      "dailyFuelBurn": 0,
      "maxAmmo": 8,
      "range": [1, 1],
      "vision": 1,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "120mm M256 Smoothbore Gun",
      "secondaryWeapon": "7.62mm M240 / .50 Cal M2",
      "notes": "Standard main battle tank; superior direct fire firepower."
    },
    {
      "id": "abrams_sepv3",
      "name": "M1A2 SEPv3 Heavy",
      "tacticalRole": "Heavy MBT",
      "domain": "ground",
      "moveType": "treads",
      "move": 6,
      "cost": 22000,
      "maxFuel": 99,
      "dailyFuelBurn": 0,
      "maxAmmo": 9,
      "range": [1, 1],
      "vision": 1,
      "defenseModifier": 10,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "Enhanced 120mm M256A1 Gun",
      "secondaryWeapon": "CROWS LP .50 Cal",
      "notes": "Apex ground armored unit with enhanced survivability and mobility."
    },
    {
      "id": "paladin_m109",
      "name": "M109A7 Paladin",
      "tacticalRole": "Artillery",
      "domain": "ground",
      "moveType": "treads",
      "move": 5,
      "cost": 6000,
      "maxFuel": 50,
      "dailyFuelBurn": 0,
      "maxAmmo": 9,
      "range": [2, 3],
      "vision": 1,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "155mm M284 Howitzer",
      "secondaryWeapon": null,
      "notes": "Tactical indirect fire unit; unable to move and fire in the same turn."
    },
    {
      "id": "himars",
      "name": "M142 HIMARS",
      "tacticalRole": "Rockets",
      "domain": "ground",
      "moveType": "tires",
      "move": 5,
      "cost": 15000,
      "maxFuel": 50,
      "dailyFuelBurn": 0,
      "maxAmmo": 6,
      "range": [3, 5],
      "vision": 1,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "227mm M31 GMLRS Rocket Pod",
      "secondaryWeapon": null,
      "notes": "Long-range rocket artillery; high damage against armor and buildings."
    },
    {
      "id": "avenger_aa",
      "name": "AN/TWQ-1 Avenger / Linebacker",
      "tacticalRole": "Anti-Air",
      "domain": "ground",
      "moveType": "treads",
      "move": 6,
      "cost": 8000,
      "maxFuel": 60,
      "dailyFuelBurn": 0,
      "maxAmmo": 9,
      "range": [1, 1],
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "FIM-92 Stinger / 25mm Chain Gun",
      "secondaryWeapon": null,
      "notes": "Devastating against airborne targets and unarmored infantry squads."
    },
    {
      "id": "patriot_sam",
      "name": "MIM-104 Patriot",
      "tacticalRole": "Missiles",
      "domain": "ground",
      "moveType": "tires",
      "move": 4,
      "cost": 12000,
      "maxFuel": 50,
      "dailyFuelBurn": 0,
      "maxAmmo": 6,
      "range": [3, 5],
      "vision": 5,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "PAC-3 MSE Surface-to-Air Missile",
      "secondaryWeapon": null,
      "notes": "Long-range indirect anti-air missile battery; air targets only."
    },
    {
      "id": "uh60_blackhawk",
      "name": "UH-60 Black Hawk",
      "tacticalRole": "T-Copter",
      "domain": "air",
      "moveType": "air",
      "move": 6,
      "cost": 5000,
      "maxFuel": 99,
      "dailyFuelBurn": 2,
      "maxAmmo": 0,
      "range": null,
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 1,
      "canCarry": ["foot", "mech"],
      "primaryWeapon": null,
      "secondaryWeapon": null,
      "notes": "Aerial transport for infantry/mech across impassable terrain."
    },
    {
      "id": "v22_osprey",
      "name": "MV-22 Osprey",
      "tacticalRole": "Heavy Tiltrotor Transport",
      "domain": "air",
      "moveType": "air",
      "move": 7,
      "cost": 9000,
      "maxFuel": 85,
      "dailyFuelBurn": 3,
      "maxAmmo": 0,
      "range": null,
      "vision": 3,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 2,
      "canCarry": ["foot", "mech"],
      "primaryWeapon": null,
      "secondaryWeapon": null,
      "notes": "Rapid tiltrotor transport capable of carrying two infantry or mech squads."
    },
    {
      "id": "ah64_apache",
      "name": "AH-64 Apache",
      "tacticalRole": "Battle Copter",
      "domain": "air",
      "moveType": "air",
      "move": 6,
      "cost": 9000,
      "maxFuel": 99,
      "dailyFuelBurn": 2,
      "maxAmmo": 6,
      "range": [1, 1],
      "vision": 3,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "AGM-114 Hellfire Missiles",
      "secondaryWeapon": "30mm M230 Chain Gun",
      "notes": "Rotary close air support; high versatility against ground armor and infantry."
    },
    {
      "id": "mq9_reaper",
      "name": "MQ-9 Reaper Drone",
      "tacticalRole": "Recon/Strike UAV",
      "domain": "air",
      "moveType": "air",
      "move": 7,
      "cost": 11000,
      "maxFuel": 99,
      "dailyFuelBurn": 2,
      "maxAmmo": 4,
      "range": [1, 2],
      "vision": 5,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "AGM-114 Hellfire / GBU-12",
      "secondaryWeapon": null,
      "notes": "Unmanned reconnaissance and precision standoff strike platform."
    },
    {
      "id": "a10_warthog",
      "name": "A-10 Thunderbolt II",
      "tacticalRole": "Bomber",
      "domain": "air",
      "moveType": "air",
      "move": 7,
      "cost": 22000,
      "maxFuel": 99,
      "dailyFuelBurn": 5,
      "maxAmmo": 9,
      "range": [1, 1],
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "30mm GAU-8 Avenger Gatling Cannon",
      "secondaryWeapon": "AGM-65 Maverick / JDAM",
      "notes": "Dedicated ground attack jet; devastating against ground vehicles and naval units."
    },
    {
      "id": "f15_eagle",
      "name": "F-15C/EX Eagle",
      "tacticalRole": "Fighter",
      "domain": "air",
      "moveType": "air",
      "move": 9,
      "cost": 20000,
      "maxFuel": 99,
      "dailyFuelBurn": 5,
      "maxAmmo": 9,
      "range": [1, 1],
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "AIM-120D AMRAAM",
      "secondaryWeapon": "AIM-9X Sidewinder",
      "notes": "Air superiority interceptor; attacks airborne targets exclusively."
    },
    {
      "id": "f35_lightning",
      "name": "F-35 Lightning II",
      "tacticalRole": "Stealth Fighter / Multirole",
      "domain": "air",
      "moveType": "air",
      "move": 8,
      "cost": 25000,
      "maxFuel": 90,
      "dailyFuelBurn": 5,
      "maxAmmo": 6,
      "range": [1, 1],
      "vision": 4,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "Internal AIM-120D / GBU-31 JDAM",
      "secondaryWeapon": "25mm GAU-22/A Cannon",
      "notes": "5th-gen stealth multirole; activates stealth cloaking consuming 8 fuel/turn."
    },
    {
      "id": "c130_hercules",
      "name": "C-130J Hercules",
      "tacticalRole": "Tactical Airlift",
      "domain": "air",
      "moveType": "air",
      "move": 7,
      "cost": 14000,
      "maxFuel": 99,
      "dailyFuelBurn": 4,
      "maxAmmo": 0,
      "range": null,
      "vision": 3,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": true,
      "carryCapacity": 2,
      "canCarry": ["foot", "mech", "tires"],
      "primaryWeapon": null,
      "secondaryWeapon": null,
      "notes": "Airlifts up to 2 units (infantry, mech, or wheeled light vehicles); refuels adjacent allies."
    },
    {
      "id": "c5_galaxy",
      "name": "C-5M Super Galaxy",
      "tacticalRole": "Strategic Airlift",
      "domain": "air",
      "moveType": "air",
      "move": 8,
      "cost": 24000,
      "maxFuel": 99,
      "dailyFuelBurn": 6,
      "maxAmmo": 0,
      "range": null,
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 2,
      "canCarry": ["foot", "mech", "tires", "treads"],
      "primaryWeapon": null,
      "secondaryWeapon": null,
      "notes": "Heavy strategic transport capable of deploying MBTs directly across map sectors."
    },
    {
      "id": "arleigh_burke",
      "name": "Arleigh Burke-class Destroyer",
      "tacticalRole": "Cruiser",
      "domain": "sea",
      "moveType": "sea",
      "move": 6,
      "cost": 18000,
      "maxFuel": 99,
      "dailyFuelBurn": 1,
      "maxAmmo": 9,
      "range": [1, 1],
      "vision": 3,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 2,
      "canCarry": ["air_copter"],
      "primaryWeapon": "Mk 41 VLS (SM-2 / ASROC)",
      "secondaryWeapon": "5-inch / 62 cal Mk 45 Gun",
      "notes": "Escort destroyer; anti-air and anti-submarine specialist. Carries 2 copters."
    },
    {
      "id": "ticonderoga_cg",
      "name": "Ticonderoga-class / Zumwalt",
      "tacticalRole": "Battleship",
      "domain": "sea",
      "moveType": "sea",
      "move": 5,
      "cost": 28000,
      "maxFuel": 99,
      "dailyFuelBurn": 1,
      "maxAmmo": 9,
      "range": [2, 6],
      "vision": 2,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "Tomahawk Land Attack Missile / VLS",
      "secondaryWeapon": "Dual 5-inch Guns",
      "notes": "Heavy capital ship indirect fire bombardment platform."
    },
    {
      "id": "virginia_sub",
      "name": "Virginia-class Submarine",
      "tacticalRole": "Submarine",
      "domain": "sea",
      "moveType": "sea",
      "move": 5,
      "cost": 20000,
      "maxFuel": 60,
      "dailyFuelBurn": 1,
      "maxAmmo": 6,
      "range": [1, 1],
      "vision": 5,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 0,
      "canCarry": [],
      "primaryWeapon": "Mk 48 ADCAP Heavyweight Torpedo",
      "secondaryWeapon": "UGM-109 Tomahawk",
      "notes": "Submersible naval hunter; consumes 5 fuel/turn while submerged."
    },
    {
      "id": "lcu_lander",
      "name": "LCU / LCAC Lander",
      "tacticalRole": "Lander",
      "domain": "sea",
      "moveType": "lander",
      "move": 6,
      "cost": 12000,
      "maxFuel": 99,
      "dailyFuelBurn": 1,
      "maxAmmo": 0,
      "range": null,
      "vision": 1,
      "defenseModifier": 0,
      "canCapture": false,
      "canSupply": false,
      "carryCapacity": 2,
      "canCarry": ["foot", "mech", "tires", "treads"],
      "primaryWeapon": null,
      "secondaryWeapon": null,
      "notes": "Amphibious coastal transport for 2 ground units of any type."
    }
  ]
}
```

## Appendix B: Terrain & Movement Cost Matrix (`config/terrain.json`)

This single-source-of-truth configuration defines terrain defense stars, capturable/repair/resupply flags, property income, and movement costs across all 7 unit movement types (foot, mech, tires, treads, air, sea, lander), where null indicates impassable terrain. All pathfinding calculations (Slice 2) and combat terrain reduction calculations (Slice 3) ingest this schema exclusively.

### Terrain Summary Matrix

| Terrain ID | Stars | Foot | Mech | Tires | Treads | Air | Sea | Lander | Property Flags & Attributes                               |
| ---------- | ----- | ---- | ---- | ----- | ------ | --- | --- | ------ | --------------------------------------------------------- |
| plain      | 1     | 1    | 1    | 2     | 1      | 1   | —   | —      | Standard open ground                                      |
| forest     | 2     | 1    | 1    | 3     | 2      | 1   | —   | —      | Provides concealment in FoW                               |
| mountain   | 4     | 2    | 1    | —     | —      | 1   | —   | —      | +3 vision range for infantry/mech                         |
| road       | 0     | 1    | 1    | 1     | 1      | 1   | —   | —      | Optimal transit lane for wheeled vehicles                 |
| river      | 0     | 2    | 1    | —     | —      | 1   | —   | —      | Water hazard; infantry only                               |
| bridge     | 0     | 1    | 1    | 1     | 1      | 1   | —   | —      | River crossing point for vehicles                         |
| shoal      | 0     | 1    | 1    | 1     | 1      | 1   | —   | 1      | Amphibious landing zone for Landers                       |
| sea        | 0     | —    | —    | —     | —      | 1   | 1   | 1      | Open naval water tile                                     |
| reef       | 1     | —    | —    | —     | —      | 1   | 2   | 2      | Conceals naval vessels in FoW                             |
| city       | 3     | 1    | 1    | 1     | 1      | 1   | —   | —      | Capturable; 1,000 funds; ground repair/resupply           |
| factory    | 3     | 1    | 1    | 1     | 1      | 1   | —   | —      | Capturable; 1,000 funds; produces & repairs ground        |
| airport    | 3     | 1    | 1    | 1     | 1      | 1   | —   | —      | Capturable; 1,000 funds; produces & repairs air           |
| port       | 3     | 1    | 1    | 1     | 1      | 1   | 1   | 1      | Capturable; 1,000 funds; produces & repairs sea           |
| hq         | 4     | 1    | 1    | 1     | 1      | 1   | —   | —      | Capturable (triggers victory); 1,000 funds; ground repair |
| silo       | 3     | 1    | 1    | 1     | 1      | 1   | —   | —      | Single-use missile silo; 3-damage AoE strike              |

### Standardized `config/terrain.json`

```json
{
  "terrain": {
    "plain": {
      "defenseStars": 1,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 2,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": false
    },
    "forest": {
      "defenseStars": 2,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 3,
        "treads": 2,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": false,
      "hidesUnitsInFoW": true
    },
    "mountain": {
      "defenseStars": 4,
      "moveCosts": {
        "foot": 2,
        "mech": 1,
        "tires": null,
        "treads": null,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": false,
      "visionBonus": 3
    },
    "road": {
      "defenseStars": 0,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": false
    },
    "river": {
      "defenseStars": 0,
      "moveCosts": {
        "foot": 2,
        "mech": 1,
        "tires": null,
        "treads": null,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": false
    },
    "bridge": {
      "defenseStars": 0,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": false
    },
    "shoal": {
      "defenseStars": 0,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": 1
      },
      "isProperty": false
    },
    "sea": {
      "defenseStars": 0,
      "moveCosts": {
        "foot": null,
        "mech": null,
        "tires": null,
        "treads": null,
        "air": 1,
        "sea": 1,
        "lander": 1
      },
      "isProperty": false
    },
    "reef": {
      "defenseStars": 1,
      "moveCosts": {
        "foot": null,
        "mech": null,
        "tires": null,
        "treads": null,
        "air": 1,
        "sea": 2,
        "lander": 2
      },
      "isProperty": false,
      "hidesUnitsInFoW": true
    },
    "city": {
      "defenseStars": 3,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": true,
      "capturable": true,
      "income": 1000,
      "repairs": ["ground"],
      "resupplies": ["ground"],
      "produces": []
    },
    "factory": {
      "defenseStars": 3,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": true,
      "capturable": true,
      "income": 1000,
      "repairs": ["ground"],
      "resupplies": ["ground"],
      "produces": ["ground"]
    },
    "airport": {
      "defenseStars": 3,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": true,
      "capturable": true,
      "income": 1000,
      "repairs": ["air"],
      "resupplies": ["air"],
      "produces": ["air"]
    },
    "port": {
      "defenseStars": 3,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": 1,
        "lander": 1
      },
      "isProperty": true,
      "capturable": true,
      "income": 1000,
      "repairs": ["sea"],
      "resupplies": ["sea"],
      "produces": ["sea"]
    },
    "hq": {
      "defenseStars": 4,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": true,
      "capturable": true,
      "isHQ": true,
      "income": 1000,
      "repairs": ["ground"],
      "resupplies": ["ground"],
      "produces": []
    },
    "silo": {
      "defenseStars": 3,
      "moveCosts": {
        "foot": 1,
        "mech": 1,
        "tires": 1,
        "treads": 1,
        "air": 1,
        "sea": null,
        "lander": null
      },
      "isProperty": false,
      "isSilo": true
    }
  }
}
```

## Appendix C: Base Damage Matrix (`config/damageMatrix.json`)

The config/damageMatrix.json file defines the 2D attackerId -> defenderId -> baseDamage lookup table. Attacker units omit keys or specify null when unable to attack a target class. Primary weapons draw from finite ammo reserves (maxAmmo > 0), while secondary weapons operate with unlimited ammo (or serve as automatic fallbacks when main armament is exhausted). In compliance with the determinism invariant, configHash combines the canonical serialized forms of units.json, terrain.json, and damageMatrix.json.

### Standardized `config/damageMatrix.json`

```json
{
  "damageMatrix": {
    "rifleman": {
      "rifleman": 55,
      "javelin_team": 45,
      "humvee": 12,
      "lmtv_supply": 14,
      "bradley_ifv": 10,
      "abrams_m1a2": 5,
      "abrams_sepv3": 1,
      "paladin_m109": 15,
      "himars": 25,
      "avenger_aa": 5,
      "patriot_sam": 25,
      "uh60_blackhawk": 7,
      "v22_osprey": 7,
      "ah64_apache": 7,
      "mq9_reaper": 5
    },
    "javelin_team": {
      "rifleman": 65,
      "javelin_team": 55,
      "humvee": 85,
      "lmtv_supply": 75,
      "bradley_ifv": 65,
      "abrams_m1a2": 55,
      "abrams_sepv3": 20,
      "paladin_m109": 70,
      "himars": 85,
      "avenger_aa": 65,
      "patriot_sam": 85,
      "uh60_blackhawk": 9,
      "v22_osprey": 9,
      "ah64_apache": 9,
      "mq9_reaper": 7
    },
    "humvee": {
      "rifleman": 70,
      "javelin_team": 65,
      "humvee": 35,
      "lmtv_supply": 45,
      "bradley_ifv": 20,
      "abrams_m1a2": 6,
      "abrams_sepv3": 1,
      "paladin_m109": 45,
      "himars": 55,
      "avenger_aa": 10,
      "patriot_sam": 55,
      "uh60_blackhawk": 12,
      "v22_osprey": 12,
      "ah64_apache": 10,
      "mq9_reaper": 10
    },
    "bradley_ifv": {
      "rifleman": 75,
      "javelin_team": 70,
      "humvee": 80,
      "lmtv_supply": 70,
      "bradley_ifv": 55,
      "abrams_m1a2": 45,
      "abrams_sepv3": 20,
      "paladin_m109": 65,
      "himars": 75,
      "avenger_aa": 55,
      "patriot_sam": 75,
      "uh60_blackhawk": 15,
      "v22_osprey": 15,
      "ah64_apache": 12,
      "mq9_reaper": 15
    },
    "abrams_m1a2": {
      "rifleman": 75,
      "javelin_team": 70,
      "humvee": 85,
      "lmtv_supply": 75,
      "bradley_ifv": 70,
      "abrams_m1a2": 55,
      "abrams_sepv3": 25,
      "paladin_m109": 70,
      "himars": 85,
      "avenger_aa": 70,
      "patriot_sam": 85,
      "arleigh_burke": 5,
      "ticonderoga_cg": 1,
      "virginia_sub": 1,
      "lcu_lander": 10
    },
    "abrams_sepv3": {
      "rifleman": 105,
      "javelin_team": 95,
      "humvee": 105,
      "lmtv_supply": 105,
      "bradley_ifv": 95,
      "abrams_m1a2": 85,
      "abrams_sepv3": 55,
      "paladin_m109": 90,
      "himars": 105,
      "avenger_aa": 90,
      "patriot_sam": 105,
      "arleigh_burke": 10,
      "ticonderoga_cg": 5,
      "virginia_sub": 5,
      "lcu_lander": 22
    },
    "paladin_m109": {
      "rifleman": 90,
      "javelin_team": 85,
      "humvee": 80,
      "lmtv_supply": 70,
      "bradley_ifv": 65,
      "abrams_m1a2": 60,
      "abrams_sepv3": 25,
      "paladin_m109": 65,
      "himars": 75,
      "avenger_aa": 65,
      "patriot_sam": 75,
      "arleigh_burke": 45,
      "ticonderoga_cg": 40,
      "virginia_sub": 40,
      "lcu_lander": 55
    },
    "himars": {
      "rifleman": 95,
      "javelin_team": 90,
      "humvee": 90,
      "lmtv_supply": 80,
      "bradley_ifv": 85,
      "abrams_m1a2": 80,
      "abrams_sepv3": 35,
      "paladin_m109": 75,
      "himars": 85,
      "avenger_aa": 75,
      "patriot_sam": 85,
      "arleigh_burke": 55,
      "ticonderoga_cg": 50,
      "virginia_sub": 50,
      "lcu_lander": 60
    },
    "avenger_aa": {
      "rifleman": 105,
      "javelin_team": 105,
      "humvee": 60,
      "lmtv_supply": 50,
      "bradley_ifv": 40,
      "abrams_m1a2": 15,
      "abrams_sepv3": 5,
      "paladin_m109": 50,
      "himars": 55,
      "avenger_aa": 45,
      "patriot_sam": 55,
      "uh60_blackhawk": 120,
      "v22_osprey": 120,
      "ah64_apache": 120,
      "mq9_reaper": 105,
      "a10_warthog": 75,
      "f15_eagle": 65,
      "f35_lightning": 55,
      "c130_hercules": 85,
      "c5_galaxy": 75
    },
    "patriot_sam": {
      "uh60_blackhawk": 120,
      "v22_osprey": 120,
      "ah64_apache": 120,
      "mq9_reaper": 110,
      "a10_warthog": 100,
      "f15_eagle": 100,
      "f35_lightning": 85,
      "c130_hercules": 110,
      "c5_galaxy": 100
    },
    "ah64_apache": {
      "rifleman": 75,
      "javelin_team": 75,
      "humvee": 55,
      "lmtv_supply": 60,
      "bradley_ifv": 60,
      "abrams_m1a2": 55,
      "abrams_sepv3": 25,
      "paladin_m109": 65,
      "himars": 65,
      "avenger_aa": 25,
      "patriot_sam": 65,
      "uh60_blackhawk": 65,
      "v22_osprey": 65,
      "ah64_apache": 65,
      "mq9_reaper": 65,
      "arleigh_burke": 25,
      "ticonderoga_cg": 25,
      "virginia_sub": 25,
      "lcu_lander": 25
    },
    "mq9_reaper": {
      "rifleman": 80,
      "javelin_team": 80,
      "humvee": 65,
      "lmtv_supply": 65,
      "bradley_ifv": 60,
      "abrams_m1a2": 60,
      "abrams_sepv3": 30,
      "paladin_m109": 70,
      "himars": 70,
      "avenger_aa": 35,
      "patriot_sam": 70,
      "arleigh_burke": 35,
      "ticonderoga_cg": 30,
      "virginia_sub": 30,
      "lcu_lander": 40
    },
    "a10_warthog": {
      "rifleman": 110,
      "javelin_team": 110,
      "humvee": 105,
      "lmtv_supply": 105,
      "bradley_ifv": 105,
      "abrams_m1a2": 105,
      "abrams_sepv3": 75,
      "paladin_m109": 105,
      "himars": 105,
      "avenger_aa": 40,
      "patriot_sam": 105,
      "arleigh_burke": 65,
      "ticonderoga_cg": 75,
      "virginia_sub": 75,
      "lcu_lander": 95
    },
    "f15_eagle": {
      "uh60_blackhawk": 100,
      "v22_osprey": 100,
      "ah64_apache": 100,
      "mq9_reaper": 95,
      "a10_warthog": 100,
      "f15_eagle": 55,
      "f35_lightning": 45,
      "c130_hercules": 100,
      "c5_galaxy": 100
    },
    "f35_lightning": {
      "rifleman": 85,
      "javelin_team": 85,
      "humvee": 75,
      "lmtv_supply": 75,
      "bradley_ifv": 75,
      "abrams_m1a2": 70,
      "abrams_sepv3": 45,
      "paladin_m109": 75,
      "himars": 75,
      "avenger_aa": 35,
      "patriot_sam": 75,
      "uh60_blackhawk": 95,
      "v22_osprey": 95,
      "ah64_apache": 95,
      "mq9_reaper": 90,
      "a10_warthog": 90,
      "f15_eagle": 65,
      "f35_lightning": 55,
      "c130_hercules": 95,
      "c5_galaxy": 95,
      "arleigh_burke": 45,
      "ticonderoga_cg": 50,
      "virginia_sub": 50,
      "lcu_lander": 70
    },
    "arleigh_burke": {
      "uh60_blackhawk": 115,
      "v22_osprey": 115,
      "ah64_apache": 115,
      "mq9_reaper": 105,
      "a10_warthog": 85,
      "f15_eagle": 55,
      "f35_lightning": 45,
      "c130_hercules": 105,
      "c5_galaxy": 105,
      "virginia_sub": 90
    },
    "ticonderoga_cg": {
      "rifleman": 95,
      "javelin_team": 90,
      "humvee": 90,
      "lmtv_supply": 80,
      "bradley_ifv": 85,
      "abrams_m1a2": 85,
      "abrams_sepv3": 40,
      "paladin_m109": 80,
      "himars": 85,
      "avenger_aa": 85,
      "patriot_sam": 85,
      "arleigh_burke": 95,
      "ticonderoga_cg": 50,
      "virginia_sub": 85,
      "lcu_lander": 95
    },
    "virginia_sub": {
      "arleigh_burke": 25,
      "ticonderoga_cg": 55,
      "virginia_sub": 55,
      "lcu_lander": 95
    }
  }
}
```
