import { CheckCircle2, Circle, GraduationCap, Play } from 'lucide-react';
import { SpritePreviewBadge } from '@/components/battle/SpritePreviewBadge';
import { ActionButton } from '@/components/elements/ActionButton';
import { ModalSheet } from '@/components/elements/ModalSheet';
import { ProgressMeter } from '@/components/elements/ProgressMeter';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { BattleThemeId } from '@/engine/battle.types';
import {
  getTerrainHelpCard,
  getUnitHelpCard,
  TUTORIAL_MISSIONS,
  type TutorialMissionDef,
  type TutorialMissionId,
} from '@/game/tacticsAdapter';

export interface TutorialCampaignModalProps {
  readonly open: boolean;
  readonly themeId: BattleThemeId;
  readonly completedMissionIds: readonly TutorialMissionId[];
  readonly activeMissionId: TutorialMissionId | null;
  readonly onSelectMission: (missionId: TutorialMissionId) => void;
  readonly onExitTutorial: () => void;
  readonly onClose: () => void;
}

function MissionCard({
  mission,
  themeId,
  completed,
  isActive,
  onSelect,
}: {
  readonly mission: TutorialMissionDef;
  readonly themeId: BattleThemeId;
  readonly completed: boolean;
  readonly isActive: boolean;
  readonly onSelect: () => void;
}) {
  return (
    <article
      data-testid={`tutorial-mission-card-${mission.order}`}
      className="flex flex-col gap-2 rounded-xl border border-border bg-muted/40 p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          {completed ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-body font-bold text-foreground">
                {`${mission.order}. ${mission.title}`}
              </h3>
              {completed ? (
                <StatusBadge tone="success" compact>
                  Cleared
                </StatusBadge>
              ) : null}
              {isActive ? (
                <StatusBadge tone="action" compact>
                  Active
                </StatusBadge>
              ) : null}
              {mission.fogOfWar ? (
                <StatusBadge tone="caution" compact>
                  FoW
                </StatusBadge>
              ) : null}
            </div>
            <p className="text-label text-muted-foreground">{mission.subtitle}</p>
          </div>
        </div>

        <ActionButton
          size="sm"
          variant={completed ? 'outline' : 'default'}
          data-testid={`btn-start-tutorial-${mission.order}`}
          onClick={onSelect}
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{completed ? 'Replay' : 'Play'}</span>
        </ActionButton>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {mission.introducedUnits.map((unitType) => {
          const card = getUnitHelpCard(themeId, unitType);
          return (
            <span
              key={unitType}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-1.5 py-0.5 text-label text-foreground"
            >
              <SpritePreviewBadge kind="unit" id={unitType} label={card?.name ?? unitType} />
              <span>{card?.shortName ?? unitType}</span>
            </span>
          );
        })}
        {mission.introducedTerrains.map((terrainType) => {
          const card = getTerrainHelpCard(themeId, terrainType);
          return (
            <span
              key={terrainType}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-1.5 py-0.5 text-label text-muted-foreground"
            >
              <SpritePreviewBadge
                kind="terrain"
                id={terrainType}
                label={card?.label ?? terrainType}
              />
              <span>{card?.label ?? terrainType}</span>
            </span>
          );
        })}
      </div>
    </article>
  );
}

export function TutorialCampaignModal({
  open,
  themeId,
  completedMissionIds,
  activeMissionId,
  onSelectMission,
  onExitTutorial,
  onClose,
}: TutorialCampaignModalProps) {
  const completedCount = completedMissionIds.length;
  const totalCount = TUTORIAL_MISSIONS.length;

  return (
    <ModalSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Tactical Tutorial Campaign"
      description="Master all 24 units and 15 terrains across 7 graduated field missions. Pick any mission in any order."
    >
      <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto pr-1">
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="mb-1.5 flex items-center justify-between text-label font-semibold">
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <GraduationCap className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Campaign Progress</span>
            </span>
            <span data-testid="tutorial-campaign-progress" className="font-mono text-primary">
              {`${completedCount}/${totalCount} Cleared`}
            </span>
          </div>
          <ProgressMeter
            label="Tutorial missions cleared"
            value={completedCount}
            max={totalCount}
          />
        </div>

        <div className="flex flex-col gap-2">
          {TUTORIAL_MISSIONS.map((mission) => (
            <MissionCard
              key={mission.id}
              mission={mission}
              themeId={themeId}
              completed={completedMissionIds.includes(mission.id)}
              isActive={activeMissionId === mission.id}
              onSelect={() => {
                onSelectMission(mission.id);
                onClose();
              }}
            />
          ))}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-2">
          {activeMissionId ? (
            <ActionButton
              size="sm"
              variant="outline"
              data-testid="btn-tutorial-return-skirmish"
              onClick={() => {
                onExitTutorial();
                onClose();
              }}
            >
              Return to Skirmish
            </ActionButton>
          ) : null}
          <ActionButton size="sm" variant="secondary" onClick={onClose}>
            Close
          </ActionButton>
        </div>
      </div>
    </ModalSheet>
  );
}
