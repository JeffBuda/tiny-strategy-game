import type { BattleMapId } from '@/engine/battle.types';
import {
  loadMapEditorConfig,
  type EditorPropertyOwner,
  type EditorSymmetry,
} from '@/game/tacticsAdapter';

export type EditorAtlasFaction = 'neutral' | 'crimson' | 'cobalt' | 'amber' | 'emerald';
export type EditorCanvasMode = 'paint' | 'pan';

export const PROPERTY_TERRAINS = new Set(['hq', 'city', 'factory', 'airport', 'port']);
export const EDITOR_CFG = loadMapEditorConfig();

export const WIDTH_OPTIONS = Array.from(
  { length: EDITOR_CFG.maxWidth - EDITOR_CFG.minWidth + 1 },
  (_, idx) => {
    const val = EDITOR_CFG.minWidth + idx;
    return { value: String(val), label: `${val} W` };
  }
);

export const HEIGHT_OPTIONS = Array.from(
  { length: EDITOR_CFG.maxHeight - EDITOR_CFG.minHeight + 1 },
  (_, idx) => {
    const val = EDITOR_CFG.minHeight + idx;
    return { value: String(val), label: `${val} H` };
  }
);

export const FUNDS_OPTIONS = [1000, 2000, 4000, 6000, 8000, 10000, 15000, 20000].map((g) => ({
  value: String(g),
  label: `${g}G`,
}));

export const SYMMETRY_MODES: readonly {
  readonly id: EditorSymmetry;
  readonly label: string;
}[] = [
  { id: 'none', label: 'Off' },
  { id: 'horizontal', label: 'Horiz' },
  { id: 'vertical', label: 'Vert' },
  { id: 'rotational', label: '180°' },
];

export const EDITOR_OWNERS: readonly {
  readonly id: EditorPropertyOwner;
  readonly label: string;
  readonly atlasFaction: EditorAtlasFaction;
}[] = [
  { id: null, label: 'Neutral', atlasFaction: 'neutral' },
  { id: 'p1', label: 'Crimson', atlasFaction: 'crimson' },
  { id: 'p2', label: 'Cobalt', atlasFaction: 'cobalt' },
  { id: 'p3', label: 'Amber', atlasFaction: 'amber' },
  { id: 'p4', label: 'Emerald', atlasFaction: 'emerald' },
];

export const BUILTIN_CLONES: readonly { readonly id: BattleMapId; readonly label: string }[] = [
  { id: 'island-strait', label: 'Island Strait' },
  { id: 'crossroads', label: 'Crossroads' },
  { id: 'four-way-basin', label: 'Four-Way Basin' },
];

export function ownerToFaction(owner: EditorPropertyOwner): EditorAtlasFaction {
  const match = EDITOR_OWNERS.find((o) => o.id === owner);
  return match?.atlasFaction ?? 'neutral';
}

export function ownerToLabel(owner: EditorPropertyOwner): string {
  const match = EDITOR_OWNERS.find((o) => o.id === owner);
  return match?.label ?? 'Neutral';
}

export function symmetryToLabel(symmetry: EditorSymmetry): string {
  const match = SYMMETRY_MODES.find((m) => m.id === symmetry);
  return match?.label ?? 'Off';
}
