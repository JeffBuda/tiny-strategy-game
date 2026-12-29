import {
  drawCockpitGlass,
  drawMuzzleFlash,
  drawRotorBlades,
  drawTreads,
  drawWaterWake,
} from './parts.ts';
import { PixelGrid } from './pixel-grid.ts';

export type UnitTypeId =
  | 'infantry'
  | 'tank'
  | 'artillery'
  | 'battleship'
  | 'submarine'
  | 'lander'
  | 'copter'
  | 'fighter'
  | 'bomber';

export type UnitAnimState = 'idle' | 'move' | 'attack' | 'submerged';

function makeInfantry(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob =
    (state === 'idle' && frame === 1) || (state === 'move' && (frame === 1 || frame === 3))
      ? -1
      : 0;
  const stride = state === 'move' ? (frame === 0 ? -2 : frame === 2 ? 2 : 0) : 0;
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;

  // Backpack on left-back (high faction coverage + top-left lighting)
  const py = 13 + bob;
  g.rect(6 + recoil, py, 5, 9, '2');
  g.vline(6 + recoil, py, 7, '1');
  g.hline(6 + recoil, py, 4, '1');
  g.vline(10 + recoil, py + 2, 7, '3');
  g.hline(7 + recoil, py + 8, 4, '4');

  // Boots & legs (grounded at y=28..29)
  const leftLegX = 11 - stride;
  const rightLegX = 17 + stride;
  g.rect(leftLegX, 23, 4, 4, '3');
  g.rect(rightLegX, 23, 4, 4, '4');
  g.rect(leftLegX, 27, 5, 3, 'D');
  g.hline(leftLegX, 27, 3, 'M');
  g.rect(rightLegX, 27, 5, 3, 'X');
  g.hline(rightLegX, 29, 5, 'K');

  // Tunic / torso
  const ty = 14 + bob;
  g.rect(10 + recoil, ty, 10, 9, '2');
  g.hline(10 + recoil, ty, 8, '1');
  g.vline(10 + recoil, ty, 7, '1');
  g.rect(16 + recoil, ty + 3, 4, 6, '3');
  g.hline(12 + recoil, ty + 8, 8, '4');
  g.hline(11 + recoil, ty + 6, 9, 'X');
  g.px(14 + recoil, ty + 6, 'Y');

  // Head & iconic oversized pixel-art helmet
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

  // Rifle held across chest pointing East
  const ry = 17 + bob;
  g.rect(14 + recoil, ry, 13, 3, 'D');
  g.hline(14 + recoil, ry, 12, 'M');
  g.hline(15 + recoil, ry, 5, 'L');
  g.rect(14 + recoil, ry + 2, 5, 2, 'T');
  g.rect(25 + recoil, ry, 2, 2, 'X');

  g.outline('K');
  if (state === 'attack') {
    drawMuzzleFlash(g, 28, ry + 1, frame);
  }
  return g.toRows();
}

export function makeTank(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bounceY =
    (state === 'idle' && frame === 1) || (state === 'move' && (frame === 1 || frame === 3))
      ? -1
      : 0;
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
  if (state === 'attack') {
    drawMuzzleFlash(g, 29, ty + 5, frame);
  }
  return g.toRows();
}

function makeArtillery(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bounceY =
    (state === 'idle' && frame === 1) || (state === 'move' && (frame === 1 || frame === 3))
      ? -1
      : 0;
  const recoil = state === 'attack' && frame === 1 ? -2 : 0;

  drawTreads(g, 4, 22, 5, state === 'move' ? frame : 0);

  // Armored self-propelled carriage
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

  // Rear armored casemate / breech shield
  g.rect(5, cy - 3, 9, 6, '2');
  g.hline(5, cy - 3, 7, '1');
  g.vline(5, cy - 3, 5, '1');
  g.rect(11, cy - 1, 3, 4, '3');
  g.hline(10, cy + 2, 4, '4');

  // Elevated long howitzer barrel angled up-right
  for (let i = 0; i < 13; i += 1) {
    const bx = 13 + i + recoil;
    const by = cy - 1 - Math.floor(i * 0.55);
    g.rect(bx, by, 2, 3, 'M');
    g.px(bx, by, i < 6 ? 'W' : 'L');
    g.px(bx + 1, by + 2, 'D');
  }
  // Muzzle brake at barrel tip
  const tipX = 25 + recoil;
  const tipY = cy - 8;
  g.rect(tipX, tipY, 3, 4, 'D');
  g.px(tipX, tipY, 'L');

  g.outline('K');
  if (state === 'move' && (frame === 1 || frame === 3)) {
    g.ellipse(2, 27, 1.5, 1.5, 'L');
  }
  if (state === 'attack') {
    drawMuzzleFlash(g, tipX + 3, tipY + 1, frame);
  }
  return g.toRows();
}

