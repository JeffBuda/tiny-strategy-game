---
name: new-minigame
description: Add a new deterministic game-blind minigame slice under src/minigames/<slug>/ and sync the registry.
---

# Add a New Minigame Slice

1. Create `src/minigames/<slug>/` with:
   - `types.ts` — pure state types
   - `constants.ts` — numeric constants
   - `sim.ts` — pure deterministic simulation (`evaluate*`), obeying `eslint-rules/minigameDeterminism.cjs`
   - `def.ts` — exports `<ID>_BINDING` with `kind: '<ID>'` and `triggers: []`
   - `golden.ts` — exports `<ID>_GOLDEN_HASH` computed from a fixed replay log
   - `sim.test.ts` — unit & golden hash verification tests
   - `ui/<camel>Ui.tsx` — React stage component exporting `<ID>_UI`
2. Run `npm run minigames:sync` to update the generated blocks in `src/engine/minigames/minigame.types.ts`, `src/minigames/index.ts`, and `src/minigames/ui.index.ts`.
3. Run `npm run minigames:check` and `npm run verify`.
