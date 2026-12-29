import { drawCockpitGlass, drawMuzzleFlash, drawTreads, drawWheels } from './parts.ts';
import { PixelGrid } from './pixel-grid.ts';

export type GroundUnitId =
  | 'infantry_squad'
  | 'anti_armor_squad'
  | 'scout_car'
  | 'supply_truck'
  | 'ifv'
  | 'main_battle_tank'
  | 'heavy_tank'
  | 'sp_artillery'
  | 'rocket_artillery'
  | 'mobile_aa'
  | 'sam_battery';

export type GroundAnimState = 'idle' | 'move' | 'attack';

function bobOffset(state: GroundAnimState, frame: number): number {
  return (state === 'idle' && frame === 1) || (state === 'move' && (frame === 1 || frame === 3))
    ? -1
    : 0;
}

function makeInfantrySquad(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = bobOffset(state, frame);
  const stride = state === 'move' ? (frame === 0 ? -2 : frame === 2 ? 2 : 0) : 0;
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;

  const py = 13 + bob;
  g.rect(6 + recoil, py, 5, 9, '2');
  g.vline(6 + recoil, py, 7, '1');
  g.hline(6 + recoil, py, 4, '1');
  g.vline(10 + recoil, py + 2, 7, '3');
  g.hline(7 + recoil, py + 8, 4, '4');

  const leftLegX = 11 - stride;
  const rightLegX = 17 + stride;
  g.rect(leftLegX, 23, 4, 4, '3');
  g.rect(rightLegX, 23, 4, 4, '4');
  g.rect(leftLegX, 27, 5, 3, 'D');
  g.hline(leftLegX, 27, 3, 'M');
  g.rect(rightLegX, 27, 5, 3, 'X');
  g.hline(rightLegX, 29, 5, 'K');

  const ty = 14 + bob;
  g.rect(10 + recoil, ty, 10, 9, '2');
  g.hline(10 + recoil, ty, 8, '1');
  g.vline(10 + recoil, ty, 7, '1');
  g.rect(16 + recoil, ty + 3, 4, 6, '3');
  g.hline(12 + recoil, ty + 8, 8, '4');
  g.hline(11 + recoil, ty + 6, 9, 'X');
  g.px(14 + recoil, ty + 6, 'Y');

  const hy = 5 + bob;
  g.rect(11 + recoil, hy + 5, 9, 5, 'H');
  g.rect(17 + recoil, hy + 7, 3, 3, 'h');
  g.px(18 + recoil, hy + 6, 'K');
  g.poly(
    [
      [8 + recoil, hy + 5],
      [10 + recoil, hy],
      [18 + recoil, hy],
      [22 + recoil, hy + 4],
      [21 + recoil, hy + 6],
      [9 + recoil, hy + 6],
    ],
    '2'
  );
  g.hline(10 + recoil, hy, 7, '1');
  g.hline(9 + recoil, hy + 1, 9, '1');
  g.rect(11 + recoil, hy + 1, 3, 2, 'W');
  g.hline(13 + recoil, hy + 5, 8, '3');
  g.hline(16 + recoil, hy + 5, 5, '4');

  const ry = 17 + bob;
  g.rect(14 + recoil, ry, 13, 3, 'D');
  g.hline(14 + recoil, ry, 12, 'M');
  g.hline(15 + recoil, ry, 5, 'L');
  g.rect(14 + recoil, ry + 2, 5, 2, 'T');
  g.rect(25 + recoil, ry, 2, 2, 'X');

  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, 28, ry + 1, frame);
  return g.toRows();
}

