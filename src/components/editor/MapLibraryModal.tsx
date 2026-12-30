import { useState } from 'react';
import { Copy, Download, FolderOpen, Play, Plus, Trash2, Upload } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { FileInput, TextField } from '@/components/elements/InputControls';
import { ModalSheet } from '@/components/elements/ModalSheet';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { BattleMapId } from '@/engine/battle.types';
import {
  cloneBuiltinMapToCustom,
  createStarterCustomMap,
  parseCustomMapJsonForUi,
  serializeCustomMapJson,
  type CustomMapDocument,
} from '@/game/tacticsAdapter';
import { shareOrDownload } from '@/lib/shareOrDownload';

export interface MapLibraryModalProps {
  readonly open: boolean;
  readonly savedMaps: readonly CustomMapDocument[];
  readonly activeMapId: string;
  readonly onLoadMap: (map: CustomMapDocument) => void;
  readonly onPlayMap: (map: CustomMapDocument) => void;
  readonly onImportMap: (map: CustomMapDocument) => void;
  readonly onDeleteMap: (id: string) => void;
  readonly onClose: () => void;
}

const BUILTIN_CLONES: readonly { readonly id: BattleMapId; readonly label: string }[] = [
  { id: 'island-strait', label: 'Island Strait' },
  { id: 'crossroads', label: 'Crossroads' },
  { id: 'four-way-basin', label: 'Four-Way Basin' },
];

function makeMapId(prefix: string): string {
  return `${prefix}-${Date.now()}`;
}

function SavedMapsList({
  savedMaps,
  activeMapId,
  onLoadMap,
  onPlayMap,
  onDeleteMap,
  onClose,
}: {
  readonly savedMaps: readonly CustomMapDocument[];
  readonly activeMapId: string;
  readonly onLoadMap: (map: CustomMapDocument) => void;
  readonly onPlayMap: (map: CustomMapDocument) => void;
  readonly onDeleteMap: (id: string) => void;
  readonly onClose: () => void;
}) {
  if (savedMaps.length === 0) {
    return (
      <p data-testid="editor-library-empty" className="text-label text-muted-foreground">
        No saved maps yet. Paint a map and press Save to store it in your browser library.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {savedMaps.map((m) => (
        <article
          key={m.id}
          data-testid={`saved-map-row-${m.id}`}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-2.5"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-label font-bold text-foreground">{m.name}</p>
              {m.id === activeMapId ? (
                <StatusBadge tone="action" compact>
                  Editing
                </StatusBadge>
              ) : null}
            </div>
            <p className="font-mono text-label text-muted-foreground">
              {`${m.width}×${m.height} · ${m.playerOrder.length}P · ${m.properties.length} properties`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ActionButton
              size="sm"
              variant="outline"
              data-testid={`btn-load-map-${m.id}`}
              onClick={() => {
                onLoadMap(m);
                onClose();
              }}
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="default"
              data-testid={`btn-play-saved-${m.id}`}
              onClick={() => {
                onPlayMap(m);
                onClose();
              }}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Play</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="outline"
              aria-label={`Export ${m.name} JSON`}
              onClick={() => {
                const json = serializeCustomMapJson(m);
                const slug = m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'custom-map';
                shareOrDownload(new File([json], `${slug}.json`, { type: 'application/json' }));
              }}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            </ActionButton>
            <ActionButton
              size="sm"
              variant="ghost"
              data-testid={`btn-delete-map-${m.id}`}
              aria-label={`Delete ${m.name}`}
              onClick={() => onDeleteMap(m.id)}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
            </ActionButton>
          </div>
        </article>
      ))}
    </div>
  );
}

export function MapLibraryModal({
  open,
  savedMaps,
  activeMapId,
  onLoadMap,
  onPlayMap,
  onImportMap,
  onDeleteMap,
  onClose,
}: MapLibraryModalProps) {
  const [pasteJson, setPasteJson] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const runJsonImport = (text: string): void => {
    const parsed = parseCustomMapJsonForUi(text, makeMapId('import'));
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }
    setImportError(null);
    setPasteJson('');
    onImportMap(parsed.map);
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Custom Map Library & Import"
      description="Create a fresh map, remix a built-in map, manage IndexedDB saves, or import map JSON."
    >
      <div
        data-testid="map-library-modal"
        className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1"
      >
        <section className="flex flex-col gap-2">
          <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
            New Map / Remix Built-in
          </h3>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              size="sm"
              variant="default"
              data-testid="btn-new-starter-map"
              onClick={() => {
                onLoadMap(createStarterCustomMap(makeMapId('custom'), { nowMs: Date.now() }));
                onClose();
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New 2P Starter</span>
            </ActionButton>
            {BUILTIN_CLONES.map((b) => (
              <ActionButton
                key={b.id}
                size="sm"
                variant="outline"
                data-testid={`btn-clone-${b.id}`}
                onClick={() => {
                  onLoadMap(cloneBuiltinMapToCustom(b.id, makeMapId(b.id), Date.now()));
                  onClose();
                }}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{`Remix ${b.label}`}</span>
              </ActionButton>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
            {`Saved Maps (${savedMaps.length})`}
          </h3>
          <SavedMapsList
            savedMaps={savedMaps}
            activeMapId={activeMapId}
            onLoadMap={onLoadMap}
            onPlayMap={onPlayMap}
            onDeleteMap={onDeleteMap}
            onClose={onClose}
          />
        </section>

        <section className="flex flex-col gap-2 border-t border-border pt-3">
          <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
            Import Map JSON
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <FileInput
              accept=".json,application/json"
              triggerLabel="Upload JSON File"
              onChange={(file) => {
                void file.text().then(runJsonImport);
              }}
            />
          </div>
          <div className="flex items-center gap-2">
            <TextField
              ariaLabel="Paste custom map JSON"
              testId="input-import-map-json"
              placeholder='Paste exported JSON {"format":"tiny-strategy-custom-map",...}'
              value={pasteJson}
              onChange={setPasteJson}
            />
            <ActionButton
              size="sm"
              variant="secondary"
              data-testid="btn-import-map-json"
              disabled={!pasteJson.trim()}
              onClick={() => runJsonImport(pasteJson)}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import</span>
            </ActionButton>
          </div>
          {importError ? (
            <p data-testid="editor-import-error" className="text-label text-destructive">
              {importError}
            </p>
          ) : null}
        </section>
      </div>
    </ModalSheet>
  );
}
