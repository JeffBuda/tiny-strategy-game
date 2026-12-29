import type { MoveClass, TerrainKind, UnitDomain, UnitKind } from './battle.types';

export interface TerrainSpec {
  readonly id: TerrainKind;
  readonly label: string;
  readonly defense: number;
  readonly capturable: boolean;
  readonly moveCost: Readonly<Record<MoveClass, number | null>>;
}

export interface UnitSpec {
  readonly id: UnitKind;
  readonly label: string;
  readonly domain: UnitDomain;
  readonly moveClass: MoveClass;
  readonly moveRange: number;
  readonly minRange: number;
  readonly maxRange: number;
  readonly canMoveAndFire: boolean;
  readonly maxFuel: number;
  readonly dailyFuelBurn: number;
  readonly maxAmmo: number;
  readonly canCapture: boolean;
  readonly canDive: boolean;
  readonly cost: number;
}

export const TERRAIN_SPECS: Readonly<Record<TerrainKind, TerrainSpec>> = {
  plains: {
    id: 'plains',
    label: 'Plains',
    defense: 1,
    capturable: false,
    moveCost: { foot: 1, tread: 1, ship: null, air: 1 },
  },
  forest: {
    id: 'forest',
    label: 'Forest',
    defense: 2,
    capturable: false,
    moveCost: { foot: 1, tread: 2, ship: null, air: 1 },
  },
  mountain: {
    id: 'mountain',
    label: 'Mountain',
    defense: 4,
    capturable: false,
    moveCost: { foot: 2, tread: null, ship: null, air: 1 },
  },
  road_h: {
    id: 'road_h',
    label: 'Road',
    defense: 0,
    capturable: false,
    moveCost: { foot: 1, tread: 1, ship: null, air: 1 },
  },
  road_v: {
    id: 'road_v',
    label: 'Road',
    defense: 0,
    capturable: false,
    moveCost: { foot: 1, tread: 1, ship: null, air: 1 },
  },
  bridge_h: {
    id: 'bridge_h',
    label: 'Bridge',
    defense: 0,
    capturable: false,
    moveCost: { foot: 1, tread: 1, ship: null, air: 1 },
  },
  sea: {
    id: 'sea',
    label: 'Ocean',
    defense: 0,
    capturable: false,
    moveCost: { foot: null, tread: null, ship: 1, air: 1 },
  },
  shoal: {
    id: 'shoal',
    label: 'Shoal',
    defense: 0,
    capturable: false,
    moveCost: { foot: 1, tread: 1, ship: 1, air: 1 },
  },
  city: {
    id: 'city',
    label: 'City',
    defense: 3,
    capturable: true,
    moveCost: { foot: 1, tread: 1, ship: null, air: 1 },
  },
  hq: {
    id: 'hq',
    label: 'HQ',
    defense: 4,
    capturable: true,
    moveCost: { foot: 1, tread: 1, ship: null, air: 1 },
  },
};