function makeAntiArmorSquad(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = bobOffset(state, frame);
  const stride = state === 'move' ? (frame === 0 ? -1 : frame === 2 ? 1 : 0) : 0;
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;

  // Heavy boots & armored leg guards
  g.rect(9 - stride, 23, 5, 4, '3');
  g.rect(17 + stride, 23, 5, 4, '4');
  g.rect(9 - stride, 27, 6, 3, 'D');
  g.rect(17 + stride, 27, 6, 3, 'X');

  // Heavy ballistic vest & pack
  const ty = 13 + bob;
  g.rect(7 + recoil, ty, 14, 10, '2');
  g.hline(7 + recoil, ty, 10, '1');
  g.vline(7 + recoil, ty, 8, '1');
  g.rect(16 + recoil, ty + 4, 5, 6, '3');
  g.hline(12 + recoil, ty + 9, 9, '4');

  // Visored helmet & face
  const hy = 5 + bob;
  g.rect(10 + recoil, hy + 5, 9, 4, 'H');
  g.rect(16 + recoil, hy + 6, 3, 3, 'h');
  g.rect(8 + recoil, hy, 13, 6, '2');
  g.hline(8 + recoil, hy, 9, '1');
  g.rect(9 + recoil, hy + 1, 3, 2, 'W');
  g.hline(14 + recoil, hy + 5, 7, '3');

  // Iconic shoulder-mounted Javelin CLU launcher tube
  const ly = 10 + bob;
  g.rect(5 + recoil, ly, 21, 5, 'M');
  g.hline(5 + recoil, ly, 16, 'L');
  g.rect(6 + recoil, ly, 5, 2, 'W');
  g.hline(7 + recoil, ly + 4, 19, 'D');
  g.rect(24 + recoil, ly - 1, 3, 7, 'D');
  g.vline(24 + recoil, ly, 5, 'L');
  g.rect(14 + recoil, ly + 4, 5, 3, 'X');

  g.outline('K');
  if (state === 'attack') {
    drawMuzzleFlash(g, 29, ly + 2, frame);
    g.px(3, ly + 2, 'O');
    g.px(2, ly + 2, 'Y');
  }
  return g.toRows();
}

function makeScoutCar(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = bobOffset(state, frame);
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;

  // Boxy slanted-hood HMMWV body
  const hy = 12 + bob;
  g.poly(
    [
      [3, hy + 11],
      [3, hy + 2],
      [16, hy + 2],
      [19, hy + 5],
      [27, hy + 6],
      [28, hy + 11],
    ],
    '2'
  );
  g.hline(4, hy + 2, 12, '1');
  g.hline(4, hy + 3, 12, '1');
  g.rect(5, hy + 3, 4, 2, 'W');
  g.hline(10, hy + 9, 17, '3');
  g.hline(12, hy + 10, 15, '4');
  drawCockpitGlass(g, 14, hy + 4, 5, 4);

  // Roof gun turret + .50 cal HMG
  g.rect(9 + recoil, hy - 2, 6, 4, '3');
  g.hline(9 + recoil, hy - 2, 4, '1');
  g.rect(15 + recoil, hy - 2, 11, 2, 'D');
  g.hline(15 + recoil, hy - 2, 8, 'L');

  // Heavy military tires
  drawWheels(g, [8, 22], 24, state === 'move' ? frame : 0);
  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, 28, hy - 1, frame);
  return g.toRows();
}

function makeSupplyTruck(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = bobOffset(state, frame);
  const by = 10 + bob;

  // Rear covered LMTV cargo canopy
  g.rect(3, by, 16, 13, '2');
  g.hline(3, by, 14, '1');
  g.hline(3, by + 1, 13, '1');
  g.rect(5, by + 1, 4, 2, 'W');
  g.rect(3, by + 9, 16, 4, '3');
  g.hline(6, by + 12, 13, '4');
  g.vline(8, by + 2, 9, '3');
  g.vline(13, by + 2, 9, '3');
  // Supply cross emblem
  g.rect(9, by + 4, 4, 4, 'S');
  g.hline(9, by + 5, 4, 'W');

  // Flat cab-over truck front (East)
  g.rect(19, by + 2, 9, 11, '2');
  g.hline(19, by + 2, 7, '1');
  g.rect(22, by + 9, 6, 4, '3');
  g.hline(22, by + 12, 6, '4');
  drawCockpitGlass(g, 22, by + 4, 5, 4);

  // 3 heavy axles (6x6)
  drawWheels(g, [7, 15, 24], 24, state === 'move' ? frame : 0);
  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, 29, by + 6, frame);
  return g.toRows();
}

