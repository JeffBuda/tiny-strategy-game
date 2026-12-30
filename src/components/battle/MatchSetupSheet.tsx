import { useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { InputControls } from '@/components/elements/InputControlsNamespace';
import { ModalSheet } from '@/components/elements/ModalSheet';
import type {
  BattleMapId,
  BattleMatchOptions,
  BattlePlayerController,
  BattlePlayerId,
  BattleState,
  BattleThemeId,
} from '@/engine/battle.types';
import { encodeControllerPreset, type CustomMapDocument } from '@/game/tacticsAdapter';
import type { BattleDerivedView } from '@/hooks/useBattleDerived';
import { useCustomMaps } from '@/hooks/useCustomMaps';

export interface MatchSetupSheetProps {
  readonly open: boolean;
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly onStartMatch: (options: BattleMatchOptions) => void;
  readonly onStartCustomMap?: (
    map: CustomMapDocument,
    options: Partial<BattleMatchOptions>
  ) => void;
  readonly onClose: () => void;
}

const TURN_LIMIT_OPTIONS = [
  { value: 'none', label: 'Unlimited Turns' },
  { value: '10', label: '10 Turns (Score Victory)' },
  { value: '20', label: '20 Turns (Score Victory)' },
  { value: '30', label: '30 Turns (Score Victory)' },
];

function toMapId(raw: string, fallback: BattleMapId): BattleMapId {
  if (raw === 'island-strait' || raw === 'crossroads' || raw === 'four-way-basin') return raw;
  return fallback;
}

function toThemeId(raw: string, fallback: BattleThemeId): BattleThemeId {
  if (raw === 'us-forces' || raw === 'generic-functional') return raw;
  return fallback;
}

function ControllerGrid({
  playerCount,
  controllers,
  derived,
  onChangeController,
}: {
  readonly playerCount: number;
  readonly controllers: Readonly<Record<BattlePlayerId, BattlePlayerController>>;
  readonly derived: BattleDerivedView;
  readonly onChangeController: (playerId: BattlePlayerId, presetValue: string) => void;
}) {
  const activeSlots = derived.playerSlots.slice(0, playerCount);
  const presetOptions = derived.controllerPresets.map((p) => ({ value: p.value, label: p.label }));

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
      <p className="text-label font-semibold text-muted-foreground">Faction Controllers</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {activeSlots.map((slot) => (
          <div key={slot.playerId} className="space-y-1">
            <p className="text-label font-medium text-foreground">{slot.label}</p>
            <InputControls.SelectField
              ariaLabel={`${slot.label} controller`}
              value={encodeControllerPreset(controllers[slot.playerId])}
              onChange={(val) => onChangeController(slot.playerId, val)}
              options={presetOptions}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function resolveSelectedMapInfo(
  selectedValue: string,
  derived: BattleDerivedView,
  customMaps: readonly CustomMapDocument[]
) {
  if (selectedValue.startsWith('custom:')) {
    const id = selectedValue.slice('custom:'.length);
    const custom = customMaps.find((m) => m.id === id) ?? null;
    if (custom) {
      return {
        custom,
        playerCount: custom.playerOrder.length,
        description: custom.description,
      };
    }
  }
  const builtin = derived.mapSummaries.find((m) => m.id === selectedValue);
  return {
    custom: null,
    playerCount: builtin?.playerCount ?? 2,
    description: builtin?.description ?? '',
  };
}

export function MatchSetupSheet({
  open,
  battle,
  derived,
  onStartMatch,
  onStartCustomMap,
  onClose,
}: MatchSetupSheetProps) {
  const { maps: customMaps } = useCustomMaps();
  const [selectedMapKey, setSelectedMapKey] = useState<string>(() =>
    battle.customMap ? `custom:${battle.customMap.id}` : battle.mapId
  );
  const [themeId, setThemeId] = useState<BattleThemeId>(battle.themeId);
  const [weather, setWeather] = useState<string>(battle.tactical.weather);
  const [fogOfWar, setFogOfWar] = useState<boolean>(battle.tactical.fogOfWar);
  const [skipPrivacy, setSkipPrivacy] = useState<boolean>(battle.skipPrivacyCurtain);
  const [chessMode, setChessMode] = useState<boolean>(!battle.tactical.luckEnabled);
  const [turnLimitRaw, setTurnLimitRaw] = useState<string>(
    battle.tactical.maxTurns ? String(battle.tactical.maxTurns) : 'none'
  );
  const [controllers, setControllers] = useState<
    Readonly<Record<BattlePlayerId, BattlePlayerController>>
  >(battle.controllers);

  const mapInfo = resolveSelectedMapInfo(selectedMapKey, derived, customMaps);
  const mapOptions = [
    ...derived.mapSummaries.map((m) => ({
      value: m.id,
      label: `${m.name} (${m.width}×${m.height}, ${m.playerCount}P)`,
    })),
    ...customMaps.map((m) => ({
      value: `custom:${m.id}`,
      label: `Custom: ${m.name} (${m.width}×${m.height}, ${m.playerOrder.length}P)`,
    })),
  ];

  const handleChangeController = (playerId: BattlePlayerId, presetValue: string): void => {
    const match = derived.controllerPresets.find((p) => p.value === presetValue);
    if (!match) return;
    setControllers((prev) => ({ ...prev, [playerId]: match.controller }));
  };

  const handleLaunch = (): void => {
    const parsedLimit = turnLimitRaw === 'none' ? null : Number(turnLimitRaw);
    const maxTurns = parsedLimit !== null && Number.isFinite(parsedLimit) ? parsedLimit : null;
    const sharedOpts = {
      themeId,
      weather,
      fogOfWar,
      skipPrivacyCurtain: skipPrivacy,
      luckEnabled: !chessMode,
      maxTurns,
      propertyWinTarget: null,
      controllers,
    };
    if (mapInfo.custom && onStartCustomMap) {
      onStartCustomMap(mapInfo.custom, sharedOpts);
    } else {
      onStartMatch({ ...sharedOpts, mapId: toMapId(selectedMapKey, battle.mapId) });
    }
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="New Tactical Match"
      description="Configure map, AI strategies, display theme, weather, Fog of War, and combat rules."
    >
      <div
        className="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto pr-1"
        data-testid="match-setup-sheet"
      >
        <div className="space-y-1">
          <p className="text-label font-semibold text-muted-foreground">Skirmish Map</p>
          <InputControls.SelectField
            ariaLabel="Skirmish map"
            value={selectedMapKey}
            onChange={setSelectedMapKey}
            options={mapOptions}
          />
          {mapInfo.description ? (
            <p className="text-label text-muted-foreground">{mapInfo.description}</p>
          ) : null}
        </div>

        <ControllerGrid
          playerCount={mapInfo.playerCount}
          controllers={controllers}
          derived={derived}
          onChangeController={handleChangeController}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-label font-semibold text-muted-foreground">Display Theme</p>
            <InputControls.SelectField
              ariaLabel="Display theme"
              value={themeId}
              onChange={(val) => setThemeId(toThemeId(val, themeId))}
              options={derived.themeSummaries.map((t) => ({ value: t.id, label: t.label }))}
            />
          </div>
          <div className="space-y-1">
            <p className="text-label font-semibold text-muted-foreground">Starting Weather</p>
            <InputControls.SelectField
              ariaLabel="Starting weather"
              value={weather}
              onChange={setWeather}
              options={derived.weatherOptions.map((w) => ({ value: w.id, label: w.label }))}
            />
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-label font-semibold text-muted-foreground">Turn Limit</p>
          <InputControls.SelectField
            ariaLabel="Turn limit"
            value={turnLimitRaw}
            onChange={setTurnLimitRaw}
            options={TURN_LIMIT_OPTIONS}
          />
        </div>

        <div className="space-y-1 rounded-xl border border-border bg-muted/40 px-3 py-1">
          <InputControls.ToggleSwitch
            checked={fogOfWar}
            onChange={setFogOfWar}
            label="Fog of War"
          />
          {fogOfWar ? (
            <InputControls.ToggleSwitch
              checked={skipPrivacy}
              onChange={setSkipPrivacy}
              label="Skip Hotseat Pass Curtain (Solo Testing)"
            />
          ) : null}
          <InputControls.ToggleSwitch
            checked={chessMode}
            onChange={setChessMode}
            label="Chess Mode (Zero Combat Luck)"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <ActionButton variant="outline" onClick={onClose}>
            Cancel
          </ActionButton>
          <ActionButton variant="default" data-testid="btn-launch-match" onClick={handleLaunch}>
            Start Match
          </ActionButton>
        </div>
      </div>
    </ModalSheet>
  );
}
