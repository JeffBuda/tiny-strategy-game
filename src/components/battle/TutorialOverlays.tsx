import { BookOpen, CheckCircle2, Sparkles } from 'lucide-react';
import { SpritePreviewBadge } from '@/components/battle/SpritePreviewBadge';
import { ActionButton } from '@/components/elements/ActionButton';
import { ModalSheet } from '@/components/elements/ModalSheet';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { BattleThemeId } from '@/engine/battle.types';
import {
  getTerrainHelpCard,
  getUnitHelpCard,
  type TutorialMissionDef,
  type TutorialPopupDef,
} from '@/game/tacticsAdapter';

export interface TutorialBriefingModalProps {
  readonly open: boolean;
  readonly mission: TutorialMissionDef;
  readonly themeId: BattleThemeId;
  readonly onDeploy: () => void;
}

export function TutorialBriefingModal({
  open,
  mission,
  themeId,
  onDeploy,
}: TutorialBriefingModalProps) {
  return (
    <ModalSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onDeploy();
      }}
      title={`Mission ${mission.order}: ${mission.title}`}
      description={mission.subtitle}
    >
      <div
        data-testid="tutorial-briefing-modal"
        className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto pr-1"
      >
        <p className="text-body text-foreground">{mission.briefing}</p>

        {mission.introducedUnits.length > 0 ? (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
              New Units Introduced
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {mission.introducedUnits.map((unitType) => {
                const card = getUnitHelpCard(themeId, unitType);
                if (!card) return null;
                return (
                  <div
                    key={unitType}
                    className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/50 p-2.5"
                  >
                    <SpritePreviewBadge kind="unit" id={unitType} scale={2} label={card.name} />
                    <div className="min-w-0 flex-1">
                      <p className="text-label font-bold text-foreground">{card.name}</p>
                      <p className="font-mono text-label text-muted-foreground">
                        {`${card.cost}G · MV ${card.move} · RNG ${card.rangeLabel} · VIS ${card.vision}`}
                      </p>
                      {card.abilities.length > 0 ? (
                        <p className="text-label text-primary">{card.abilities.join(' · ')}</p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {mission.introducedTerrains.length > 0 ? (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
              New Terrain Introduced
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {mission.introducedTerrains.map((terrainType) => {
                const card = getTerrainHelpCard(themeId, terrainType);
                if (!card) return null;
                return (
                  <div
                    key={terrainType}
                    className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/50 p-2.5"
                  >
                    <SpritePreviewBadge
                      kind="terrain"
                      id={terrainType}
                      scale={2}
                      label={card.label}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-label font-bold text-foreground">
                        {`${card.label} ${card.defenseStars > 0 ? '★'.repeat(card.defenseStars) : ''}`}
                      </p>
                      <p className="text-label text-muted-foreground">
                        {card.traits.length > 0 ? card.traits.join(' · ') : 'Open tactical terrain'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <section className="rounded-xl border border-border bg-card p-3">
          <h3 className="mb-1.5 inline-flex items-center gap-1.5 text-label font-bold tracking-wide text-muted-foreground uppercase">
            <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Mission Objectives</span>
          </h3>
          <ul className="flex flex-col gap-1 text-label text-foreground">
            {mission.objectives.map((obj) => (
              <li key={obj.id} className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>{obj.label}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="flex justify-end pt-1">
          <ActionButton variant="default" data-testid="btn-tutorial-deploy" onClick={onDeploy}>
            Deploy Forces
          </ActionButton>
        </div>
      </div>
    </ModalSheet>
  );
}

export interface TutorialPopupModalProps {
  readonly popup: TutorialPopupDef | null;
  readonly themeId: BattleThemeId;
  readonly onDismiss: () => void;
}

function PopupVisualSprites({
  popup,
  unitName,
  terrainLabel,
}: {
  readonly popup: TutorialPopupDef;
  readonly unitName: string;
  readonly terrainLabel: string;
}) {
  return (
    <>
      {popup.focusUnitType ? (
        <SpritePreviewBadge kind="unit" id={popup.focusUnitType} scale={2} label={unitName} />
      ) : null}
      {popup.focusTerrainType ? (
        <SpritePreviewBadge
          kind="terrain"
          id={popup.focusTerrainType}
          scale={2}
          label={terrainLabel}
        />
      ) : null}
    </>
  );
}

function resolvePopupUnit(
  unitType: string | undefined,
  themeId: BattleThemeId
): { readonly unitName: string; readonly abilities: readonly string[] } {
  if (!unitType) return { unitName: '', abilities: [] };
  const card = getUnitHelpCard(themeId, unitType);
  return { unitName: card?.name ?? unitType, abilities: card?.abilities ?? [] };
}

function resolvePopupTerrainLabel(terrainType: string | undefined, themeId: BattleThemeId): string {
  if (!terrainType) return '';
  return getTerrainHelpCard(themeId, terrainType)?.label ?? terrainType;
}

export function TutorialPopupModal({ popup, themeId, onDismiss }: TutorialPopupModalProps) {
  if (!popup) return null;
  const { unitName, abilities } = resolvePopupUnit(popup.focusUnitType, themeId);
  const terrainLabel = resolvePopupTerrainLabel(popup.focusTerrainType, themeId);

  return (
    <ModalSheet
      open
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
      title={popup.title}
      description="Field Tip"
    >
      <div data-testid="tutorial-popup-modal" className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <PopupVisualSprites popup={popup} unitName={unitName} terrainLabel={terrainLabel} />
          <p className="text-body text-foreground">{popup.body}</p>
        </div>

        {abilities.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {abilities.map((ab) => (
              <StatusBadge key={ab} tone="action" compact>
                <Sparkles className="mr-1 inline h-3 w-3" aria-hidden="true" />
                {ab}
              </StatusBadge>
            ))}
          </div>
        ) : null}

        <div className="flex justify-end">
          <ActionButton
            variant="default"
            size="sm"
            data-testid="btn-tutorial-popup-ok"
            onClick={onDismiss}
          >
            Got it
          </ActionButton>
        </div>
      </div>
    </ModalSheet>
  );
}
