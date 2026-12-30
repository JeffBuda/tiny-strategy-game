import { useCallback } from 'react';
import type { FactionId } from '@/art/palette';
import { STATE_VISUALS } from '@/art/state-visuals.config';
import { ActionButton } from '@/components/elements/ActionButton';
import { ModalSheet } from '@/components/elements/ModalSheet';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { ProductionOptionView } from '@/hooks/useBattleDerived';
import { paintPixelGrid, ROSTER_UNITS } from './spriteRosterData';

export interface ProductionSheetProps {
  readonly open: boolean;
  readonly propertyId: string;
  readonly propertyLabel: string;
  readonly factionKey: FactionId;
  readonly funds: number;
  readonly options: readonly ProductionOptionView[];
  readonly onProduce: (propertyId: string, unitType: string) => void;
  readonly onClose: () => void;
}

const ROSTER_BY_ID = new Map(ROSTER_UNITS.map((u) => [u.id, u]));

function UnitSpriteThumb({
  unitType,
  faction,
}: {
  readonly unitType: string;
  readonly faction: FactionId;
}) {
  const bindCanvas = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const entry = ROSTER_BY_ID.get(unitType);
      const frame = entry?.states.idle?.[0];
      if (!ctx || !frame) return;
      paintPixelGrid(ctx, frame, faction, false, 1);
    },
    [faction, unitType]
  );

  return (
    <canvas
      ref={bindCanvas}
      width={STATE_VISUALS.tileSize}
      height={STATE_VISUALS.tileSize}
      aria-hidden="true"
      className="pixelated-canvas h-10 w-10 shrink-0 rounded-lg border border-border bg-[#1B1E2E]"
    />
  );
}

export function ProductionSheet({
  open,
  propertyId,
  propertyLabel,
  factionKey,
  funds,
  options,
  onProduce,
  onClose,
}: ProductionSheetProps) {
  return (
    <ModalSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={`Deploy from ${propertyLabel}`}
      description={`Available funds: ${funds}G`}
    >
      <div
        data-testid="production-sheet-list"
        className="flex max-h-[60dvh] flex-col gap-2 overflow-y-auto pr-1"
      >
        {options.map((opt) => (
          <div
            key={opt.unitType}
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 p-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <UnitSpriteThumb unitType={opt.unitType} faction={factionKey} />
              <div className="min-w-0">
                <p className="truncate text-body font-semibold text-foreground">{opt.name}</p>
                <p className="truncate text-label text-muted-foreground">
                  {`Move ${opt.move}${opt.primaryWeapon ? ` · ${opt.primaryWeapon}` : ' · Support/Transport'}`}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <StatusBadge
                tone={opt.affordable ? 'action' : 'neutral'}
                compact
                className="font-mono"
              >
                {`${opt.cost}G`}
              </StatusBadge>
              <ActionButton
                size="sm"
                variant={opt.affordable ? 'default' : 'outline'}
                disabled={!opt.affordable}
                data-testid={`btn-produce-${opt.unitType}`}
                onClick={() => onProduce(propertyId, opt.unitType)}
              >
                Build
              </ActionButton>
            </div>
          </div>
        ))}
      </div>
    </ModalSheet>
  );
}
