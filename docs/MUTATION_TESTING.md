# Mutation Testing (Advisory)

Stryker (`stryker.config.mjs`) mutates pure deterministic logic under `src/engine/` and `src/minigames/` using the Vitest runner.

- **PR workflow (`.github/workflows/mutation.yml`)**: Runs only on mutation targets changed in the PR (`scripts/mutation-targets.mjs changed`) and writes a score summary. Never blocks merges (`continue-on-error: true`).
- **Weekly workflow (`.github/workflows/mutation-weekly.yml`)**: Shards every mutation target across parallel jobs (`scripts/mutation-targets.mjs matrix`).
- **Local run**: `npm run test:mutation` (avoid running during routine PR edits; let CI run it).
