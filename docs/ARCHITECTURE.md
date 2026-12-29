# Architecture Overview

## Layering

Strict one-way dependencies are enforced by `.dependency-cruiser.cjs` and `eslint.config.js`:

```
src/engine/*.types.ts
  -> src/engine/constants.ts
    -> src/engine/          (pure functional reducer, PRNG, commands, stateLogger, offlineProgression)
      -> src/game/          (composition root binding engine + minigames)
        -> src/hooks/       (React state, IndexedDB persistence, tick clock, PWA updates)
          -> src/components/ (Elemental UI primitives, Dev Drawer, Screens)
            -> src/App.tsx
```

Shared pure helpers and platform adapters live in `src/lib/`. Browser globals (`window`, `document`, `indexedDB`, `localStorage`, `Date`, `setTimeout`) are banned outside `src/hooks/`, `src/app/`, and the explicit adapter allowlist in `eslint-rules/portableLayers.cjs`.

## Architecture Contracts

- `src/architecture.test.ts` proves that every `GamePhase` has a `FEATURE_REGISTRY.screens` entry (`src/lib/featureFlags.ts`), a non-empty HUD title (`src/lib/hudTitle.ts`), and renders cleanly through `src/App.tsx`.
- `src/engine/commands.ts` maps every `GameAction['type']` exhaustively so no action can exist without caller/risk metadata.
- `scripts/minigameRegistry.mjs` checks that `src/engine/minigames/minigame.types.ts`, `src/minigames/index.ts`, and `src/minigames/ui.index.ts` stay synchronized with slices under `src/minigames/`.
