import { AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { SelectField, TextField } from '@/components/elements/InputControls';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { MapEditorSession, MapValidationResult } from '@/game/tacticsAdapter';
import {
  EDITOR_CFG,
  FUNDS_OPTIONS,
  HEIGHT_OPTIONS,
  ownerToLabel,
  WIDTH_OPTIONS,
} from '../editorConstants';

export interface MapSettingsDrawerTabProps {
  readonly session: MapEditorSession;
  readonly validation: MapValidationResult;
  readonly onNameChange: (name: string) => void;
  readonly onResize: (width: number, height: number) => void;
  readonly onFundsChange: (funds: number) => void;
  readonly onExport: () => void;
}

function ValidationReadinessCard({
  session,
  validation,
}: {
  readonly session: MapEditorSession;
  readonly validation: MapValidationResult;
}) {
  if (validation.ok) {
    return (
      <section className="flex flex-col gap-2 rounded-xl border border-success-border bg-success-bg p-3 text-label text-success">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{`Playable Map · ${validation.activePlayers.length} Players Ready`}</span>
          </span>
          <div className="flex flex-wrap gap-1">
            {validation.activePlayers.map((pid) => (
              <StatusBadge key={pid} tone="neutral" compact>
                {ownerToLabel(pid)}
              </StatusBadge>
            ))}
          </div>
        </div>
        {validation.warnings.length > 0 ? (
          <ul className="list-disc pl-5 text-warning">
            {validation.warnings.map((w) => (
              <li key={`${w.code}-${w.message}`}>{w.message}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            {`${session.draft.width}×${session.draft.height} grid · ${session.draft.properties.length} total properties`}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-1.5 rounded-xl border border-danger-border bg-danger-bg p-3 text-label text-danger">
      <p className="inline-flex items-center gap-1.5 font-bold">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Fix before playing:</span>
      </p>
      <ul className="list-disc pl-5">
        {validation.errors.map((err) => (
          <li key={`${err.code}-${err.message}`}>{err.message}</li>
        ))}
      </ul>
    </section>
  );
}

export function MapSettingsDrawerTab({
  session,
  validation,
  onNameChange,
  onResize,
  onFundsChange,
  onExport,
}: MapSettingsDrawerTabProps) {
  const { draft } = session;
  const currentFunds = String(draft.startingFunds.p1 ?? EDITOR_CFG.defaultStartingFunds);

  return (
    <div data-testid="drawer-map-tab" className="flex flex-col gap-4">
      <ValidationReadinessCard session={session} validation={validation} />

      <section className="flex flex-col gap-2">
        <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
          Map Name
        </h3>
        <TextField
          ariaLabel="Custom map name"
          testId="input-editor-map-name"
          value={draft.name}
          placeholder="Map name"
          onChange={onNameChange}
        />
      </section>

      <section className="grid grid-cols-3 gap-2">
        <div className="flex flex-col gap-1">
          <span className="text-label font-semibold text-muted-foreground">Width</span>
          <SelectField
            ariaLabel="Map width"
            value={String(draft.width)}
            options={WIDTH_OPTIONS}
            onChange={(val) => onResize(Number(val), draft.height)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-label font-semibold text-muted-foreground">Height</span>
          <SelectField
            ariaLabel="Map height"
            value={String(draft.height)}
            options={HEIGHT_OPTIONS}
            onChange={(val) => onResize(draft.width, Number(val))}
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-label font-semibold text-muted-foreground">Starting Funds</span>
          <SelectField
            ariaLabel="Starting funds"
            value={currentFunds}
            options={FUNDS_OPTIONS}
            onChange={(val) => onFundsChange(Number(val))}
          />
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <span className="text-label text-muted-foreground">
          Download or share a JSON backup of this custom map.
        </span>
        <ActionButton
          size="sm"
          variant="outline"
          data-testid="btn-editor-export"
          className="h-10 min-h-[40px]"
          onClick={onExport}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Export JSON</span>
        </ActionButton>
      </section>
    </div>
  );
}
