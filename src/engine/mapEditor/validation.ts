/**
 * Pure playability & structural validator for Terrain + Properties custom maps.
 * Units are always deployed from Factories, Airports, and Ports, so every active
 * faction requires an HQ and at least one production facility.
 */
import type { BattlePlayerId } from '../battle.types';
import { getPlayerShortLabel } from '../tacticsCatalog';
import type { TacticalGameConfig } from '../tactics/index';
import { loadMapEditorConfig } from './configLoader';
import type { CustomMapDocument, MapValidationIssue, MapValidationResult } from './mapEditor.types';

const ALL_PLAYERS: readonly BattlePlayerId[] = ['p1', 'p2', 'p3', 'p4'];

export function deriveActivePlayers(doc: CustomMapDocument): readonly BattlePlayerId[] {
  const ownersWithHq = new Set(
    doc.properties
      .filter(
        (p): p is typeof p & { readonly owner: BattlePlayerId } =>
          p.type === 'hq' && p.owner !== null
      )
      .map((p) => p.owner)
  );
  const ownersAny = new Set(
    doc.properties
      .filter((p): p is typeof p & { readonly owner: BattlePlayerId } => p.owner !== null)
      .map((p) => p.owner)
  );
  const source = ownersWithHq.size >= 2 ? ownersWithHq : ownersAny;
  const ordered = ALL_PLAYERS.filter((p) => source.has(p));
  return ordered.length >= 2 ? ordered : ['p1', 'p2'];
}

function validateGridGeometry(
  doc: CustomMapDocument,
  config: TacticalGameConfig
): readonly MapValidationIssue[] {
  const cfg = loadMapEditorConfig();
  const dimErrors: readonly MapValidationIssue[] = [
    ...(doc.width < cfg.minWidth || doc.width > cfg.maxWidth
      ? [
          {
            severity: 'error' as const,
            code: 'INVALID_WIDTH',
            message: `Width must be between ${cfg.minWidth} and ${cfg.maxWidth}.`,
          },
        ]
      : []),
    ...(doc.height < cfg.minHeight || doc.height > cfg.maxHeight
      ? [
          {
            severity: 'error' as const,
            code: 'INVALID_HEIGHT',
            message: `Height must be between ${cfg.minHeight} and ${cfg.maxHeight}.`,
          },
        ]
      : []),
  ];

  const badRows =
    doc.tiles.length !== doc.height || doc.tiles.some((row) => row.length !== doc.width);
  const badTerrain = doc.tiles.some((row) => row.some((t) => config.terrain[t] === undefined));

  return [
    ...dimErrors,
    ...(badRows
      ? [
          {
            severity: 'error' as const,
            code: 'GRID_MISMATCH',
            message: 'Map tile rows do not match declared width and height.',
          },
        ]
      : []),
    ...(badTerrain
      ? [
          {
            severity: 'error' as const,
            code: 'UNKNOWN_TERRAIN',
            message: 'Map contains an unknown terrain type.',
          },
        ]
      : []),
  ];
}

function validatePropertyConsistency(
  doc: CustomMapDocument,
  config: TacticalGameConfig
): readonly MapValidationIssue[] {
  const result = doc.properties.reduce<{
    readonly seen: readonly string[];
    readonly issues: readonly MapValidationIssue[];
  }>(
    (acc, prop) => {
      const inBounds = prop.x >= 0 && prop.y >= 0 && prop.x < doc.width && prop.y < doc.height;
      if (!inBounds) {
        return {
          ...acc,
          issues: [
            ...acc.issues,
            {
              severity: 'error',
              code: 'PROPERTY_OUT_OF_BOUNDS',
              message: `Property "${prop.id}" is outside the map bounds.`,
            },
          ],
        };
      }
      const key = `${prop.x},${prop.y}`;
      if (acc.seen.includes(key)) {
        return {
          ...acc,
          issues: [
            ...acc.issues,
            {
              severity: 'error',
              code: 'DUPLICATE_PROPERTY_COORD',
              message: `Duplicate property at (${prop.x},${prop.y}).`,
            },
          ],
        };
      }
      const tile = doc.tiles.at(prop.y)?.at(prop.x);
      if (tile !== prop.type || !config.terrain[prop.type]) {
        return {
          seen: [...acc.seen, key],
          issues: [
            ...acc.issues,
            {
              severity: 'error',
              code: 'PROPERTY_TILE_MISMATCH',
              message: `Property "${prop.type}" at (${prop.x},${prop.y}) does not match tile "${tile ?? 'out-of-bounds'}".`,
            },
          ],
        };
      }
      return { ...acc, seen: [...acc.seen, key] };
    },
    { seen: [], issues: [] }
  );
  return result.issues;
}

