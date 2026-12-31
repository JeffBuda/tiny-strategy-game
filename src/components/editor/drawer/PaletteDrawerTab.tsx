import { SpritePreviewBadge } from '@/components/battle/SpritePreviewBadge';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { BattleThemeId } from '@/engine/battle.types';
import {
  getAllTerrainHelpCards,
  type EditorPropertyOwner,
  type MapEditorSession,
} from '@/game/tacticsAdapter';
import {
  EDITOR_OWNERS,
  ownerToFaction,
  PROPERTY_TERRAINS,
  type EditorCanvasMode,
} from '../editorConstants';

export interface PaletteDrawerTabProps {
  readonly themeId: BattleThemeId;
  readonly session: MapEditorSession;
  readonly canvasMode: EditorCanvasMode;
  readonly onSelectTerrain: (id: string) => void;
  readonly onSelectOwner: (owner: EditorPropertyOwner) => void;
}

export function PaletteDrawerTab({
  themeId,
  session,
  canvasMode,
  onSelectTerrain,
  onSelectOwner,
}: PaletteDrawerTabProps) {
  const terrains = getAllTerrainHelpCards(themeId);
  const properties = terrains.filter((t) => PROPERTY_TERRAINS.has(t.id));
  const landscape = terrains.filter((t) => !PROPERTY_TERRAINS.has(t.id));
  const isPropertySelected = PROPERTY_TERRAINS.has(session.selectedTerrain);
  const factionKey = ownerToFaction(session.selectedOwner);
  const isActiveBrush = canvasMode === 'paint' && session.tool !== 'eraser';

  return (
    <div
      data-testid="drawer-palette-tab"
      aria-label="Terrain and property brush palette"
      className="flex flex-col gap-4"
    >
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
            Property Owner
          </h3>
          {session.symmetry !== 'none' && isPropertySelected ? (
            <StatusBadge tone="action" compact>
              Mirrors opposing faction automatically
            </StatusBadge>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Property owner faction">
          {EDITOR_OWNERS.map((o) => (
            <ActionButton
              key={o.label}
              size="sm"
              variant={session.selectedOwner === o.id ? 'default' : 'outline'}
              aria-pressed={session.selectedOwner === o.id}
              data-testid={`btn-owner-${o.id ?? 'neutral'}`}
              className="h-9 min-h-[36px]"
              onClick={() => onSelectOwner(o.id)}
            >
              {o.label}
            </ActionButton>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
          Properties
        </h3>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-5">
          {properties.map((t) => {
            const active = isActiveBrush && session.selectedTerrain === t.id;
            return (
              <ActionButton
                key={t.id}
                size="sm"
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                data-testid={`btn-terrain-${t.id}`}
                className="h-11 min-h-[44px] justify-start gap-2 px-2.5"
                onClick={() => onSelectTerrain(t.id)}
              >
                <SpritePreviewBadge kind="terrain" id={t.id} faction={factionKey} label={t.label} />
                <span className="truncate">{t.label}</span>
              </ActionButton>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
          Landscape & Silo
        </h3>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-5">
          {landscape.map((t) => {
            const active = isActiveBrush && session.selectedTerrain === t.id;
            return (
              <ActionButton
                key={t.id}
                size="sm"
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                data-testid={`btn-terrain-${t.id}`}
                className="h-11 min-h-[44px] justify-start gap-2 px-2.5"
                onClick={() => onSelectTerrain(t.id)}
              >
                <SpritePreviewBadge kind="terrain" id={t.id} faction="neutral" label={t.label} />
                <span className="truncate">{t.label}</span>
              </ActionButton>
            );
          })}
        </div>
      </section>
    </div>
  );
}
