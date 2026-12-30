export { loadMapEditorConfig } from './configLoader';
export {
  applyEditorToolAt,
  clearEditorMap,
  cloneBuiltinMapToCustom,
  computeMirroredTargets,
  createMapEditorSession,
  createStarterCustomMap,
  parseCustomMapJson,
  redoEditor,
  resizeEditorMap,
  serializeCustomMapJson,
  setEditorOwner,
  setEditorSymmetry,
  setEditorTerrain,
  setEditorTool,
  undoEditor,
  updateEditorMeta,
  type MirroredPaintTarget,
} from './editorOps';
export type {
  CustomMapDocument,
  CustomMapProperty,
  EditorPropertyOwner,
  EditorSymmetry,
  EditorTool,
  MapEditorConfig,
  MapEditorSession,
  MapValidationIssue,
  MapValidationResult,
} from './mapEditor.types';
export { deriveActivePlayers, validateCustomMap } from './validation';
