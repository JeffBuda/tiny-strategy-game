# Agent Instructions — PWA Game Starter

## Core Architecture Principles

1. **Engine-First Architecture**: All game rules, state transitions, timers, and randomness live in pure TypeScript under `src/engine/` (zero React, DOM, `Date`, `Math.random`, timers, or storage). UI components in `src/components/` only render engine state and dispatch actions.
2. **One-Way Layering**: `src/engine/*.types.ts` -> `src/engine/constants.ts` -> `src/engine/` -> `src/game/` -> `src/hooks/` -> `src/components/` -> `src/App.tsx`. Enforced by `.dependency-cruiser.cjs` and `eslint.config.js`.
3. **Elemental UI Composition**: Screens and feature panels compose from `src/components/elements/` and `src/components/ui/` rather than raw `<button>`, `<input>`, `<select>`, or `<textarea>` tags (`eslint-rules/no-raw-html-controls-in-screens.cjs`).
4. **Strict Typed Linting (`--max-warnings 0`)**: `strictTypeChecked` + `stylisticTypeChecked`, React 19 hooks/purity, `eslint-plugin-functional` on `src/engine/`, and custom rules in `eslint-rules/`.
5. **Zero-Regression Slop Guards**: `scripts/guards/run.mjs` enforces the suppression/assertion ratchet (`scripts/guards/ratchet-baseline.json`), `useEffect` budget (`scripts/guards/effect-baseline.json`), comment policy, doc-path verification, minigame scope guard, and protected config guard.

## Protected Guardrail Files

Do **not** edit `eslint.config.js`, `eslint-rules/**`, `scripts/guards/**`, `scripts/classify-changes.mjs`, `knip.json`, `knip.production.json`, `.dependency-cruiser.cjs`, or `.github/workflows/**` on feature/fix branches. Those files may only change on `lint/`, `guards/`, or `slop-guard/` branches (`scripts/guards/protectedConfigGuard.mjs`).

## Dev Server & Port Rules (Multi-Agent Safe)

- Start agent-managed dev servers with `npm run dev:free` (`vite --port 0`) and parse the printed URL.
- Set unique `E2E_PORT` / `STORYBOOK_PORT` when running Playwright concurrently across agents.
- Stop any dev/preview servers before finishing a turn.

## Verification & Pre-Completion Checklist

1. Iterate locally with `npm run typecheck` and targeted `npx vitest run <file>`.
2. Before pushing, run `npm run check:fast` (memoized static gates: `lint`, `format:check`, `typecheck`, `knip`, `knip:prod`, `depcruise`, `guards`) plus relevant tests.
3. Before opening a PR or concluding work, run `npm run verify` and ensure exit 0 (runs all static gates, coverage tests, and `diff-coverage >= 85%`).
4. For UI changes, run `npm run build`, `npm run check:bundle`, `npm run test:e2e`, and `npm run build-storybook`.
5. Docs-only changes (classified by `scripts/classify-changes.mjs`) run the minimal `format:check` + `guards` path automatically; pass `npm run verify -- --full` to force every gate.
6. Invoke `.claude/skills/pr-audit-handoff/SKILL.md` once before opening a Draft PR.