function makeBattleship(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = state === 'idle' && frame === 1 ? 1 : 0;
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;

  // Main dreadnought hull
  const hy = 18 + bob;
  g.poly(
    [
      [3, hy],
      [28, hy],
      [29, hy + 2],
      [26, hy + 8],
      [5, hy + 8],
    ],
    '2'
  );
  g.hline(4, hy, 18, '1');
  g.hline(4, hy + 1, 16, '1');
  g.hline(6, hy + 5, 22, '3');
  g.hline(8, hy + 6, 19, '4');
  g.hline(9, hy + 7, 17, '4');

  // Tall armored superstructure & radar bridge
  const by = 8 + bob;
  g.rect(8, by + 3, 10, 7, '2');
  g.hline(8, by + 3, 7, '1');
  g.vline(8, by + 3, 6, '1');
  g.rect(14, by + 5, 4, 5, '3');
  g.rect(10, by, 6, 4, 'L');
  g.hline(10, by, 4, 'W');
  g.rect(13, by + 1, 3, 2, 'D');
  g.vline(11, by - 3, 4, 'D');
  g.hline(10, by - 2, 4, 'M');

  // Forward twin heavy gun turret
  const gx = 19 + recoil;
  g.rect(gx, hy - 3, 6, 4, 'M');
  g.hline(gx, hy - 3, 4, 'L');
  g.hline(gx + 5, hy - 3, 5, 'L');
  g.hline(gx + 5, hy - 2, 5, 'D');

  g.outline('K');
  drawWaterWake(g, 27 + bob, frame, state === 'move');
  if (state === 'attack') {
    drawMuzzleFlash(g, gx + 10, hy - 2, frame);
  }
  return g.toRows();
}

function makeSubmarine(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  if (state === 'submerged') {
    const bob = frame === 1 ? 1 : 0;
    // Periscope & top of conning tower breaking dark sea surface
    g.rect(14, 15 + bob, 3, 7, 'D');
    g.hline(14, 15 + bob, 5, 'M');
    g.px(18, 15 + bob, 'C');
    g.rect(11, 21 + bob, 9, 4, '2');
    g.hline(11, 21 + bob, 5, '1');
    g.hline(15, 24 + bob, 5, '4');
    g.outline('K');
    drawWaterWake(g, 26 + bob, frame, false);
    return g.toRows();
  }

  const bob = state === 'idle' && frame === 1 ? 1 : 0;
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;
  const hy = 18 + bob;

  // Sleek tapered hull
  g.poly(
    [
      [4 + recoil, hy + 2],
      [9 + recoil, hy],
      [25 + recoil, hy],
      [28 + recoil, hy + 3],
      [26 + recoil, hy + 7],
      [5 + recoil, hy + 7],
    ],
    '2'
  );
  g.hline(8 + recoil, hy, 13, '1');
  g.hline(6 + recoil, hy + 1, 15, '1');
  g.hline(10 + recoil, hy + 5, 17, '3');
  g.hline(12 + recoil, hy + 6, 14, '4');
  g.rect(6 + recoil, hy + 1, 3, 2, 'W');

  // Conning tower + periscope
  g.rect(11 + recoil, hy - 7, 7, 7, '2');
  g.hline(11 + recoil, hy - 7, 5, '1');
  g.vline(11 + recoil, hy - 7, 6, '1');
  g.rect(15 + recoil, hy - 5, 3, 5, '3');
  g.vline(17 + recoil, hy - 5, 5, '4');
  g.rect(13 + recoil, hy - 10, 2, 3, 'D');
  g.hline(13 + recoil, hy - 10, 4, 'M');
  g.px(16 + recoil, hy - 10, 'C');

  g.outline('K');
  drawWaterWake(g, 26 + bob, frame, state === 'move');
  if (state === 'attack') {
    drawMuzzleFlash(g, 29, hy + 3, frame);
  }
  return g.toRows();
}

