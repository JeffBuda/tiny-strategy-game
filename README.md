# PWA Game Starter

A production-grade, iOS-ready Progressive Web App (PWA) game boilerplate derived from the engineering infrastructure of `space-exploration-pwa`, with **zero game theme** and a clean Hello World blank canvas ready to fork for any new game.

## What's Included

- **Deterministic Game Engine (`src/engine/`)**: Pure copy-on-write reducer (`src/engine/gameStateMachine.ts`), seeded PRNG (`src/engine/prng.ts`), exhaustive `COMMANDS` registry (`src/engine/commands.ts`), pure state-transition diff logger (`src/engine/stateLogger.ts`), deterministic offline catch-up (`src/engine/offlineProgression.ts`), and `fast-check` property tests.
- **Game-Blind Minigame Plugin Port (`src/engine/minigames/`, `src/minigames/`, `src/game/`)**: Clean plugin seam with a neutral `tap-counter` sample slice, golden hash replay contract, and auto-synced registry (`npm run minigames:sync`).
- **Extensible Debug Command Console (`src/lib/debugConsole/`, `src/components/layout/drawer/ConsoleTab.tsx`)**: Text input console with quoted-arg parser, command history (`ArrowUp` / `ArrowDown`), quick presets, and built-in commands (`help`, `version`, `state`, `dispatch`, `inc`, `roll`, `greeting`, `phase`, `minigame`, `seed`, `log`, `echo`, `reset`, `clear`).
- **3-Layer Debug Logging (`src/components/layout/drawer/LogTab.tsx`)**:
  1. Engine `StateTransitionLog` (IndexedDB-backed ring buffer + diffs)
  2. Structured `DebugLog` (`src/lib/debugLog.ts`) with category filtering
  3. Browser `ConsoleBuffer` (`src/lib/consoleBuffer.ts`) capturing `console.*`, `window.error`, `unhandledrejection`, and resource errors — with warnings/errors persisted across page reloads (`[previous page load]`)
  - Plus one-tap iOS-safe **Copy Full Report**
- **PWA Update Lifecycle & Version Picker**:
  - Non-modal `PwaUpdateBanner` (`src/components/layout/PwaUpdateBanner.tsx`), manual **Check for updates**, and **Force UI Update (Preserve Save)** (`src/components/layout/drawer/AppUpdateGroup.tsx`)
  - Multi-channel GitHub Pages pipeline (`.github/workflows/deploy-pages.yml`, `.github/workflows/release.yml`, `scripts/bundle/`) serving evergreen `/`, `/dev/`, `/prod/<version>/`, `/versions/` static version picker, and `/versions.json`, with per-version IndexedDB/localStorage isolation (`VITE_STORAGE_NS`)
  - iOS Add-to-Home-Screen guide (`src/components/layout/IosInstallModal.tsx`) & safe-area CSS (`--sat`/`--sab`)
- **Elemental UI Design System & Storybook**: Radix + Tailwind v4 primitives (`src/components/elements/`), ESLint raw-HTML guard (`eslint-rules/no-raw-html-controls-in-screens.cjs`), Storybook stories (`src/stories/`), and automated Playwright axe-core Storybook audit.
- **Strict CI, ESLint, Architecture Tests & Slop Guards**:
  - Parallel CI checks (`.github/workflows/ci.yml`): Typecheck, Lint (`--max-warnings 0`, `strictTypeChecked`, React 19 hooks/purity, `eslint-plugin-functional`, `boundaries`), Format, `knip` + `knip:prod`, `depcruise` (`src/architecture.test.ts` + `.dependency-cruiser.cjs`), Slop Guards (`scripts/guards/run.mjs`), Engine & UI Vitest tests, Diff Coverage (`>= 85%`), Production Build + bundle budget, Chromium + WebKit iPhone Playwright E2E, Secret Scan (`gitleaks`), plus advisory Stryker mutation testing.

## Quick Start

```bash
npm install
npm run dev:free
```

## Forking / Creating a New Game

1. Click **Use this template** (or fork/clone this repo).
2. Rebrand the entire starter in one command:
   ```bash
   npm run init-game -- --name="My New Game" --slug="my-new-game"
   ```
3. Replace `public/icon.svg` and run `npm run generate-pwa-assets`.
4. Run `npm run verify` to confirm all gates pass.
5. Start replacing `src/components/screens/HelloWorldScreen.tsx` and `src/engine/gameStateMachine.ts` with your game!

See [docs/FORKING.md](docs/FORKING.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/VERSIONED_HOSTING.md](docs/VERSIONED_HOSTING.md), and [docs/MUTATION_TESTING.md](docs/MUTATION_TESTING.md) for full details.
