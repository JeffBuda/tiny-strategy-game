/**
 * dependency-cruiser: zero circular dependencies in src/ and strict one-way layering:
 *   types -> constants -> engine -> game -> hooks -> components -> app -> App.tsx
 */

const UPPER = '^src/(hooks|components|app|stories|App\\.tsx|main\\.tsx)';
const MINIGAME_TREES = '(engine/minigames|minigames)';
const KIT = `^src/${MINIGAME_TREES}/kit/`;
const TYPE_MODULES = `^src/${MINIGAME_TREES}/.+(\\.|/)(types|constants)\\.ts$`;
const SIM_FILES = `^src/${MINIGAME_TREES}/.+(\\.|/)sim\\.ts$`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies are forbidden in src/.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'types-are-leaves',
      severity: 'error',
      comment: 'Type modules (*.types.ts) may only depend on other type modules.',
      from: { path: '^src/engine/.+\\.types\\.ts$' },
      to: { path: '^src/', pathNot: '^src/engine/.+\\.types\\.ts$' },
    },
    {
      name: 'constants-below-engine',
      severity: 'error',
      comment: 'constants may only depend on type modules.',
      from: { path: '^src/engine/constants\\.ts$' },
      to: { path: '^src/', pathNot: '^src/engine/.+\\.types\\.ts$' },
    },
    {
      name: 'tactics-engine-self-contained',
      severity: 'error',
      comment:
        'src/engine/tactics/ is a standalone portable engine: it may only depend on itself and config/*.json (zero app/UI/DOM/lib/art imports).',
      from: { path: '^src/engine/tactics/', pathNot: '\\.test\\.ts$' },
      to: {
        path: '^(src|node_modules)/',
        pathNot: '^src/engine/tactics/',
      },
    },
    {
      name: 'tactics-engine-public-barrel-only',
      severity: 'error',
      comment:
        'External consumers must import the tactical engine strictly via src/engine/tactics/index.ts (no deep imports into internal modules).',
      from: { path: '^src/', pathNot: ['^src/engine/tactics/', '\\.test\\.tsx?$'] },
      to: {
        path: '^src/engine/tactics/',
        pathNot: '^src/engine/tactics/index\\.ts$',
      },
    },
    {
      name: 'engine-not-upward',
      severity: 'error',
      comment: 'engine/ is pure: it must not import hooks, components, app, or App.',
      from: { path: '^src/engine/', pathNot: '\\.test\\.tsx?$' },
      to: { path: UPPER },
    },
    {
      name: 'game-not-upward',
      severity: 'error',
      comment: 'src/game is the composition root: it may not import hooks, components, or app.',
      from: { path: '^src/game/', pathNot: '\\.test\\.tsx?$' },
      to: { path: UPPER },
    },
    {
      name: 'engine-not-game',
      severity: 'error',
      comment:
        'The engine receives its games from the composition root; it never imports src/game.',
      from: { path: '^src/engine/', pathNot: '\\.test\\.tsx?$' },
      to: { path: '^src/game/' },
    },
    {
      name: 'engine-closed-to-minigames',
      severity: 'error',
      comment: 'Engine, lib, and components never import a minigame slice directly.',
      from: { path: '^src/(engine|lib|components)/', pathNot: '\\.test\\.tsx?$' },
      to: { path: '^src/minigames/', pathNot: '^src/minigames/host/' },
    },
    {
      name: 'minigame-sim-closed',
      severity: 'error',
      comment: 'A minigame sim is a closed pure machine.',
      from: { path: SIM_FILES, pathNot: '\\.test\\.ts$' },
      to: { path: '^src/', pathNot: ['^src/engine/constants\\.ts$', TYPE_MODULES, KIT] },
    },
    {
      name: 'minigame-kit-closed',
      severity: 'error',
      comment: 'The minigame kit is pure integer math.',
      from: { path: KIT, pathNot: '\\.test\\.ts$' },
      to: { path: '^src/', pathNot: ['^src/engine/constants\\.ts$', TYPE_MODULES, KIT] },
    },
    {
      name: 'minigame-host-only-lists',
      severity: 'error',
      comment: 'The generic minigame host imports only the lists, kit, and itself.',
      from: { path: '^src/minigames/host/', pathNot: '\\.test\\.tsx?$' },
      to: {
        path: '^src/minigames/',
        pathNot: [
          '^src/minigames/host/',
          '^src/minigames/(ui\\.)?index\\.ts$',
          '^src/minigames/kit/',
        ],
      },
    },
    {
      name: 'minigame-slice-no-cross-game',
      severity: 'error',
      comment: 'A minigame slice never imports another minigame slice.',
      from: {
        path: '^src/minigames/([^/]+)/',
        pathNot: ['^src/minigames/(kit|host)/', '\\.test\\.tsx?$'],
      },
      to: {
        path: '^src/minigames/([^/]+)/',
        pathNot: ['^src/minigames/$1/', '^src/minigames/kit/', '^src/minigames/host/'],
      },
    },
    {
      name: 'hooks-not-components',
      severity: 'error',
      comment: 'hooks/ sit below components/ and App.tsx.',
      from: { path: '^src/hooks/', pathNot: '\\.test\\.tsx?$' },
      to: { path: '^src/(components|app|stories|App\\.tsx|main\\.tsx)' },
    },
    {
      name: 'components-not-app',
      severity: 'error',
      comment: 'components/ sit below app/ and App.tsx.',
      from: { path: '^src/components/', pathNot: '\\.test\\.tsx?$' },
      to: { path: '^src/(app|stories|App\\.tsx|main\\.tsx)' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
    reporterOptions: {
      dot: { collapsePattern: 'node_modules/[^/]+' },
    },
  },
};
