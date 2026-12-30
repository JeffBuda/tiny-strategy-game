import { useCallback, useState } from 'react';
import { ArrowLeft, Pause, Play, StepForward } from 'lucide-react';
import { FACTION_IDS, PALETTE, type FactionId } from '@/art/palette';
import { STATE_VISUALS, type ZoomScale } from '@/art/state-visuals.config';
import {
  paintPixelGrid,
  resolveUnitFrames,
  ROSTER_TERRAINS,
  ROSTER_THEME_LABEL,
  ROSTER_UNITS,
  type RosterAnimMode,
  type RosterDomainFilter,
  type RosterTerrainEntry,
  type RosterUnitEntry,
} from '@/components/battle/spriteRosterData';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';

export interface SpriteRosterGalleryProps {
  readonly onClose?: () => void;
}

const ANIM_MODES: readonly { readonly id: RosterAnimMode; readonly label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'move', label: 'Move' },
  { id: 'attack', label: 'Attack' },
  { id: 'special', label: 'Stealth / Sub' },
  { id: 'wait', label: 'Wait' },
];

const DOMAIN_FILTERS: readonly { readonly id: RosterDomainFilter; readonly label: string }[] = [
  { id: 'all', label: 'All (24)' },
  { id: 'ground', label: 'Ground (11)' },
  { id: 'air', label: 'Air (9)' },
  { id: 'water', label: 'Naval (4)' },
];

const FRAME_INTERVAL_MS = Math.round(1000 / STATE_VISUALS.baseFps);

interface SpriteTileCanvasProps {
  readonly grid: readonly string[];
  readonly faction: FactionId;
  readonly exhausted: boolean;
  readonly scale: ZoomScale;
  readonly label: string;
}

function SpriteTileCanvas({ grid, faction, exhausted, scale, label }: SpriteTileCanvasProps) {
  const pxSize = STATE_VISUALS.tileSize * scale;
  const cssSize = STATE_VISUALS.displayTileSize * scale;
  const paintRef = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      paintPixelGrid(ctx, grid, faction, exhausted, scale);
    },
    [exhausted, faction, grid, scale]
  );

  return (
    <canvas
      ref={paintRef}
      width={pxSize}
      height={pxSize}
      role="img"
      aria-label={label}
      style={{ width: `${cssSize}px`, height: `${cssSize}px` }}
      className="pixelated-canvas block shrink-0"
    />
  );
}

interface UnitRosterCardProps {
  readonly unit: RosterUnitEntry;
  readonly faction: FactionId;
  readonly animMode: RosterAnimMode;
  readonly scale: ZoomScale;
  readonly frameTick: number;
}

function UnitRosterCard({ unit, faction, animMode, scale, frameTick }: UnitRosterCardProps) {
  const resolved = resolveUnitFrames(unit, animMode);
  const frameIndex = resolved.frames.length > 0 ? frameTick % resolved.frames.length : 0;
  const frameGrid = resolved.frames[frameIndex] ?? [];

  return (
    <article
      data-testid={`roster-unit-${unit.id}`}
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3"
    >
      <div className="flex items-center justify-center rounded-lg border border-border bg-[#1B1E2E] p-3">
        <SpriteTileCanvas
          grid={frameGrid}
          faction={faction}
          exhausted={resolved.exhausted}
          scale={scale}
          label={`${unit.chromeName} (${resolved.activeState})`}
        />
      </div>
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h3 className="text-body font-semibold text-foreground">{unit.chromeName}</h3>
          <StatusBadge tone="neutral" compact>
            {unit.domain}
          </StatusBadge>
        </div>
        <p className="font-mono text-xs text-muted-foreground">{unit.id}</p>
        <div className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={resolved.exhausted ? 'caution' : 'action'} compact>
            {`${resolved.activeState} · f${frameIndex + 1}/${Math.max(1, resolved.frames.length)}`}
          </StatusBadge>
          {unit.specialState ? (
            <StatusBadge tone="success" compact>
              {unit.specialState}
            </StatusBadge>
          ) : null}
        </div>
      </div>
    </article>
  );
}

