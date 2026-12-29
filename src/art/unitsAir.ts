import { drawCockpitGlass, drawMuzzleFlash, drawRotorBlades } from './parts.ts';
import { PixelGrid } from './pixel-grid.ts';

export type AirUnitId =
  | 'utility_copter'
  | 'heavy_tiltrotor'
  | 'attack_copter'
  | 'strike_uav'
  | 'attack_jet'
  | 'air_superiority_fighter'
  | 'stealth_multirole'
  | 'tactical_airlifter'
  | 'strategic_airlifter';

export type AirAnimState = 'idle' | 'move' | 'attack' | 'stealth';

function makeUtilityCopter(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 11 + bob;

  // Tail boom & angled UH-60 tail fin
  g.rect(2, cy + 4, 10, 3, '2');
  g.hline(2, cy + 4, 8, '1');
  g.hline(4, cy + 6, 8, '3');
  g.poly(
    [
      [1, cy + 6],
      [2, cy],
      [5, cy],
      [6, cy + 6],
    ],
    '2'
  );
  g.vline(2, cy, 4, '1');

  // Low-slung Black Hawk cabin fuselage
  g.poly(
    [
      [10, cy + 10],
      [11, cy + 2],
      [22, cy + 2],
      [28, cy + 6],
      [26, cy + 10],
    ],
    '2'
  );
  g.hline(11, cy + 2, 9, '1');
  g.rect(12, cy + 3, 4, 2, 'W');
  g.hline(14, cy + 9, 12, '3');
  g.hline(17, cy + 9, 9, '4');
  // Sliding side troop cabin door
  g.rect(13, cy + 5, 6, 4, 'D');
  g.hline(14, cy + 5, 4, 'M');
  drawCockpitGlass(g, 20, cy + 4, 6, 4);

  // Rotor mast + wheeled landing gear
  g.rect(16, cy - 2, 3, 4, 'D');
  g.rect(13, cy + 10, 3, 3, 'X');
  g.rect(22, cy + 10, 3, 3, 'X');

  g.outline('K');
  drawRotorBlades(g, 17, cy - 3, frame);
  if (state === 'attack') drawMuzzleFlash(g, 28, cy + 8, frame);
  return g.toRows();
}

function makeHeavyTiltrotor(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 11 + bob;

  // Boxy MV-22 Osprey fuselage with upswept rear ramp & twin tail fins
  g.poly(
    [
      [3, cy + 6],
      [5, cy + 1],
      [9, cy + 1],
      [10, cy + 5],
      [23, cy + 3],
      [28, cy + 6],
      [27, cy + 11],
      [6, cy + 11],
    ],
    '2'
  );
  g.hline(5, cy + 1, 4, '1');
  g.hline(10, cy + 4, 11, '1');
  g.rect(10, cy + 5, 5, 2, 'W');
  g.rect(6, cy + 2, 3, 2, 'W');
  g.hline(10, cy + 9, 17, '3');
  g.hline(14, cy + 10, 13, '4');
  g.hline(15, cy + 11, 11, 'X');
  drawCockpitGlass(g, 21, cy + 5, 6, 4);

  // Large wingtip tiltrotor engine nacelle with high-contrast vents
  g.rect(14, cy - 1, 6, 7, 'L');
  g.hline(14, cy - 1, 4, 'W');
  g.rect(16, cy + 3, 4, 3, 'X');

  // Landing wheels
  g.rect(10, cy + 11, 3, 2, 'X');
  g.rect(22, cy + 11, 3, 2, 'X');

  g.outline('K');
  // Dual oversized Osprey proprotors
  drawRotorBlades(g, 17, cy - 3, frame);
  drawRotorBlades(g, 13, cy - 2, frame + 1);
  if (state === 'attack') drawMuzzleFlash(g, 29, cy + 8, frame);
  return g.toRows();
}

