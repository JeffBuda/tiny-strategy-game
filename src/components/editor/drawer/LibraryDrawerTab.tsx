import { useState } from 'react';
import { Copy, Download, FolderOpen, Play, Plus, Trash2, Upload } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { FileInput, TextField } from '@/components/elements/InputControls';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { ScrollableList } from '@/components/ui/ScrollableList';
import {
  cloneBuiltinMapToCustom,
  createStarterCustomMap,
  parseCustomMapJsonForUi,
  serializeCustomMapJson,
  type CustomMapDocument,
} from '@/game/tacticsAdapter';
import { shareOrDownload } from '@/lib/shareOrDownload';
import { BUILTIN_CLONES } from '../editorConstants';

export interface LibraryDrawerTabProps {
  readonly savedMaps: readonly CustomMapDocument[];
  readonly activeMapId: string;
  readonly onLoadMap: (map: CustomMapDocument) => void;
  readonly onPlayMap: (map: CustomMapDocument) => void;
  readonly onImportMap: (map: CustomMapDocument) => void;
  readonly onDeleteMap: (id: string) => void;
}

function makeMapId(prefix: string): string {
  return `${prefix}-${Date.now()}`;
}

function SavedMapsList({
  savedMaps,
  activeMapId,
  onLoadMap,
  onPlayMap,
  onDeleteMap,
}: {
  readonly savedMaps: readonly CustomMapDocument[];
  readonly activeMapId: string;
  readonly onLoadMap: (map: CustomMapDocument) => void;
  readonly onPlayMap: (map: CustomMapDocument) => void;
  readonly onDeleteMap: (id: string) => void;
}) {
  if (savedMaps.length === 0) {
    return (
      <p
        data-testid="editor-library-empty"
        className="rounded-xl border border-border bg-muted/30 p-3 text-label text-muted-foreground"
      >
        No saved maps yet. Paint a map and tap Save in the top HUD to store it here.
      </p>
    );
  }

  return (
    <ScrollableList
      aria-label="Saved custom maps"
      maxHeight="max-h-[32dvh]"
      className="space-y-2 pr-1"
    >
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
              className="h-9 min-h-[36px]"
              onClick={() => onLoadMap(m)}
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="default"
              data-testid={`btn-play-saved-${m.id}`}
              className="h-9 min-h-[36px]"
              onClick={() => onPlayMap(m)}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Play</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="outline"
              aria-label={`Export ${m.name} JSON`}
              className="h-9 min-h-[36px] w-9 p-0"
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
              className="h-9 min-h-[36px] w-9 p-0"
              onClick={() => onDeleteMap(m.id)}
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
            </ActionButton>
          </div>
        </article>
      ))}
    </ScrollableList>
  );
}

export function LibraryDrawerTab({
  savedMaps,
  activeMapId,
  onLoadMap,
  onPlayMap,
  onImportMap,
  onDeleteMap,
}: LibraryDrawerTabProps) {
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
  };

  return (
    <div data-testid="drawer-library-tab" className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <h3 className="text-label font-bold tracking-wide text-muted-foreground uppercase">
          New Map / Remix Built-in
        </h3>
        <div className="flex flex-wrap gap-2">
          <ActionButton
            size="sm"
            variant="default"
            data-testid="btn-new-starter-map"
            className="h-9 min-h-[36px]"
            onClick={() =>
              onLoadMap(createStarterCustomMap(makeMapId('custom'), { nowMs: Date.now() }))
            }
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
              className="h-9 min-h-[36px]"
              onClick={() => onLoadMap(cloneBuiltinMapToCustom(b.id, makeMapId(b.id), Date.now()))}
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
            className="h-11 min-h-[44px] shrink-0"
            onClick={() => runJsonImport(pasteJson)}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import</span>
          </ActionButton>
        </div>
        {importError ? (
          <p data-testid="editor-import-error" className="text-label text-danger">
            {importError}
          </p>
        ) : null}
      </section>
    </div>
  );
}
