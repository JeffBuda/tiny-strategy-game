import type { GamePhase } from '@/engine/gameStateMachine.types';
import { lookup } from '@/lib/records';

export type FeatureReadiness = 'verified' | 'wip';

export interface FeatureEntry {
  readonly label: string;
  readonly readiness: FeatureReadiness;
}

export interface FeatureRegistry {
  readonly screens: Readonly<Record<GamePhase, FeatureEntry>>;
  readonly controls: Readonly<Record<string, FeatureEntry>>;
}

export const FEATURE_REGISTRY: FeatureRegistry = {
  screens: {
    BATTLE: { label: 'Tactical Skirmish', readiness: 'verified' },
    HELLO: { label: 'Diagnostics Hub', readiness: 'verified' },
    PLAYGROUND: { label: 'Engine Playground', readiness: 'verified' },
    MINIGAME: { label: 'Minigame Host', readiness: 'verified' },
  },
  controls: {
    'dev.show-wip-features': { label: 'Show WIP Features toggle', readiness: 'verified' },
    'dev.experimental-banner': { label: 'Experimental WIP Banner', readiness: 'wip' },
  },
};

export function isControlEnabled(controlId: string, showWipFeatures: boolean): boolean {
  const entry = lookup(FEATURE_REGISTRY.controls, controlId);
  if (!entry) return false;
  return entry.readiness === 'verified' || showWipFeatures;
}
