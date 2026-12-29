import { drawCockpitGlass, drawMuzzleFlash, drawWaterWake } from './parts.ts';
import { PixelGrid } from './pixel-grid.ts';

export type SeaUnitId =
  'guided_destroyer' | 'missile_cruiser' | 'attack_submarine' | 'amphibious_lander';

export type SeaAnimState = 'idle' | 'move' | 'attack' | 'submerged';

function makeGuidedDestroyer(state: SeaAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = state === 'idle' && frame === 1 ? 1 : 0;
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;
  const hy = 18 + bob;

  // Sleek Arleigh Burke faceted destroyer hull + rear helideck
  g.poly(
    [
      [2, hy + 1],
      [28, hy],
      [29, hy + 2],
      [26, hy + 8],
      [4, hy + 8],
    ],
    '2'
  );
  g.hline(4, hy, 18, '1');
  g.hline(4, hy + 1, 16, '1');
  g.hline(8, hy + 5, 20, '3');
  g.hline(10, hy + 6, 17, '4');
  g.hline(8, hy + 7, 18, 'X');
  // Rear helideck pad marking (left)
  g.rect(3, hy, 6, 2, 'X');
  g.hline(4, hy, 3, 'W');

  // Sloped Aegis octagonal bridge & angled radar mast
  const by = 9 + bob;
  g.poly(
    [
      [9, hy],
      [11, by + 1],
      [18, by + 1],
      [20, hy],
    ],
    '2'
  );
  g.vline(11, by + 1, 6, '1');
  g.rect(12, by + 1, 4, 3, 'W');
  g.rect(16, by + 4, 4, 5, '3');
  g.rect(13, by + 4, 4, 2, 'C');
  g.vline(14, by - 4, 5, 'X');
  g.hline(13, by - 2, 4, 'W');

  // Forward 5-inch Mk 45 gun + VLS cell deck
  const gx = 21 + recoil;
  g.rect(gx, hy - 3, 4, 3, 'M');
  g.hline(gx + 3, hy - 3, 5, 'L');
  g.hline(gx + 3, hy - 2, 5, 'D');

  g.outline('K');
  drawWaterWake(g, 27 + bob, frame, state === 'move');
  if (state === 'attack') drawMuzzleFlash(g, gx + 8, hy - 2, frame);
  return g.toRows();
}

function makeMissileCruiser(state: SeaAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = state === 'idle' && frame === 1 ? 1 : 0;
  const recoil = state === 'attack' && frame === 1 ? -1 : 0;
  const hy = 18 + bob;

  // Heavy Ticonderoga cruiser capital hull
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

  // Tall twin-superstructure Aegis bridge + dual radar masts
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

  // Forward heavy gun turret + Tomahawk VLS deck
  const gx = 19 + recoil;
  g.rect(gx, hy - 3, 6, 4, 'M');
  g.hline(gx, hy - 3, 4, 'L');
  g.hline(gx + 5, hy - 3, 5, 'L');
  g.hline(gx + 5, hy - 2, 5, 'D');

  g.outline('K');
  drawWaterWake(g, 27 + bob, frame, state === 'move');
  if (state === 'attack') drawMuzzleFlash(g, gx + 10, hy - 2, frame);
  return g.toRows();
}

function makeAttackSubmarine(state: SeaAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  if (state === 'submerged') {
    const bob = frame === 1 ? 1 : 0;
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
  if (state === 'attack') drawMuzzleFlash(g, 29, hy + 3, frame);
  return g.toRows();
}

function makeAmphibiousLander(state: SeaAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = state === 'idle' && frame === 1 ? 1 : 0;
  const hy = 18 + bob;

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

  g.rect(5, hy - 8, 9, 9, '2');
  g.hline(5, hy - 8, 6, '1');
  g.vline(5, hy - 8, 7, '1');
  g.rect(11, hy - 5, 3, 6, '3');
  g.vline(13, hy - 5, 6, '4');
  drawCockpitGlass(g, 8, hy - 6, 4, 3);

  g.rect(14, hy - 1, 9, 3, 'D');
  g.hline(15, hy - 1, 7, 'M');

  g.outline('K');
  drawWaterWake(g, 27 + bob, frame, state === 'move');
  if (state === 'attack') drawMuzzleFlash(g, 29, hy - 1, frame);
  return g.toRows();
}

export function buildSeaUnitFrame(id: SeaUnitId, state: SeaAnimState, frame: number): string[] {
  switch (id) {
    case 'guided_destroyer':
      return makeGuidedDestroyer(state, frame);
    case 'missile_cruiser':
      return makeMissileCruiser(state, frame);
    case 'attack_submarine':
      return makeAttackSubmarine(state, frame);
    case 'amphibious_lander':
      return makeAmphibiousLander(state, frame);
  }
}
