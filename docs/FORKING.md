# Forking & Customizing for a New Game

This repository is designed to be used as a GitHub Template or forked directly whenever you start a new iOS-ready PWA game.

## Step 1: Rebrand in One Command

All app identity lives in `app.config.json` and is imported by Vite (`vite.config.ts`), the PWA manifest (`src/lib/pwaManifest.ts`), Playwright (`playwright.config.ts`), persistence (`src/lib/persistence.ts`), log storage (`src/lib/logStorage.ts`), and the static version picker (`scripts/bundle/versionsPage.mjs`).

Run:

```bash
npm run init-game -- --name="My Game" --slug="my-game" --short="MyGame" --description="Short tagline."
```

This updates `app.config.json`, `package.json`, `index.html`, and `.gitleaks.toml`.

## Step 2: Update Icons & Theme Tokens

1. Replace `public/icon.svg` with your game's square SVG icon.
2. Regenerate the iOS & PWA PNG icons:
   ```bash
   npm run generate-pwa-assets
   ```
3. Customize the CSS HSL variables in `src/index.css` (`:root`) and `backgroundHsl` in `app.config.json` so your theme, status bar, and splash screen match.

## Step 3: Build Your Game Engine & Screens

- Define your game phases, state, and actions in `src/engine/gameStateMachine.types.ts` and `src/engine/gameStateMachine.ts`.
- Register every action in `src/engine/commands.ts`.
- Update `src/lib/featureFlags.ts`, `src/lib/hudTitle.ts`, `src/App.tsx`, and `src/architecture.test.ts` (the architecture test ensures every `GamePhase` is wired everywhere).
- Add game-specific debug commands by passing custom `DebugCommandDef` entries to `createDebugConsoleRegistry` in `src/lib/debugConsole/registry.ts`.
- Replace `src/components/screens/HelloWorldScreen.tsx` and `src/components/screens/PlaygroundScreen.tsx` with your game screens.
- Optionally add minigame slices under `src/minigames/<slug>/` and run `npm run minigames:sync`.

## Step 4: Enable GitHub Pages & CI

In your new repository's GitHub Settings:

1. Enable **Pages** with source set to **GitHub Actions** (used by `.github/workflows/deploy-pages.yml`).
2. Optionally configure branch protection on `main` requiring all jobs in `.github/workflows/ci.yml`.