function makeIfv(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = bobOffset(state, frame);
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;

  drawTreads(g, 4, 22, 5, state === 'move' ? frame : 0);

  // Tall armored Bradley hull
  const hy = 13 + bob;
  g.poly(
    [
      [3, hy + 9],
      [4, hy + 2],
      [22, hy + 2],
      [27, hy + 6],
      [26, hy + 9],
    ],
    '2'
  );
  g.hline(5, hy + 2, 15, '1');
  g.hline(4, hy + 3, 15, '1');
  g.rect(6, hy + 3, 3, 2, 'W');
  g.hline(10, hy + 7, 16, '3');
  g.hline(12, hy + 8, 14, '4');
  g.rect(5, hy + 5, 5, 2, 'D');

  // Blocky turret + TOW launcher box + 25mm Bushmaster
  const ty = 7 + bob;
  g.rect(9 + recoil, ty, 11, 7, '2');
  g.hline(9 + recoil, ty, 8, '1');
  g.rect(10 + recoil, ty + 1, 3, 2, 'W');
  g.rect(15 + recoil, ty + 4, 5, 3, '3');
  g.rect(7 + recoil, ty + 1, 4, 4, 'D');
  g.hline(7 + recoil, ty + 1, 3, 'L');
  g.rect(20 + recoil, ty + 2, 8, 2, 'M');
  g.hline(20 + recoil, ty + 2, 6, 'L');

  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, 29, ty + 3, frame);
  return g.toRows();
}

function makeMainBattleTank(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bounceY = bobOffset(state, frame);
  const recoilX = state === 'attack' && frame === 1 ? -2 : 0;

  drawTreads(g, 4, 22, 5, state === 'move' ? frame : 0);

  const hy = 15 + bounceY;
  g.poly(
    [
      [3, hy + 7],
      [5, hy + 1],
      [23, hy + 1],
      [27, hy + 5],
      [26, hy + 8],
      [4, hy + 8],
    ],
    '2'
  );
  g.hline(5, hy + 1, 14, '1');
  g.hline(4, hy + 2, 16, '1');
  g.hline(6, hy + 6, 20, '3');
  g.hline(8, hy + 7, 18, '4');
  g.rect(5, hy + 5, 20, 3, '3');
  g.hline(5, hy + 5, 16, '2');
  for (const sx of [10, 15, 20]) g.vline(sx, hy + 5, 3, '4');
  g.px(25, hy + 4, 'Y');

  const ty = 7 + bounceY;
  const tx = 7 + recoilX;
  g.rect(tx + 11, ty + 4, 10, 3, 'M');
  g.hline(tx + 11, ty + 4, 10, 'L');
  g.hline(tx + 12, ty + 4, 5, 'W');
  g.hline(tx + 11, ty + 6, 10, 'D');
  g.rect(tx + 20, ty + 3, 2, 5, 'D');
  g.vline(tx + 20, ty + 4, 3, 'L');

  g.poly(
    [
      [tx, ty + 8],
      [tx + 2, ty + 2],
      [tx + 10, ty + 2],
      [tx + 13, ty + 5],
      [tx + 12, ty + 8],
    ],
    '2'
  );
  g.hline(tx + 2, ty + 2, 7, '1');
  g.hline(tx + 1, ty + 3, 9, '1');
  g.rect(tx + 2, ty + 3, 3, 2, 'W');
  g.hline(tx + 4, ty + 7, 9, '3');
  g.hline(tx + 8, ty + 7, 5, '4');
  g.rect(tx + 2, ty, 4, 2, '1');
  g.px(tx + 5, ty + 1, '3');
  g.vline(tx + 2, ty - 3, 4, 'D');
  g.px(tx + 2, ty - 3, 'L');

  g.outline('K');
  if (state === 'move' && (frame === 1 || frame === 3)) {
    g.ellipse(2, 27, 1.5, 1.5, 'L');
    g.px(1, 28, 'M');
  }
  if (state === 'attack') drawMuzzleFlash(g, 29, ty + 5, frame);
  return g.toRows();
}

