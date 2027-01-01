/**
 * Shared animation cadence and 6-layer tactical FX configuration.
 * All units inherit these timings automatically with zero per-unit extra sheets.
 */

export const STATE_VISUALS = {
  /** Native pixel-art resolution per tile in the spritesheet & runtime atlas (64x64). */
  tileSize: 64,
  /** Logical CSS base tile size at 1x zoom (2x zoom = 64 CSS px native 1:1 display). */
  displayTileSize: 32,
  extrudeBorderPx: 1,
  extrudedCellSize: 66,
  defaultScale: 2,
  allowedScales: [1, 2, 3] as const,

  /** Layer 1 & Layer 3 base animation cadence (5.5 FPS = ~182ms per frame). */
  baseFps: 5.5,
  copterRotorMultiplier: 2,
  moveCadenceMultiplier: 1.5,

  /** Layer 2 tactical range colors (matching locked 32-color palette). */
  moveRangeFill: 'rgba(130, 200, 255, 0.30)',
  moveRangeBorder: '#FFFDF0',
  attackZoneFill: 'rgba(232, 59, 40, 0.30)',
  attackZoneBorder: '#FF5A46',
  attackRangeFill: 'rgba(232, 59, 40, 0.24)',
  attackRangeDashColors: ['#E83B28', '#FF8A24'] as const,

  /** Layer 3 air shadow & hover bob. */
  airShadowColor: 'rgba(27, 30, 46, 0.32)',
  airHoverAmplitudePx: 1,

  /** Layer 4 procedural unit status effects (repurposed sheen/sparks for tutorial objective highlights). */
  highlightSheenPeriodMs: 1500,
  highlightSheenDurationMs: 420,
  highlightSparkColors: ['#FFF05A', '#FF8A24', '#FFFDF0'] as const,
  lowHpThreshold: 4,
  lowHpSmokeColors: ['#4B556B', '#8E9BB0', '#D5DDE8'] as const,

  /** Layer 5 targeting & combat sequence timings. */
  projectileDurationMs: 220,
  hitFlashFrames: 2,
  hitFlashColor: '#FFFDF0',
  hitShakeDurationMs: 150,
  hitShakeAmplitudePx: 2,
  explosionFrameDurationMs: 75,
  explosionFrames: 5,
  floatingDamageDurationMs: 700,

  /** Layer 6 selection cursor pulse. */
  cursorColor: '#FFF05A',
  cursorOutline: '#1B1E2E',
  cursorPulsePeriodMs: 720,
} as const;

export type ZoomScale = (typeof STATE_VISUALS.allowedScales)[number];