function makeLander(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = state === 'idle' && frame === 1 ? 1 : 0;
  const hy = 18 + bob;

  // Wide flat transport hull
  g.poly(
    [
      [3, hy + 1],
      [27, hy + 1],
      [29, hy + 4],
      [26, hy + 8],
      [5, hy + 8],
    ],
    '2'
  );
  g.hline(4, hy + 1, 16, '1');
  g.hline(4, hy + 2, 14, '1');
  g.hline(8, hy + 6, 19, '3');
  g.hline(10, hy + 7, 16, '4');

  // Sloped bow loading ramp on East end
  g.poly(
    [
      [23, hy - 4],
      [27, hy - 4],
      [29, hy + 3],
      [24, hy + 3],
    ],
    'M'
  );
  g.vline(23, hy - 4, 6, 'L');
  g.vline(27, hy - 3, 6, 'D');

  // Rear bridge tower with faction plating
  g.rect(5, hy - 8, 9, 9, '2');
  g.hline(5, hy - 8, 6, '1');
  g.vline(5, hy - 8, 7, '1');
  g.rect(11, hy - 5, 3, 6, '3');
  g.vline(13, hy - 5, 6, '4');
  drawCockpitGlass(g, 8, hy - 6, 4, 3);

  // Cargo bay deck stripes
  g.rect(14, hy - 1, 9, 3, 'D');
  g.hline(15, hy - 1, 7, 'M');

  g.outline('K');
  drawWaterWake(g, 27 + bob, frame, state === 'move');
  if (state === 'attack') {
    drawMuzzleFlash(g, 29, hy - 1, frame);
  }
  return g.toRows();
}

function makeCopter(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const tilt = state === 'move' ? 1 : 0;
  const cy = 11 + bob;

  // Tail boom & tail fin (left)
  g.rect(3, cy + 4 - tilt, 11, 3, '2');
  g.hline(3, cy + 4 - tilt, 9, '1');
  g.hline(4, cy + 6 - tilt, 10, '3');
  g.rect(2, cy + 1 - tilt, 3, 6, '2');
  g.vline(2, cy + 1 - tilt, 4, '1');
  g.px(4, cy + 5 - tilt, '4');

  // Bulky Battle Copter fuselage
  g.poly(
    [
      [11, cy + 9],
      [12, cy + 1],
      [22, cy + 1],
      [27, cy + 5],
      [25, cy + 10],
      [12, cy + 10],
    ],
    '2'
  );
  g.hline(12, cy + 1, 8, '1');
  g.hline(12, cy + 2, 7, '1');
  g.hline(14, cy + 8, 12, '3');
  g.hline(16, cy + 9, 10, '4');

  // Cockpit glass canopy
  drawCockpitGlass(g, 19, cy + 3, 6, 4);

  // Rotor mast
  g.rect(16, cy - 3, 3, 4, 'D');
  g.vline(16, cy - 3, 3, 'L');

  // Landing skids (grounded within [21..28])
  g.vline(14, cy + 10, 3, 'D');
  g.vline(22, cy + 10, 3, 'D');
  g.hline(12, cy + 13, 14, 'X');
  g.hline(12, cy + 12, 12, 'M');

  g.outline('K');
  drawRotorBlades(g, 17, cy - 4, frame);
  if (state === 'attack') {
    drawMuzzleFlash(g, 28, cy + 8, frame);
  }
  return g.toRows();
}