function makeHeavyTank(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bounceY = bobOffset(state, frame);
  const recoilX = state === 'attack' && frame === 1 ? -2 : 0;

  // Wider 6-wheel heavy treads
  drawTreads(g, 2, 22, 6, state === 'move' ? frame : 0);

  // Heavy ERA skirted hull
  const hy = 14 + bounceY;
  g.poly(
    [
      [2, hy + 8],
      [4, hy + 1],
      [25, hy + 1],
      [29, hy + 5],
      [28, hy + 9],
      [3, hy + 9],
    ],
    '2'
  );
  g.hline(4, hy + 1, 17, '1');
  g.hline(4, hy + 2, 16, '1');
  g.rect(5, hy + 2, 4, 2, 'W');
  g.rect(4, hy + 6, 24, 3, '3');
  for (const sx of [8, 13, 18, 23]) g.vline(sx, hy + 6, 3, '4');
  g.hline(10, hy + 8, 18, '4');

  // Heavy wide wedge turret + CROWS roof weapon + heavy 120mm gun
  const ty = 6 + bounceY;
  const tx = 5 + recoilX;
  g.rect(tx + 13, ty + 4, 11, 3, 'M');
  g.hline(tx + 13, ty + 4, 10, 'L');
  g.hline(tx + 14, ty + 4, 5, 'W');
  g.hline(tx + 13, ty + 6, 11, 'D');
  g.rect(tx + 22, ty + 3, 2, 5, 'D');

  g.poly(
    [
      [tx, ty + 8],
      [tx + 2, ty + 1],
      [tx + 13, ty + 1],
      [tx + 16, ty + 5],
      [tx + 15, ty + 8],
    ],
    '2'
  );
  g.hline(tx + 2, ty + 1, 9, '1');
  g.hline(tx + 1, ty + 2, 11, '1');
  g.rect(tx + 3, ty + 2, 4, 2, 'W');
  g.hline(tx + 6, ty + 7, 10, '3');
  g.hline(tx + 10, ty + 7, 6, '4');
  // CROWS roof mount
  g.rect(tx + 5, ty - 2, 4, 3, 'D');
  g.hline(tx + 5, ty - 2, 3, 'L');
  g.hline(tx + 9, ty - 1, 4, 'M');

  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, 29, ty + 5, frame);
  return g.toRows();
}

function makeSpArtillery(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bounceY = bobOffset(state, frame);
  const recoil = state === 'attack' && frame === 1 ? -2 : 0;

  drawTreads(g, 4, 22, 5, state === 'move' ? frame : 0);

  const cy = 14 + bounceY;
  g.poly(
    [
      [4, cy + 8],
      [5, cy + 2],
      [21, cy + 2],
      [26, cy + 6],
      [26, cy + 8],
    ],
    '2'
  );
  g.hline(5, cy + 2, 13, '1');
  g.hline(5, cy + 3, 14, '1');
  g.rect(6, cy + 3, 3, 2, 'W');
  g.hline(12, cy + 6, 14, '3');
  g.hline(14, cy + 7, 12, '4');

  g.rect(5, cy - 3, 9, 6, '2');
  g.hline(5, cy - 3, 7, '1');
  g.vline(5, cy - 3, 5, '1');
  g.rect(11, cy - 1, 3, 4, '3');
  g.hline(10, cy + 2, 4, '4');

  for (let i = 0; i < 13; i += 1) {
    const bx = 13 + i + recoil;
    const by = cy - 1 - Math.floor(i * 0.55);
    g.rect(bx, by, 2, 3, 'M');
    g.px(bx, by, i < 6 ? 'W' : 'L');
    g.px(bx + 1, by + 2, 'D');
  }
  const tipX = 25 + recoil;
  const tipY = cy - 8;
  g.rect(tipX, tipY, 3, 4, 'D');
  g.px(tipX, tipY, 'L');

  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, tipX + 3, tipY + 1, frame);
  return g.toRows();
}

function makeRocketArtillery(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = bobOffset(state, frame);
  const by = 14 + bob;

  // HIMARS armored truck bed + forward cab
  g.rect(3, by + 4, 24, 6, '2');
  g.hline(4, by + 4, 15, '1');
  g.hline(10, by + 8, 17, '3');
  g.hline(14, by + 9, 13, '4');
  g.rect(20, by - 2, 8, 11, '2');
  g.hline(20, by - 2, 5, '1');
  g.rect(23, by + 5, 5, 4, '3');
  drawCockpitGlass(g, 23, by, 4, 4);

  // Tilted 6-tube GMLRS pod angled up-right
  g.poly(
    [
      [4, by + 3],
      [7, by - 7],
      [19, by - 10],
      [21, by - 4],
      [9, by + 4],
    ],
    '2'
  );
  g.hline(7, by - 7, 10, '1');
  g.rect(8, by - 6, 4, 2, 'W');
  g.hline(10, by - 1, 9, '3');
  g.rect(18, by - 9, 4, 5, 'D');
  g.px(19, by - 8, 'E');
  g.px(20, by - 6, 'E');

  drawWheels(g, [7, 14, 24], 24, state === 'move' ? frame : 0);
  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, 23, by - 9, frame);
  return g.toRows();
}

