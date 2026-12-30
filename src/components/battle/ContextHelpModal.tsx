import { useState } from 'react';
import { BookOpen, Compass, Shield } from 'lucide-react';
import { SpritePreviewBadge } from '@/components/battle/SpritePreviewBadge';
import { ActionButton } from '@/components/elements/ActionButton';
import { ModalSheet } from '@/components/elements/ModalSheet';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { ElementalTabs, type TabItem } from '@/components/elements/Tabs';
import type { BattleState } from '@/engine/battle.types';
import {
  getAllTerrainHelpCards,
  getAllUnitHelpCards,
  getTerrainHelpCard,
  getUnitHelpCard,
  HELP_TOPICS,
  type TerrainHelpCard,
  type TutorialEvaluation,
  type TutorialMissionDef,
  type UnitHelpCard,
} from '@/game/tacticsAdapter';
import type { BattleDerivedView } from '@/hooks/useBattleDerived';

export interface ContextHelpModalProps {
  readonly open: boolean;
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly activeMission: TutorialMissionDef | null;
  readonly tutorialEval: TutorialEvaluation | null;
  readonly onOpenTutorialCampaign: () => void;
  readonly onClose: () => void;
}

function UnitContextSection({ unitCard }: { readonly unitCard: UnitHelpCard | null }) {
  return (
    <section className="rounded-xl border border-border bg-muted/40 p-3">
      <h3 className="mb-2 inline-flex items-center gap-1.5 text-label font-bold tracking-wide text-muted-foreground uppercase">
        <Compass className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        <span>Selected / Inspected Unit</span>
      </h3>
      {unitCard ? (
        <div className="flex items-start gap-3">
          <SpritePreviewBadge kind="unit" id={unitCard.id} scale={2} label={unitCard.name} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-body font-bold text-foreground">{unitCard.name}</p>
              <StatusBadge tone="neutral" compact>
                {unitCard.domain.toUpperCase()}
              </StatusBadge>
            </div>
            <p className="font-mono text-label text-muted-foreground">
              {`${unitCard.cost}G · MV ${unitCard.move} · RNG ${unitCard.rangeLabel} · VIS ${unitCard.vision} · AMMO ${unitCard.maxAmmoLabel}`}
            </p>
            {unitCard.notes ? (
              <p className="mt-1 text-label text-foreground">{unitCard.notes}</p>
            ) : null}
            {unitCard.abilities.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {unitCard.abilities.map((ab) => (
                  <StatusBadge key={ab} tone="action" compact>
                    {ab}
                  </StatusBadge>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-label text-muted-foreground">
          Tap any unit on the board to see its full tactical profile, range, vision, and special
          abilities right here.
        </p>
      )}
    </section>
  );
}

function TerrainContextSection({ terrainCard }: { readonly terrainCard: TerrainHelpCard | null }) {
  if (!terrainCard) return null;
  return (
    <section className="rounded-xl border border-border bg-muted/40 p-3">
      <h3 className="mb-2 inline-flex items-center gap-1.5 text-label font-bold tracking-wide text-muted-foreground uppercase">
        <Shield className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        <span>Inspected Terrain</span>
      </h3>
      <div className="flex items-start gap-3">
        <SpritePreviewBadge
          kind="terrain"
          id={terrainCard.id}
          scale={2}
          label={terrainCard.label}
        />
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold text-foreground">
            {`${terrainCard.label} · DEF ${terrainCard.defenseStars > 0 ? '★'.repeat(terrainCard.defenseStars) : '—'}`}
          </p>
          <p className="mt-1 text-label text-muted-foreground">
            {terrainCard.traits.length > 0
              ? terrainCard.traits.join(' · ')
              : 'Standard tactical terrain tile.'}
          </p>
        </div>
      </div>
    </section>
  );
}

function ContextNowTab({
  battle,
  derived,
  activeMission,
  tutorialEval,
}: {
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly activeMission: TutorialMissionDef | null;
  readonly tutorialEval: TutorialEvaluation | null;
}) {
  const unitCard = derived.inspectedUnit
    ? getUnitHelpCard(battle.themeId, derived.inspectedUnit.type)
    : null;
  const terrainCard = getTerrainHelpCard(battle.themeId, derived.cursorTerrainId);

  return (
    <div data-testid="help-context-tab" className="flex flex-col gap-3">
      {activeMission ? (
        <section className="rounded-xl border border-primary/40 bg-primary/5 p-3">
          <p className="text-label font-bold text-primary">
            {`Active Mission ${activeMission.order}: ${activeMission.title}`}
          </p>
          {tutorialEval?.nextHint ? (
            <p className="mt-1 text-label font-semibold text-foreground">
              {`Next step: ${tutorialEval.nextHint}`}
            </p>
          ) : null}
          <ul className="mt-2 flex flex-col gap-1 text-label text-muted-foreground">
            {activeMission.tips.map((tip) => (
              <li key={tip}>{`• ${tip}`}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <UnitContextSection unitCard={unitCard} />
      <TerrainContextSection terrainCard={terrainCard} />
    </div>
  );
}

function RulesTab() {
  return (
    <div data-testid="help-rules-tab" className="flex flex-col gap-2">
      {HELP_TOPICS.map((topic) => (
        <article key={topic.id} className="rounded-xl border border-border bg-muted/40 p-3">
          <h3 className="inline-flex items-center gap-1.5 text-label font-bold text-foreground">
            <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{topic.title}</span>
          </h3>
          <p className="mt-1 text-label text-muted-foreground">{topic.summary}</p>
        </article>
      ))}
    </div>
  );
}

function UnitsManualTab({ battle }: { readonly battle: BattleState }) {
  const units = getAllUnitHelpCards(battle.themeId);
  return (
    <div data-testid="help-units-tab" className="grid gap-2 sm:grid-cols-2">
      {units.map((u) => (
        <div
          key={u.id}
          className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-2"
        >
          <SpritePreviewBadge kind="unit" id={u.id} label={u.name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-label font-bold text-foreground">{u.name}</p>
            <p className="font-mono text-label text-muted-foreground">
              {`${u.cost}G · MV ${u.move} · RNG ${u.rangeLabel} · VIS ${u.vision}`}
            </p>
            {u.abilities.length > 0 ? (
              <p className="truncate text-label text-primary">{u.abilities.join(' · ')}</p>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function TerrainManualTab({ battle }: { readonly battle: BattleState }) {
  const terrains = getAllTerrainHelpCards(battle.themeId);
  return (
    <div data-testid="help-terrain-tab" className="grid gap-2 sm:grid-cols-2">
      {terrains.map((t) => (
        <div
          key={t.id}
          className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-2"
        >
          <SpritePreviewBadge kind="terrain" id={t.id} label={t.label} />
          <div className="min-w-0 flex-1">
            <p className="text-label font-bold text-foreground">
              {`${t.label} ${t.defenseStars > 0 ? '★'.repeat(t.defenseStars) : ''}`}
            </p>
            <p className="text-label text-muted-foreground">
              {t.traits.length > 0 ? t.traits.join(' · ') : 'Open terrain'}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ContextHelpModal({
  open,
  battle,
  derived,
  activeMission,
  tutorialEval,
  onOpenTutorialCampaign,
  onClose,
}: ContextHelpModalProps) {
  const [tab, setTab] = useState('context');
  const items: readonly TabItem[] = [
    {
      value: 'context',
      label: 'Right Now',
      content: (
        <ContextNowTab
          battle={battle}
          derived={derived}
          activeMission={activeMission}
          tutorialEval={tutorialEval}
        />
      ),
    },
    { value: 'rules', label: 'Rules', content: <RulesTab /> },
    { value: 'units', label: 'Units (24)', content: <UnitsManualTab battle={battle} /> },
    { value: 'terrain', label: 'Terrain (15)', content: <TerrainManualTab battle={battle} /> },
  ];

  return (
    <ModalSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Tactical Field Manual & Help"
      description="Context-sensitive intel for the selected unit, terrain, and active battle rules."
    >
      <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto pr-1">
        <ElementalTabs
          value={tab}
          onValueChange={setTab}
          items={items}
          ariaLabel="Help and Field Manual sections"
        />

        <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-2">
          <ActionButton
            size="sm"
            variant="outline"
            data-testid="btn-help-open-tutorial"
            onClick={() => {
              onClose();
              onOpenTutorialCampaign();
            }}
          >
            Open Tutorial Campaign
          </ActionButton>
          <ActionButton size="sm" variant="default" data-testid="btn-help-close" onClick={onClose}>
            Close
          </ActionButton>
        </div>
      </div>
    </ModalSheet>
  );
}
