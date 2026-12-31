import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Coins,
  FlipHorizontal2,
  Grid3X3,
  Play,
  Save,
} from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { MapEditorSession, MapValidationResult } from '@/game/tacticsAdapter';
import { EDITOR_CFG, symmetryToLabel } from './editorConstants';

export interface EditorTopHudProps {
  readonly session: MapEditorSession;
  readonly validation: MapValidationResult;
  readonly onBack: () => void;
  readonly onSave: () => void;
  readonly onPlayNow: () => void;
}

export function EditorTopHud({
  session,
  validation,
  onBack,
  onSave,
  onPlayNow,
}: EditorTopHudProps) {
  const { draft, symmetry, dirty } = session;
  const startingFunds = draft.startingFunds.p1 ?? EDITOR_CFG.defaultStartingFunds;
  const issueLabel =
    validation.errors.length === 1 ? '1 Issue' : `${validation.errors.length} Issues`;

  return (
    <header
      data-testid="editor-top-hud"
      className="z-30 shrink-0 border-b border-border bg-card/95 backdrop-blur-xs"
      style={{ paddingTop: 'var(--sat)' }}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <ActionButton
              size="sm"
              variant="outline"
              data-testid="btn-editor-back"
              aria-label="Back to battle"
              className="h-9 min-h-[36px] shrink-0 rounded-full px-2.5 sm:px-3"
              onClick={onBack}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Back</span>
            </ActionButton>

            <h1
              data-testid="editor-hud-title"
              className="truncate text-body font-bold text-foreground sm:text-title"
            >
              {draft.name || 'Untitled Map'}
            </h1>

            {dirty ? (
              <StatusBadge tone="caution" compact testId="editor-dirty-badge">
                Unsaved
              </StatusBadge>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <ActionButton
              size="sm"
              variant="secondary"
              data-testid="btn-editor-save"
              className="h-9 min-h-[36px] rounded-full px-3"
              onClick={onSave}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Save</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="default"
              data-testid="btn-editor-play"
              disabled={!validation.ok}
              className="h-9 min-h-[36px] rounded-full px-3"
              onClick={onPlayNow}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>Play</span>
            </ActionButton>
          </div>
        </div>

        <div
          aria-label="Map editor summary"
          className="flex flex-wrap items-center gap-1.5 text-label"
        >
          {validation.ok ? (
            <StatusBadge
              tone="success"
              compact
              testId="editor-validation-ok"
              className="inline-flex items-center gap-1"
            >
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              <span>{`Playable · ${validation.activePlayers.length}P`}</span>
            </StatusBadge>
          ) : (
            <StatusBadge
              tone="danger"
              compact
              testId="editor-validation-badge"
              className="inline-flex items-center gap-1"
            >
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              <span>{issueLabel}</span>
            </StatusBadge>
          )}

          <StatusBadge
            tone="neutral"
            compact
            testId="editor-size-badge"
            className="inline-flex items-center gap-1 font-mono"
          >
            <Grid3X3 className="h-3 w-3 text-primary" aria-hidden="true" />
            <span>{`${draft.width}×${draft.height}`}</span>
          </StatusBadge>

          <StatusBadge
            tone="neutral"
            compact
            testId="editor-props-badge"
            className="inline-flex items-center gap-1 font-mono"
          >
            <Building2 className="h-3 w-3 text-primary" aria-hidden="true" />
            <span>{`${draft.properties.length} Prop`}</span>
          </StatusBadge>

          <StatusBadge
            tone="neutral"
            compact
            testId="editor-funds-badge"
            className="inline-flex items-center gap-1 font-mono"
          >
            <Coins className="h-3 w-3 text-warning" aria-hidden="true" />
            <span>{`${startingFunds}G`}</span>
          </StatusBadge>

          {symmetry !== 'none' ? (
            <StatusBadge
              tone="action"
              compact
              testId="editor-symmetry-badge"
              className="inline-flex items-center gap-1"
            >
              <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
              <span>{`Mirror: ${symmetryToLabel(symmetry)}`}</span>
            </StatusBadge>
          ) : null}
        </div>
      </div>
    </header>
  );
}
