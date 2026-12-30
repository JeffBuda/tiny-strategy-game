import { useMemo } from 'react';
import type { BattleState } from '@/engine/battle.types';
import { deriveBattleView, type BattleDerivedView } from '@/game/tacticsAdapter';

export type {
  BattleDerivedView,
  CargoPassengerView,
  PlayerScoreView,
  ProductionOptionView,
  WeatherOptionView,
} from '@/game/tacticsAdapter';

export function useBattleDerived(battle: BattleState): BattleDerivedView {
  return useMemo(() => deriveBattleView(battle), [battle]);
}
