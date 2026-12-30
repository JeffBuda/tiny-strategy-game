import { useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { InputControls } from '@/components/elements/InputControlsNamespace';
import { ModalSheet } from '@/components/elements/ModalSheet';
import type {
  BattleMapId,
  BattleMatchOptions,
  BattleState,
  BattleThemeId,
} from '@/engine/battle.types';
import type { BattleDerivedView } from '@/hooks/useBattleDerived';

export interface MatchSetupSheetProps {
  readonly open: boolean;
  readonly battle: BattleState;
  readonly derived: BattleDerivedView;
  readonly onStartMatch: (options: BattleMatchOptions) => void;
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

export function MatchSetupSheet({
  open,
  battle,
  derived,
  onStartMatch,
  onClose,
}: MatchSetupSheetProps) {
  const [mapId, setMapId] = useState<BattleMapId>(battle.mapId);
  const [themeId, setThemeId] = useState<BattleThemeId>(battle.themeId);
  const [weather, setWeather] = useState<string>(battle.tactical.weather);
  const [fogOfWar, setFogOfWar] = useState<boolean>(battle.tactical.fogOfWar);
  const [skipPrivacy, setSkipPrivacy] = useState<boolean>(battle.skipPrivacyCurtain);
  const [chessMode, setChessMode] = useState<boolean>(!battle.tactical.luckEnabled);
  const [turnLimitRaw, setTurnLimitRaw] = useState<string>(
    battle.tactical.maxTurns ? String(battle.tactical.maxTurns) : 'none'
  );

  const selectedMap = derived.mapSummaries.find((m) => m.id === mapId);

  const handleLaunch = (): void => {
    const parsedLimit = turnLimitRaw === 'none' ? null : Number(turnLimitRaw);
    onStartMatch({
      mapId,
      themeId,
      weather,
      fogOfWar,
      skipPrivacyCurtain: skipPrivacy,
      luckEnabled: !chessMode,
      maxTurns: parsedLimit !== null && Number.isFinite(parsedLimit) ? parsedLimit : null,
      propertyWinTarget: null,
    });
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="New Tactical Match"
      description="Configure map, display theme, weather, Fog of War, and combat rules."
    >
      <div className="flex flex-col gap-3" data-testid="match-setup-sheet">
        <div className="space-y-1">
          <p className="text-label font-semibold text-muted-foreground">Skirmish Map</p>
          <InputControls.SelectField
            ariaLabel="Skirmish map"
            value={mapId}
            onChange={(val) => setMapId(toMapId(val, mapId))}
            options={derived.mapSummaries.map((m) => ({
              value: m.id,
              label: `${m.name} (${m.width}×${m.height}, ${m.playerCount}P)`,
            }))}
          />
          {selectedMap ? (
            <p className="text-label text-muted-foreground">{selectedMap.description}</p>
          ) : null}
        </div>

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