function makeMobileAa(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = bobOffset(state, frame);
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;

  drawTreads(g, 4, 22, 5, state === 'move' ? frame : 0);

  const hy = 15 + bob;
  g.poly(
    [
      [4, hy + 7],
      [5, hy + 1],
      [23, hy + 1],
      [27, hy + 5],
      [26, hy + 7],
    ],
    '2'
  );
  g.hline(5, hy + 1, 15, '1');
  g.hline(5, hy + 2, 14, '1');
  g.rect(6, hy + 2, 3, 2, 'W');
  g.hline(10, hy + 5, 16, '3');
  g.hline(12, hy + 6, 14, '4');

  // Elevated twin AA pod + angled twin barrels
  const ty = 7 + bob;
  g.rect(8 + recoil, ty + 1, 10, 7, '2');
  g.hline(8 + recoil, ty + 1, 7, '1');
  g.rect(14 + recoil, ty + 4, 4, 4, '3');
  // Radar dish on rear
  g.rect(6 + recoil, ty - 2, 4, 4, 'L');
  g.px(6 + recoil, ty - 2, 'W');
  g.vline(9 + recoil, ty - 2, 4, 'D');
  // Twin angled Stinger/25mm barrels
  for (let i = 0; i < 8; i += 1) {
    g.px(18 + i + recoil, ty + 3 - Math.floor(i * 0.6), 'L');
    g.px(18 + i + recoil, ty + 4 - Math.floor(i * 0.6), 'D');
    g.px(18 + i + recoil, ty + 6 - Math.floor(i * 0.6), 'M');
  }

  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, 27, ty - 1, frame);
  return g.toRows();
}

function makeSamBattery(state: GroundAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = bobOffset(state, frame);
  const by = 14 + bob;

  // Heavy tractor trailer deck + cab
  g.rect(3, by + 5, 25, 5, '2');
  g.hline(4, by + 5, 16, '1');
  g.hline(12, by + 8, 16, '3');
  g.hline(15, by + 9, 13, '4');
  g.rect(21, by, 7, 9, '2');
  g.hline(21, by, 4, '1');
  drawCockpitGlass(g, 23, by + 2, 4, 3);

  // Steep Patriot 4-cell SAM canister rack
  g.poly(
    [
      [5, by + 4],
      [9, by - 9],
      [19, by - 11],
      [21, by - 3],
      [12, by + 4],
    ],
    '2'
  );
  g.hline(9, by - 9, 8, '1');
  g.rect(10, by - 8, 4, 2, 'W');
  g.hline(12, by, 8, '3');
  g.rect(16, by - 10, 4, 5, 'L');
  g.px(18, by - 9, 'E');
  g.px(19, by - 7, 'E');

  drawWheels(g, [6, 12, 24], 24, state === 'move' ? frame : 0);
  g.outline('K');
  if (state === 'attack') drawMuzzleFlash(g, 22, by - 10, frame);
  return g.toRows();
}

export function buildGroundUnitFrame(
  id: GroundUnitId,
  state: GroundAnimState,
  frame: number
): string[] {
  switch (id) {
    case 'infantry_squad':
      return makeInfantrySquad(state, frame);
    case 'anti_armor_squad':
      return makeAntiArmorSquad(state, frame);
    case 'scout_car':
      return makeScoutCar(state, frame);
    case 'supply_truck':
      return makeSupplyTruck(state, frame);
    case 'ifv':
      return makeIfv(state, frame);
    case 'main_battle_tank':
      return makeMainBattleTank(state, frame);
    case 'heavy_tank':
      return makeHeavyTank(state, frame);
    case 'sp_artillery':
      return makeSpArtillery(state, frame);
    case 'rocket_artillery':
      return makeRocketArtillery(state, frame);
    case 'mobile_aa':
      return makeMobileAa(state, frame);
    case 'sam_battery':
      return makeSamBattery(state, frame);
  }
}