export const UNIT_SPECS: Readonly<Record<UnitKind, UnitSpec>> = {
  infantry: {
    id: 'infantry',
    label: 'Infantry',
    domain: 'ground',
    moveClass: 'foot',
    moveRange: 3,
    minRange: 1,
    maxRange: 1,
    canMoveAndFire: true,
    maxFuel: 99,
    dailyFuelBurn: 0,
    maxAmmo: 99,
    canCapture: true,
    canDive: false,
    cost: 1000,
  },
  tank: {
    id: 'tank',
    label: 'Med Tank',
    domain: 'ground',
    moveClass: 'tread',
    moveRange: 5,
    minRange: 1,
    maxRange: 1,
    canMoveAndFire: true,
    maxFuel: 50,
    dailyFuelBurn: 0,
    maxAmmo: 8,
    canCapture: false,
    canDive: false,
    cost: 16000,
  },
  artillery: {
    id: 'artillery',
    label: 'Artillery',
    domain: 'ground',
    moveClass: 'tread',
    moveRange: 5,
    minRange: 2,
    maxRange: 3,
    canMoveAndFire: false,
    maxFuel: 50,
    dailyFuelBurn: 0,
    maxAmmo: 9,
    canCapture: false,
    canDive: false,
    cost: 6000,
  },
  battleship: {
    id: 'battleship',
    label: 'Battleship',
    domain: 'water',
    moveClass: 'ship',
    moveRange: 5,
    minRange: 2,
    maxRange: 5,
    canMoveAndFire: false,
    maxFuel: 99,
    dailyFuelBurn: 1,
    maxAmmo: 9,
    canCapture: false,
    canDive: false,
    cost: 28000,
  },
  submarine: {
    id: 'submarine',
    label: 'Submarine',
    domain: 'water',
    moveClass: 'ship',
    moveRange: 5,
    minRange: 1,
    maxRange: 1,
    canMoveAndFire: true,
    maxFuel: 60,
    dailyFuelBurn: 1,
    maxAmmo: 6,
    canCapture: false,
    canDive: true,
    cost: 20000,
  },
  lander: {
    id: 'lander',
    label: 'Lander',
    domain: 'water',
    moveClass: 'ship',
    moveRange: 6,
    minRange: 0,
    maxRange: 0,
    canMoveAndFire: false,
    maxFuel: 99,
    dailyFuelBurn: 1,
    maxAmmo: 0,
    canCapture: false,
    canDive: false,
    cost: 12000,
  },
  copter: {
    id: 'copter',
    label: 'B-Copter',
    domain: 'air',
    moveClass: 'air',
    moveRange: 6,
    minRange: 1,
    maxRange: 1,
    canMoveAndFire: true,
    maxFuel: 99,
    dailyFuelBurn: 2,
    maxAmmo: 6,
    canCapture: false,
    canDive: false,
    cost: 9000,
  },
  fighter: {
    id: 'fighter',
    label: 'Fighter',
    domain: 'air',
    moveClass: 'air',
    moveRange: 9,
    minRange: 1,
    maxRange: 1,
    canMoveAndFire: true,
    maxFuel: 99,
    dailyFuelBurn: 5,
    maxAmmo: 9,
    canCapture: false,
    canDive: false,
    cost: 20000,
  },
  bomber: {
    id: 'bomber',
    label: 'Bomber',
    domain: 'air',
    moveClass: 'air',
    moveRange: 7,
    minRange: 1,
    maxRange: 1,
    canMoveAndFire: true,
    maxFuel: 99,
    dailyFuelBurn: 5,
    maxAmmo: 9,
    canCapture: false,
    canDive: false,
    cost: 22000,
  },
};

/** Base tactical damage matrix: BASE_DAMAGE[attacker][defender] (0 = cannot target). */
export const BASE_DAMAGE: Readonly<Record<UnitKind, Readonly<Record<UnitKind, number>>>> = {
  infantry: {
    infantry: 55,
    tank: 5,
    artillery: 15,
    battleship: 0,
    submarine: 0,
    lander: 0,
    copter: 7,
    fighter: 0,
    bomber: 0,
  },
  tank: {
    infantry: 105,
    tank: 55,
    artillery: 105,
    battleship: 10,
    submarine: 10,
    lander: 35,
    copter: 12,
    fighter: 0,
    bomber: 0,
  },
  artillery: {
    infantry: 90,
    tank: 45,
    artillery: 75,
    battleship: 40,
    submarine: 60,
    lander: 55,
    copter: 0,
    fighter: 0,
    bomber: 0,
  },
  battleship: {
    infantry: 95,
    tank: 55,
    artillery: 80,
    battleship: 50,
    submarine: 95,
    lander: 95,
    copter: 0,
    fighter: 0,
    bomber: 0,
  },
  submarine: {
    infantry: 0,
    tank: 0,
    artillery: 0,
    battleship: 55,
    submarine: 55,
    lander: 95,
    copter: 0,
    fighter: 0,
    bomber: 0,
  },
  lander: {
    infantry: 0,
    tank: 0,
    artillery: 0,
    battleship: 0,
    submarine: 0,
    lander: 0,
    copter: 0,
    fighter: 0,
    bomber: 0,
  },
  copter: {
    infantry: 75,
    tank: 25,
    artillery: 65,
    battleship: 25,
    submarine: 25,
    lander: 25,
    copter: 65,
    fighter: 0,
    bomber: 0,
  },
  fighter: {
    infantry: 0,
    tank: 0,
    artillery: 0,
    battleship: 0,
    submarine: 0,
    lander: 0,
    copter: 100,
    fighter: 55,
    bomber: 100,
  },
  bomber: {
    infantry: 110,
    tank: 95,
    artillery: 105,
    battleship: 75,
    submarine: 95,
    lander: 95,
    copter: 0,
    fighter: 0,
    bomber: 0,
  },
};

export const CAPTURE_POINTS_MAX = 20;
export const CITY_INCOME = 1000;
export const CO_POWER_THRESHOLD = 100;
export const CO_POWER_ATTACK_BONUS = 1.25;
export const CO_POWER_DEFENSE_BONUS = 1.1;
export const LOW_FUEL_RATIO = 0.25;
export const LOW_AMMO_THRESHOLD = 2;