function validateFactionPlayability(
  doc: CustomMapDocument,
  config: TacticalGameConfig
): {
  readonly errors: readonly MapValidationIssue[];
  readonly warnings: readonly MapValidationIssue[];
  readonly activePlayers: readonly BattlePlayerId[];
} {
  const hqsByPlayer = ALL_PLAYERS.reduce<Readonly<Record<BattlePlayerId, number>>>(
    (acc, pid) => ({
      ...acc,
      [pid]: doc.properties.filter((p) => p.type === 'hq' && p.owner === pid).length,
    }),
    { p1: 0, p2: 0, p3: 0, p4: 0 }
  );

  const prodByPlayer = ALL_PLAYERS.reduce<Readonly<Record<BattlePlayerId, number>>>(
    (acc, pid) => ({
      ...acc,
      [pid]: doc.properties.filter(
        (p) => p.owner === pid && (config.terrain[p.type]?.produces.length ?? 0) > 0
      ).length,
    }),
    { p1: 0, p2: 0, p3: 0, p4: 0 }
  );

  const playersWithHq = ALL_PLAYERS.filter((p) => hqsByPlayer[p] > 0);
  const neutralHqs = doc.properties.filter((p) => p.type === 'hq' && p.owner === null).length;

  const hqErrors: readonly MapValidationIssue[] = [
    ...(neutralHqs > 0
      ? [
          {
            severity: 'error' as const,
            code: 'NEUTRAL_HQ',
            message: 'Every HQ must belong to a faction (Crimson, Cobalt, Amber, or Emerald).',
          },
        ]
      : []),
    ...(playersWithHq.length < 2
      ? [
          {
            severity: 'error' as const,
            code: 'NEED_TWO_HQS',
            message: 'Place at least 2 factions with an HQ (e.g. Crimson and Cobalt).',
          },
        ]
      : []),
    ...ALL_PLAYERS.filter((p) => hqsByPlayer[p] > 1).map((p) => ({
      severity: 'error' as const,
      code: 'MULTIPLE_HQS',
      message: `${getPlayerShortLabel(p)} has ${hqsByPlayer[p]} HQs; each faction may have at most 1 HQ.`,
    })),
    ...playersWithHq
      .filter((p) => prodByPlayer[p] === 0)
      .map((p) => ({
        severity: 'error' as const,
        code: 'NO_PRODUCTION',
        message: `${getPlayerShortLabel(p)} needs at least 1 Factory, Airport, or Port to deploy units.`,
      })),
  ];

  const warnings: readonly MapValidationIssue[] = [
    ...playersWithHq
      .filter((p) => (doc.startingFunds[p] ?? 0) < 1000)
      .map((p) => ({
        severity: 'warning' as const,
        code: 'LOW_FUNDS',
        message: `${getPlayerShortLabel(p)} starts with under 1000G (may delay Turn 1 production).`,
      })),
  ];

  return {
    errors: hqErrors,
    warnings,
    activePlayers: playersWithHq.length >= 2 ? playersWithHq : deriveActivePlayers(doc),
  };
}

export function validateCustomMap(
  doc: CustomMapDocument,
  config: TacticalGameConfig
): MapValidationResult {
  const geoErrors = validateGridGeometry(doc, config);
  const propErrors = validatePropertyConsistency(doc, config);
  const factionCheck = validateFactionPlayability(doc, config);
  const errors = [...geoErrors, ...propErrors, ...factionCheck.errors];
  return {
    ok: errors.length === 0,
    errors,
    warnings: factionCheck.warnings,
    activePlayers: factionCheck.activePlayers,
  };
}
