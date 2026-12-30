import {
  Download,
  GraduationCap,
  PenTool,
  RotateCcw,
  SlidersHorizontal,
  Trophy,
} from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { BattleState } from '@/engine/battle.types';
import type { BattleDerivedView } from '@/hooks/useBattleDerived';

export interface GameDrawerTabProps {
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly tutorialCompletedCount: number;
  readonly tutorialTotalCount: number;
  readonly isInTutorial: boolean;
  readonly onOpenMatchSetup: () => void;
  readonly onOpenTutorial: () => void;
  readonly onOpenMapEditor: () => void;
  readonly onReset: () => void;
  readonly onExportReplay: () => void;
}

export function GameDrawerTab({
  battle,
  derived,
  tutorialCompletedCount,
  tutorialTotalCount,
  isInTutorial,
  onOpenMatchSetup,
  onOpenTutorial,
  onOpenMapEditor,
  onReset,
  onExportReplay,
}: GameDrawerTabProps) {
  return (
    <div className="flex flex-col gap-3" data-testid="drawer-game-tab">
      <section className="rounded-xl border border-border bg-muted/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-body font-bold text-foreground">{battle.mapName}</p>
            <p className="text-label text-muted-foreground">
              {`Day ${battle.tactical.turn} · ${derived.weatherLabel}${
                battle.tactical.fogOfWar ? ' · Fog of War' : ''
              }${!battle.tactical.luckEnabled ? ' · Chess Mode' : ''}`}
            </p>
          </div>
          <StatusBadge tone="neutral" compact className="inline-flex items-center gap-1">
            <Trophy className="h-3 w-3 text-warning" aria-hidden="true" />
            <span>{`${derived.mapWidth}×${derived.mapHeight}`}</span>
          </StatusBadge>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {derived.playerScores.map((p) => (
            <StatusBadge
              key={p.playerId}
              tone={
                p.eliminated
                  ? 'neutral'
                  : p.playerId === derived.activePlayerId
                    ? 'action'
                    : 'neutral'
              }
              compact
              className="font-mono"
            >
              {`${p.label}: ${p.score}${p.eliminated ? ' (Out)' : ''}`}
            </StatusBadge>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <ActionButton
          size="sm"
          variant="default"
          data-testid="btn-match-setup"
          aria-label="New Match Setup"
          onClick={onOpenMatchSetup}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>New Match</span>
        </ActionButton>

        <ActionButton
          size="sm"
          variant={isInTutorial ? 'default' : 'outline'}
          data-testid="btn-open-tutorial"
          onClick={onOpenTutorial}
        >
          <GraduationCap className="h-4 w-4" aria-hidden="true" />
          <span>{`Tutorial (${tutorialCompletedCount}/${tutorialTotalCount})`}</span>
        </ActionButton>

        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-open-map-editor"
          aria-label="Open Map Editor"
          onClick={onOpenMapEditor}
        >
          <PenTool className="h-4 w-4" aria-hidden="true" />
          <span>Map Editor</span>
        </ActionButton>

        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-battle-reset"
          aria-label="Reset Match"
          onClick={onReset}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Reset Match</span>
        </ActionButton>

        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-game-export-replay"
          onClick={onExportReplay}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Export Replay</span>
        </ActionButton>
      </div>
    </div>
  );
}
