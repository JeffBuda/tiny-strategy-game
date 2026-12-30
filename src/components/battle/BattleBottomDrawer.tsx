import { ChevronDown, Gamepad2, ScrollText, Shield, Terminal } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';

export type BattleDrawerTabId = 'units' | 'game' | 'log' | 'debug';

export interface BattleBottomDrawerSheetProps {
  readonly activeTab: BattleDrawerTabId | null;
  readonly onClose: () => void;
  readonly unitsContent: React.ReactNode;
  readonly gameContent: React.ReactNode;
  readonly logContent: React.ReactNode;
  readonly debugContent: React.ReactNode;
}

export interface BattleBottomDrawerNavProps {
  readonly activeTab: BattleDrawerTabId | null;
  readonly readyUnitCount: number;
  readonly battleLogCount: number;
  readonly onSelectTab: (tab: BattleDrawerTabId | null) => void;
}

interface DrawerTabMeta {
  readonly id: BattleDrawerTabId;
  readonly label: string;
  readonly title: string;
  readonly icon: React.ComponentType<{
    readonly className?: string;
    readonly 'aria-hidden'?: boolean | 'true' | 'false';
  }>;
}

const DRAWER_TABS: readonly DrawerTabMeta[] = [
  { id: 'units', label: 'Units', title: 'Units & Forces', icon: Shield },
  { id: 'game', label: 'Game', title: 'Match & Modes', icon: Gamepad2 },
  { id: 'log', label: 'Log', title: 'Battle & System Logs', icon: ScrollText },
  { id: 'debug', label: 'Debug', title: 'Console & Dev Tools', icon: Terminal },
];

function renderTabBody(
  activeTab: BattleDrawerTabId,
  props: Pick<
    BattleBottomDrawerSheetProps,
    'unitsContent' | 'gameContent' | 'logContent' | 'debugContent'
  >
): React.ReactNode {
  switch (activeTab) {
    case 'units':
      return props.unitsContent;
    case 'game':
      return props.gameContent;
    case 'log':
      return props.logContent;
    case 'debug':
      return props.debugContent;
  }
}

export function BattleBottomDrawerSheet({
  activeTab,
  onClose,
  unitsContent,
  gameContent,
  logContent,
  debugContent,
}: BattleBottomDrawerSheetProps) {
  const activeMeta = activeTab ? DRAWER_TABS.find((t) => t.id === activeTab) : null;
  if (!activeTab || !activeMeta) return null;

  return (
    <div
      data-testid="battle-drawer-overlay"
      className="pointer-events-auto absolute inset-0 z-30 flex flex-col justify-end"
    >
      <ActionButton
        variant="ghost"
        aria-label="Close bottom drawer"
        data-testid="battle-drawer-backdrop"
        className="min-h-0 flex-1 rounded-none bg-background/50 p-0 backdrop-blur-[1px] hover:bg-background/55"
        onClick={onClose}
      />
      <section
        id="battle-drawer-sheet"
        aria-label={activeMeta.title}
        data-testid="battle-drawer-sheet"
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
            data-testid="btn-drawer-collapse"
            aria-label="Close drawer"
            className="h-9 min-h-[36px]"
            onClick={onClose}
          >
            <span>Close</span>
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </ActionButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {renderTabBody(activeTab, {
            unitsContent,
            gameContent,
            logContent,
            debugContent,
          })}
        </div>
      </section>
    </div>
  );
}

export function BattleBottomDrawerNav({
  activeTab,
  readyUnitCount,
  battleLogCount,
  onSelectTab,
}: BattleBottomDrawerNavProps) {
  return (
    <nav
      aria-label="Battle drawer navigation"
      data-testid="battle-drawer-bar"
      className="z-40 shrink-0 border-t border-border bg-card/98 backdrop-blur-xs"
      style={{ paddingBottom: 'var(--sab)' }}
    >
      <div className="mx-auto grid w-full max-w-4xl grid-cols-4 gap-1 px-2 py-1.5">
        {DRAWER_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const badgeText =
            tab.id === 'units' && readyUnitCount > 0
              ? String(readyUnitCount)
              : tab.id === 'log' && battleLogCount > 0
                ? String(battleLogCount)
                : null;
          return (
            <ActionButton
              key={tab.id}
              size="sm"
              variant={isActive ? 'default' : 'ghost'}
              data-testid={`drawer-tab-${tab.id}`}
              aria-expanded={isActive}
              aria-controls={isActive ? 'battle-drawer-sheet' : undefined}
              className="h-11 min-h-[44px] gap-1.5 rounded-xl px-2 text-label font-semibold transition-none"
              onClick={() => onSelectTab(isActive ? null : tab.id)}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
              {badgeText ? (
                <StatusBadge
                  tone={isActive ? 'neutral' : 'action'}
                  compact
                  className="hidden sm:inline-flex"
                >
                  {badgeText}
                </StatusBadge>
              ) : null}
            </ActionButton>
          );
        })}
      </div>
    </nav>
  );
}
