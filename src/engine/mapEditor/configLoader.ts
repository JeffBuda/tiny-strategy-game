/**
 * Pure config loader for `config/mapEditor.json`.
 */
import rawConfig from '../../../config/mapEditor.json' with { type: 'json' };
import type { MapEditorConfig } from './mapEditor.types';

const CONFIG: MapEditorConfig = {
  minWidth: rawConfig.minWidth,
  maxWidth: rawConfig.maxWidth,
  minHeight: rawConfig.minHeight,
  maxHeight: rawConfig.maxHeight,
  defaultWidth: rawConfig.defaultWidth,
  defaultHeight: rawConfig.defaultHeight,
  defaultTerrain: rawConfig.defaultTerrain,
  defaultName: rawConfig.defaultName,
  defaultDescription: rawConfig.defaultDescription,
  maxHistorySteps: rawConfig.maxHistorySteps,
  defaultStartingFunds: rawConfig.defaultStartingFunds,
  minStartingFunds: rawConfig.minStartingFunds,
  maxStartingFunds: rawConfig.maxStartingFunds,
  formatTag: rawConfig.formatTag,
  formatVersion: rawConfig.formatVersion,
};

export function loadMapEditorConfig(): MapEditorConfig {
  return CONFIG;
}