function makeAttackCopter(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const tilt = state === 'move' ? 1 : 0;
  const cy = 11 + bob;

  g.rect(3, cy + 4 - tilt, 11, 3, '2');
  g.hline(3, cy + 4 - tilt, 9, '1');
  g.hline(4, cy + 6 - tilt, 10, '3');
  g.rect(2, cy + 1 - tilt, 3, 6, '2');
  g.vline(2, cy + 1 - tilt, 4, '1');
  g.px(4, cy + 5 - tilt, '4');

  // Stepped Apache gunship fuselage + Hellfire stub wing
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
  drawCockpitGlass(g, 19, cy + 3, 6, 4);

  g.rect(16, cy - 3, 3, 4, 'D');
  g.vline(16, cy - 3, 3, 'L');
  g.vline(14, cy + 10, 3, 'D');
  g.vline(22, cy + 10, 3, 'D');
  g.hline(12, cy + 13, 14, 'X');
  g.hline(12, cy + 12, 12, 'M');

  g.outline('K');
  drawRotorBlades(g, 17, cy - 4, frame);
  if (state === 'attack') drawMuzzleFlash(g, 28, cy + 8, frame);
  return g.toRows();
}

function makeStrikeUav(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 12 + bob;

  // Long high-aspect Reaper wings (upper & lower)
  g.poly(
    [
      [10, cy + 3],
      [16, cy + 3],
      [14, cy - 6],
      [10, cy - 6],
    ],
    '1'
  );
  g.rect(10, cy - 5, 3, 3, 'W');
  g.poly(
    [
      [11, cy + 7],
      [17, cy + 7],
      [15, cy + 14],
      [11, cy + 14],
    ],
    '3'
  );
  g.hline(12, cy + 12, 5, '4');
  g.hline(12, cy + 13, 4, 'X');

  // Distinctive bulbous Reaper nose dome + slender fuselage + V-tail
  g.poly(
    [
      [3, cy + 3],
      [18, cy + 3],
      [23, cy + 1],
      [28, cy + 3],
      [28, cy + 7],
      [20, cy + 8],
      [3, cy + 7],
    ],
    '2'
  );
  g.hline(4, cy + 3, 14, '1');
  g.rect(6, cy + 4, 5, 1, 'W');
  g.rect(22, cy + 2, 4, 2, 'L');
  g.hline(13, cy + 7, 15, '3');
  g.hline(18, cy + 7, 10, '4');
  g.hline(20, cy + 8, 7, 'X');
  // Sensor ball under nose + V-tail
  g.rect(22, cy + 8, 3, 2, 'c');
  g.poly(
    [
      [3, cy + 3],
      [5, cy - 2],
      [8, cy + 3],
    ],
    '2'
  );
  g.vline(5, cy - 1, 4, '1');
  g.px(5, cy - 1, 'W');
  g.rect(2, cy + 3, 2, 4, 'M');

  g.outline('K');
  // Rear pusher propeller blur
  g.vline(1, cy + 2 + (frame % 2), 5, 'L');
  if (state === 'attack') drawMuzzleFlash(g, 28, cy + 9, frame);
  return g.toRows();
}

function makeAttackJet(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 12 + bob;

  // Broad straight A-10 Thunderbolt II wings
  g.rect(9, cy - 6, 9, 8, '2');
  g.hline(9, cy - 6, 7, '1');
  g.rect(9, cy - 5, 5, 2, 'W');
  g.rect(10, cy + 8, 9, 8, '3');
  g.hline(11, cy + 14, 7, '4');
  g.rect(11, cy + 9, 6, 5, 'X');

  // Heavy armored Warthog fuselage + twin rear high-mounted engine nacelles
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
  g.rect(6, cy + 3, 7, 2, 'W');
  g.hline(7, cy + 7, 19, '3');
  g.hline(10, cy + 8, 17, '4');
  g.rect(10, cy + 8, 17, 2, 'X');

  // High rear turbofan pod + twin tail fins + nose GAU-8 gun
  g.rect(6, cy - 1, 7, 4, 'X');
  g.hline(6, cy - 1, 5, 'W');
  g.rect(2, cy - 2, 4, 5, '2');
  g.vline(2, cy - 2, 4, '1');
  drawCockpitGlass(g, 19, cy + 3, 6, 4);
  g.hline(27, cy + 7, 3, 'X');

  g.outline('K');
  if (state === 'move') {
    g.px(5, cy + 1, frame % 2 === 0 ? 'Y' : 'O');
  }
  if (state === 'attack') drawMuzzleFlash(g, 29, cy + 7, frame);
  return g.toRows();
}