function makeFighter(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 12 + bob;

  // Swept delta wings (top-left bright, bottom-right shaded)
  g.poly(
    [
      [6, cy + 2],
      [16, cy + 2],
      [12, cy - 5],
      [7, cy - 5],
    ],
    '1'
  );
  g.poly(
    [
      [7, cy + 7],
      [18, cy + 7],
      [13, cy + 14],
      [8, cy + 14],
    ],
    '3'
  );
  g.hline(9, cy + 13, 5, '4');

  // Sleek fuselage pointing East
  g.poly(
    [
      [4, cy + 2],
      [23, cy + 3],
      [29, cy + 5],
      [23, cy + 8],
      [4, cy + 8],
    ],
    '2'
  );
  g.hline(5, cy + 2, 16, '1');
  g.hline(5, cy + 3, 14, '1');
  g.hline(10, cy + 7, 15, '3');
  g.hline(14, cy + 8, 10, '4');

  // Twin tail stabilizer & cockpit
  g.poly(
    [
      [4, cy + 2],
      [7, cy - 3],
      [10, cy + 2],
    ],
    '2'
  );
  g.vline(6, cy - 2, 4, '1');
  drawCockpitGlass(g, 16, cy + 3, 6, 3);

  // Jet exhaust nozzle
  g.rect(3, cy + 4, 2, 3, 'D');
  g.outline('K');

  if (state === 'move') {
    g.px(2, cy + 5, frame % 2 === 0 ? 'Y' : 'O');
    g.px(1, cy + 5, 'E');
  }
  if (state === 'attack') {
    drawMuzzleFlash(g, 29, cy + 6, frame);
  }
  return g.toRows();
}

function makeBomber(state: UnitAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 12 + bob;

  // Heavy upper & lower swept wings
  g.poly(
    [
      [8, cy + 2],
      [19, cy + 2],
      [14, cy - 6],
      [7, cy - 6],
    ],
    '2'
  );
  g.hline(7, cy - 6, 7, '1');
  g.hline(8, cy - 5, 6, '1');
  g.rect(10, cy - 3, 6, 2, 'D');
  g.hline(10, cy - 3, 4, 'L');
  g.hline(9, cy - 1, 7, 'X');

  g.poly(
    [
      [9, cy + 8],
      [20, cy + 8],
      [15, cy + 15],
      [8, cy + 15],
    ],
    '3'
  );
  g.hline(9, cy + 14, 6, '4');
  g.rect(11, cy + 10, 6, 3, 'X');
  g.hline(12, cy + 10, 4, 'D');

  // Broad heavy bomber fuselage
  g.poly(
    [
      [3, cy + 2],
      [24, cy + 2],
      [28, cy + 5],
      [27, cy + 9],
      [4, cy + 9],
    ],
    '2'
  );
  g.hline(4, cy + 2, 16, '1');
  g.hline(4, cy + 3, 14, '1');
  g.rect(7, cy + 3, 4, 2, 'W');
  g.hline(7, cy + 7, 19, '3');
  g.hline(9, cy + 8, 18, '4');
  g.hline(12, cy + 9, 15, 'X');

  // Tail fin + nose greenhouse cockpit
  g.rect(3, cy - 2, 4, 5, '2');
  g.vline(3, cy - 2, 4, '1');
  g.px(4, cy - 1, 'W');
  drawCockpitGlass(g, 20, cy + 3, 6, 4);

  g.outline('K');
  if (state === 'move') {
    g.px(10, cy - 2, frame % 2 === 0 ? 'Y' : 'O');
    g.px(11, cy + 11, frame % 2 === 0 ? 'Y' : 'O');
  }
  if (state === 'attack') {
    drawMuzzleFlash(g, 28, cy + 7, frame);
  }
  return g.toRows();
}

export function buildUnitFrame(id: UnitTypeId, state: UnitAnimState, frame: number): string[] {
  switch (id) {
    case 'infantry':
      return makeInfantry(state, frame);
    case 'tank':
      return makeTank(state, frame);
    case 'artillery':
      return makeArtillery(state, frame);
    case 'battleship':
      return makeBattleship(state, frame);
    case 'submarine':
      return makeSubmarine(state, frame);
    case 'lander':
      return makeLander(state, frame);
    case 'copter':
      return makeCopter(state, frame);
    case 'fighter':
      return makeFighter(state, frame);
    case 'bomber':
      return makeBomber(state, frame);
  }
}
