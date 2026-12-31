import { ChevronDown, FolderOpen, Map, Palette, SlidersHorizontal } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { EditorSymmetry } from '@/game/tacticsAdapter';
import { symmetryToLabel } from './editorConstants';

export type EditorDrawerTabId = 'palette' | 'tools' | 'map' | 'library';

export interface EditorBottomDrawerSheetProps {
  readonly activeTab: EditorDrawerTabId | null;
  readonly onClose: () => void;
  readonly paletteContent: React.ReactNode;
  readonly toolsContent: React.ReactNode;
  readonly mapContent: React.ReactNode;
  readonly libraryContent: React.ReactNode;
}

export interface EditorBottomDrawerNavProps {
  readonly activeTab: EditorDrawerTabId | null;
  readonly symmetry: EditorSymmetry;
  readonly validationErrorCount: number;
  readonly savedMapCount: number;
  readonly onSelectTab: (tab: EditorDrawerTabId | null) => void;
}

interface EditorDrawerTabMeta {
  readonly id: EditorDrawerTabId;
  readonly label: string;
  readonly title: string;
  readonly icon: React.ComponentType<{
    readonly className?: string;
    readonly 'aria-hidden'?: boolean | 'true' | 'false';
  }>;
}

const EDITOR_DRAWER_TABS: readonly EditorDrawerTabMeta[] = [
  { id: 'palette', label: 'Palette', title: 'Terrain & Property Palette', icon: Palette },
  { id: 'tools', label: 'Tools', title: 'Symmetry & Canvas Tools', icon: SlidersHorizontal },
  { id: 'map', label: 'Map', title: 'Map Settings & Readiness', icon: Map },
  { id: 'library', label: 'Library', title: 'Custom Map Library & Import', icon: FolderOpen },
];

function renderEditorTabBody(
  activeTab: EditorDrawerTabId,
  props: Pick<
    EditorBottomDrawerSheetProps,
    'paletteContent' | 'toolsContent' | 'mapContent' | 'libraryContent'
  >
): React.ReactNode {
  switch (activeTab) {
    case 'palette':
      return props.paletteContent;
    case 'tools':
      return props.toolsContent;
    case 'map':
      return props.mapContent;
    case 'library':
      return props.libraryContent;
  }
}

function resolveTabBadge(
  tabId: EditorDrawerTabId,
  symmetry: EditorSymmetry,
  validationErrorCount: number,
  savedMapCount: number
): { readonly text: string; readonly tone: 'action' | 'danger' } | null {
  if (tabId === 'tools' && symmetry !== 'none') {
    return { text: symmetryToLabel(symmetry), tone: 'action' };
  }
  if (tabId === 'map' && validationErrorCount > 0) {
    return { text: String(validationErrorCount), tone: 'danger' };
  }
  if (tabId === 'library' && savedMapCount > 0) {
    return { text: String(savedMapCount), tone: 'action' };
  }
  return null;
}

export function EditorBottomDrawerSheet({
  activeTab,
  onClose,
  paletteContent,
  toolsContent,
  mapContent,
  libraryContent,
}: EditorBottomDrawerSheetProps) {
  const activeMeta = activeTab ? EDITOR_DRAWER_TABS.find((t) => t.id === activeTab) : null;
  if (!activeTab || !activeMeta) return null;

  return (
    <div
      data-testid="editor-drawer-overlay"
      className="pointer-events-auto absolute inset-0 z-30 flex flex-col justify-end"
    >
      <ActionButton
        variant="ghost"
        aria-label="Close bottom drawer"
        data-testid="editor-drawer-backdrop"
        className="min-h-0 flex-1 rounded-none bg-background/50 p-0 backdrop-blur-[1px] hover:bg-background/55"
        onClick={onClose}
      />
      <section
        id="editor-drawer-sheet"
        aria-label={activeMeta.title}
        data-testid="editor-drawer-sheet"
        className="drawer-slide-up mx-auto flex max-h-[75%] w-full max-w-4xl flex-col rounded-t-2xl border-x border-t border-border bg-card shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-2">
          <div className="flex items-center gap-2">
            <span className="h-1 w-8 rounded-full bg-muted-foreground/40" aria-hidden="true" />
            <h2 className="text-body font-bold text-foreground">{activeMeta.title}</h2>
          </div>
          <ActionButton
            size="sm"
            variant="ghost"
            data-testid="btn-editor-drawer-collapse"
            aria-label="Close drawer"
            className="h-9 min-h-[36px]"
            onClick={onClose}
          >
            <span>Close</span>
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </ActionButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {renderEditorTabBody(activeTab, {
            paletteContent,
            toolsContent,
            mapContent,
            libraryContent,
          })}
        </div>
      </section>
    </div>
  );
}

export function EditorBottomDrawerNav({
  activeTab,
  symmetry,
  validationErrorCount,
  savedMapCount,
  onSelectTab,
}: EditorBottomDrawerNavProps) {
  return (
    <nav
      aria-label="Map editor drawer navigation"
      data-testid="editor-drawer-bar"
      className="z-40 shrink-0 border-t border-border bg-card/98 backdrop-blur-xs"
      style={{ paddingBottom: 'var(--sab)' }}
    >
      <div className="mx-auto grid w-full max-w-4xl grid-cols-4 gap-1 px-2 py-1.5">
        {EDITOR_DRAWER_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const badge = resolveTabBadge(tab.id, symmetry, validationErrorCount, savedMapCount);
          return (
            <ActionButton
              key={tab.id}
              size="sm"
              variant={isActive ? 'default' : 'ghost'}
              data-testid={`editor-drawer-tab-${tab.id}`}
              aria-expanded={isActive}
              aria-controls={isActive ? 'editor-drawer-sheet' : undefined}
              className="h-11 min-h-[44px] gap-1.5 rounded-xl px-2 text-label font-semibold transition-none"
              onClick={() => onSelectTab(isActive ? null : tab.id)}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
              {badge ? (
                <StatusBadge
                  tone={isActive ? 'neutral' : badge.tone}
                  compact
                  className="hidden sm:inline-flex"
                >
                  {badge.text}
                </StatusBadge>
              ) : null}
            </ActionButton>
          );
        })}
      </div>
    </nav>
  );
}