function makeAirSuperiorityFighter(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 12 + bob;

  // Swept F-15EX delta wings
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

  // Sleek fuselage + twin tail fins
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
  g.rect(3, cy + 4, 2, 3, 'D');

  g.outline('K');
  if (state === 'move') {
    g.px(2, cy + 5, frame % 2 === 0 ? 'Y' : 'O');
    g.px(1, cy + 5, 'E');
  }
  if (state === 'attack') drawMuzzleFlash(g, 29, cy + 6, frame);
  return g.toRows();
}

function makeStealthMultirole(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 12 + bob;

  if (state === 'stealth') {
    // F-35 cloaked shimmer silhouette (dark faceted outline + faint cyan/white stealth glint)
    g.poly(
      [
        [5, cy + 3],
        [15, cy - 4],
        [20, cy + 2],
        [28, cy + 5],
        [20, cy + 8],
        [15, cy + 13],
        [5, cy + 7],
      ],
      'X'
    );
    // Dithered cloaking scanline gleam
    for (let x = 7; x <= 25; x += 3) {
      g.px(x + (frame % 2), cy + 5, 'C');
    }
    g.px(16, cy + 3, 'W');
    g.px(19, cy + 4, 'c');
    g.outline('K');
    return g.toRows();
  }

  // Faceted trapezoidal F-35 Lightning II diamond wings
  g.poly(
    [
      [7, cy + 2],
      [18, cy + 2],
      [15, cy - 5],
      [10, cy - 5],
    ],
    '1'
  );
  g.rect(10, cy - 4, 3, 3, 'W');
  g.poly(
    [
      [8, cy + 7],
      [19, cy + 7],
      [16, cy + 14],
      [11, cy + 14],
    ],
    '3'
  );
  g.hline(11, cy + 13, 6, '4');
  g.hline(13, cy + 12, 4, 'X');

  // Angular stealth fuselage + canted twin tail + gold/cyan canopy
  g.poly(
    [
      [4, cy + 2],
      [22, cy + 2],
      [29, cy + 5],
      [22, cy + 8],
      [4, cy + 8],
    ],
    '2'
  );
  g.hline(5, cy + 2, 14, '1');
  g.rect(5, cy + 3, 6, 2, 'W');
  g.hline(12, cy + 7, 14, '3');
  g.hline(15, cy + 8, 10, '4');
  g.hline(17, cy + 8, 7, 'X');
  g.poly(
    [
      [4, cy + 2],
      [6, cy - 3],
      [9, cy + 2],
    ],
    '2'
  );
  g.vline(5, cy - 2, 3, 'W');
  drawCockpitGlass(g, 17, cy + 3, 6, 3);
  g.rect(3, cy + 4, 2, 3, 'M');

  g.outline('K');
  if (state === 'move') {
    g.px(2, cy + 5, frame % 2 === 0 ? 'C' : 'Y');
  }
  if (state === 'attack') drawMuzzleFlash(g, 29, cy + 6, frame);
  return g.toRows();
}