interface TerrainRosterCardProps {
  readonly terrain: RosterTerrainEntry;
  readonly faction: FactionId;
  readonly scale: ZoomScale;
  readonly frameTick: number;
}

function TerrainRosterCard({ terrain, faction, scale, frameTick }: TerrainRosterCardProps) {
  const frameIndex = terrain.frames.length > 0 ? frameTick % terrain.frames.length : 0;
  const frameGrid = terrain.frames[frameIndex] ?? [];
  const effectiveFaction: FactionId = terrain.factionSwappable ? faction : 'crimson';
  const stars = terrain.defense > 0 ? '★'.repeat(terrain.defense) : '—';

  return (
    <article
      data-testid={`roster-terrain-${terrain.id}`}
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3"
    >
      <div className="flex items-center justify-center rounded-lg border border-border bg-[#1B1E2E] p-3">
        <SpriteTileCanvas
          grid={frameGrid}
          faction={effectiveFaction}
          exhausted={false}
          scale={scale}
          label={`${terrain.label} terrain`}
        />
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-1">
          <h3 className="text-body font-semibold text-foreground">{terrain.label}</h3>
          <StatusBadge tone="neutral" compact>
            {`Def ${stars}`}
          </StatusBadge>
        </div>
        <p className="font-mono text-xs text-muted-foreground">
          {`${terrain.id} · ${terrain.frames.length}f`}
        </p>
      </div>
    </article>
  );
}

interface RosterControlBarProps {
  readonly faction: FactionId;
  readonly animMode: RosterAnimMode;
  readonly scale: ZoomScale;
  readonly domainFilter: RosterDomainFilter;
  readonly playing: boolean;
  readonly frameTick: number;
  readonly onFaction: (faction: FactionId) => void;
  readonly onAnimMode: (mode: RosterAnimMode) => void;
  readonly onScale: (scale: ZoomScale) => void;
  readonly onDomainFilter: (domain: RosterDomainFilter) => void;
  readonly onTogglePlay: () => void;
  readonly onStepFrame: () => void;
  readonly onClose?: () => void;
}