function makeTacticalAirlifter(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 11 + bob;

  // High straight C-130J Hercules wings
  g.rect(10, cy - 5, 8, 7, '2');
  g.hline(10, cy - 5, 6, '1');
  g.rect(10, cy - 4, 5, 3, 'W');
  g.rect(11, cy + 9, 8, 7, '3');
  g.hline(12, cy + 14, 6, '4');
  g.rect(12, cy + 10, 7, 4, 'X');

  // Chunky cylindrical fuselage + tall tail fin
  g.poly(
    [
      [2, cy + 3],
      [4, cy - 3],
      [8, cy - 3],
      [10, cy + 2],
      [24, cy + 2],
      [29, cy + 6],
      [27, cy + 10],
      [6, cy + 10],
    ],
    '2'
  );
  g.hline(4, cy - 3, 4, '1');
  g.rect(4, cy - 2, 3, 4, 'W');
  g.hline(9, cy + 2, 12, '1');
  g.rect(9, cy + 3, 8, 2, 'W');
  g.hline(12, cy + 7, 16, '3');
  g.hline(14, cy + 8, 14, '4');
  g.rect(12, cy + 9, 15, 2, 'X');
  drawCockpitGlass(g, 22, cy + 4, 5, 3);

  // Twin wing turboprop engines
  g.rect(15, cy - 3, 4, 2, 'X');
  g.rect(15, cy + 11, 4, 2, 'X');

  g.outline('K');
  // Spinning propellers
  g.vline(19, cy - 4 + (frame % 2), 4, 'L');
  g.vline(19, cy + 10 + (frame % 2), 4, 'L');
  if (state === 'attack') drawMuzzleFlash(g, 29, cy + 7, frame);
  return g.toRows();
}

function makeStrategicAirlifter(state: AirAnimState, frame: number): string[] {
  const g = new PixelGrid('.');
  const bob = frame % 2 === 1 ? -1 : 0;
  const cy = 11 + bob;

  // Massive swept C-5M Super Galaxy wings + 4 underwing jet pods
  g.poly(
    [
      [10, cy + 2],
      [20, cy + 2],
      [14, cy - 7],
      [8, cy - 7],
    ],
    '2'
  );
  g.hline(8, cy - 7, 6, '1');
  g.rect(9, cy - 6, 5, 3, 'W');
  g.rect(11, cy - 3, 7, 3, 'X');
  g.poly(
    [
      [11, cy + 9],
      [21, cy + 9],
      [15, cy + 17],
      [9, cy + 17],
    ],
    '3'
  );
  g.hline(10, cy + 16, 6, '4');
  g.rect(11, cy + 10, 8, 5, 'X');

  // Heavy T-tail giant cargo fuselage
  g.poly(
    [
      [2, cy + 3],
      [3, cy - 4],
      [9, cy - 4],
      [8, cy + 2],
      [25, cy + 2],
      [29, cy + 6],
      [28, cy + 10],
      [5, cy + 10],
    ],
    '2'
  );
  g.hline(3, cy - 4, 6, '1');
  g.rect(4, cy - 3, 4, 3, 'W');
  g.hline(8, cy + 2, 15, '1');
  g.rect(9, cy + 3, 9, 2, 'W');
  g.hline(8, cy + 7, 19, '3');
  g.hline(10, cy + 8, 18, '4');
  g.rect(10, cy + 9, 17, 2, 'X');
  drawCockpitGlass(g, 22, cy + 3, 5, 3);

  g.outline('K');
  if (state === 'move') {
    g.px(10, cy - 3, frame % 2 === 0 ? 'Y' : 'O');
    g.px(11, cy + 12, frame % 2 === 0 ? 'Y' : 'O');
  }
  if (state === 'attack') drawMuzzleFlash(g, 29, cy + 7, frame);
  return g.toRows();
}

export function buildAirUnitFrame(id: AirUnitId, state: AirAnimState, frame: number): string[] {
  switch (id) {
    case 'utility_copter':
      return makeUtilityCopter(state, frame);
    case 'heavy_tiltrotor':
      return makeHeavyTiltrotor(state, frame);
    case 'attack_copter':
      return makeAttackCopter(state, frame);
    case 'strike_uav':
      return makeStrikeUav(state, frame);
    case 'attack_jet':
      return makeAttackJet(state, frame);
    case 'air_superiority_fighter':
      return makeAirSuperiorityFighter(state, frame);
    case 'stealth_multirole':
      return makeStealthMultirole(state, frame);
    case 'tactical_airlifter':
      return makeTacticalAirlifter(state, frame);
    case 'strategic_airlifter':
      return makeStrategicAirlifter(state, frame);
  }
}