function RosterControlBar({
  faction,
  animMode,
  scale,
  domainFilter,
  playing,
  frameTick,
  onFaction,
  onAnimMode,
  onScale,
  onDomainFilter,
  onTogglePlay,
  onStepFrame,
  onClose,
}: RosterControlBarProps) {
  return (
    <section
      aria-label="Sprite roster display controls"
      className="space-y-3 rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-title font-bold text-foreground">
            64×64 Programmatic Sprite &amp; Terrain Roster
          </h2>
          <p className="text-label text-muted-foreground">
            {`${ROSTER_UNITS.length} unit archetypes · ${ROSTER_TERRAINS.length} terrain variants · Chrome: ${ROSTER_THEME_LABEL}`}
          </p>
        </div>
        {onClose ? (
          <ActionButton
            size="sm"
            variant="outline"
            data-testid="btn-close-roster"
            onClick={onClose}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Battle</span>
          </ActionButton>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Faction palette"
        >
          {FACTION_IDS.map((f) => (
            <ActionButton
              key={f}
              size="sm"
              variant={faction === f ? 'default' : 'outline'}
              data-testid={`roster-faction-${f}`}
              aria-pressed={faction === f}
              onClick={() => onFaction(f)}
            >
              {PALETTE.factions[f].label}
            </ActionButton>
          ))}
        </div>

        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Animation state"
        >
          {ANIM_MODES.map((m) => (
            <ActionButton
              key={m.id}
              size="sm"
              variant={animMode === m.id ? 'default' : 'outline'}
              data-testid={`roster-state-${m.id}`}
              aria-pressed={animMode === m.id}
              onClick={() => onAnimMode(m.id)}
            >
              {m.label}
            </ActionButton>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Domain filter">
          {DOMAIN_FILTERS.map((d) => (
            <ActionButton
              key={d.id}
              size="sm"
              variant={domainFilter === d.id ? 'default' : 'outline'}
              data-testid={`roster-domain-${d.id}`}
              aria-pressed={domainFilter === d.id}
              onClick={() => onDomainFilter(d.id)}
            >
              {d.label}
            </ActionButton>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Integer zoom scale">
            {STATE_VISUALS.allowedScales.map((z) => (
              <ActionButton
                key={z}
                size="sm"
                variant={scale === z ? 'default' : 'outline'}
                data-testid={`roster-scale-${z}x`}
                aria-pressed={scale === z}
                onClick={() => onScale(z)}
              >
                {`${z}×`}
              </ActionButton>
            ))}
          </div>

          <ActionButton
            size="sm"
            variant={playing ? 'default' : 'outline'}
            data-testid="roster-toggle-play"
            aria-pressed={playing}
            onClick={onTogglePlay}
          >
            {playing ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{playing ? 'Pause' : 'Animate'}</span>
          </ActionButton>

          <ActionButton
            size="sm"
            variant="outline"
            data-testid="roster-step-frame"
            onClick={onStepFrame}
          >
            <StepForward className="h-4 w-4" aria-hidden="true" />
            <span>{`Frame ${(frameTick % 4) + 1}`}</span>
          </ActionButton>
        </div>
      </div>
    </section>
  );
}

/** Interactive gallery inspecting all 24 unit sprites and 17 terrain tiles across factions & states. */
export function SpriteRosterGallery({ onClose }: SpriteRosterGalleryProps) {
  const [faction, setFaction] = useState<FactionId>('crimson');
  const [animMode, setAnimMode] = useState<RosterAnimMode>('idle');
  const [scale, setScale] = useState<ZoomScale>(2);
  const [domainFilter, setDomainFilter] = useState<RosterDomainFilter>('all');
  const [playing, setPlaying] = useState(false);
  const [frameTick, setFrameTick] = useState(0);

  // React 19 ref callback drives optional 5.5 FPS preview animation with zero useEffect calls.
  const bindPlaybackLoop = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !playing) return;
      let rafId = 0;
      let lastStepMs = 0;
      const tick = (nowMs: number) => {
        if (lastStepMs === 0) lastStepMs = nowMs;
        if (nowMs - lastStepMs >= FRAME_INTERVAL_MS) {
          lastStepMs = nowMs;
          setFrameTick((prev) => prev + 1);
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(rafId);
    },
    [playing]
  );

  const visibleUnits =
    domainFilter === 'all'
      ? ROSTER_UNITS
      : ROSTER_UNITS.filter((unit) => unit.domain === domainFilter);

  return (
    <div
      ref={bindPlaybackLoop}
      data-testid="sprite-roster-gallery"
      className="mx-auto flex w-full max-w-6xl flex-col gap-5"
    >
      <RosterControlBar
        faction={faction}
        animMode={animMode}
        scale={scale}
        domainFilter={domainFilter}
        playing={playing}
        frameTick={frameTick}
        onFaction={setFaction}
        onAnimMode={setAnimMode}
        onScale={setScale}
        onDomainFilter={setDomainFilter}
        onTogglePlay={() => setPlaying((prev) => !prev)}
        onStepFrame={() => setFrameTick((prev) => prev + 1)}
        onClose={onClose}
      />

      <section aria-label="Unit sprite roster" className="space-y-3">
        <h3 className="text-label font-semibold tracking-wider text-muted-foreground uppercase">
          {`Units (${visibleUnits.length})`}
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {visibleUnits.map((unit) => (
            <UnitRosterCard
              key={unit.id}
              unit={unit}
              faction={faction}
              animMode={animMode}
              scale={scale}
              frameTick={frameTick}
            />
          ))}
        </div>
      </section>

      <section aria-label="Terrain sprite roster" className="space-y-3">
        <h3 className="text-label font-semibold tracking-wider text-muted-foreground uppercase">
          {`Terrains & Properties (${ROSTER_TERRAINS.length})`}
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {ROSTER_TERRAINS.map((terrain) => (
            <TerrainRosterCard
              key={terrain.id}
              terrain={terrain}
              faction={faction}
              scale={scale}
              frameTick={frameTick}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
