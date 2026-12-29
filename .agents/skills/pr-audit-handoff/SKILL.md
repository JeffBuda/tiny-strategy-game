---
name: pr-audit-handoff
description: Post-implementation audit and code review bundle generator before opening a PR or handing off work.
---

# PR Audit & Code Review Handoff

Run once when a change is ready for PR creation or review:

1. Run `npm run verify` and confirm exit 0 (lint, format, typecheck, knip, knip:prod, depcruise, guards, Vitest coverage, diff-coverage >= 85%).
2. Run `npm run build && npm run check:bundle`.
3. If UI changed, run `npm run test:e2e` and `npm run build-storybook`.
4. Audit `git diff` for AI slop: no dead code, no unjustified suppressions, no raw HTML controls in screens, no browser globals in `src/engine/`.
5. Include a compact `## Code Review Bundle` at the end of the PR description summarizing:
   - Verification gate results (`npm run verify`, `npm run build`, `npm run check:bundle`, E2E)
   - Changed files (`git diff --stat`)
   - Engine & type diffs (`src/engine/`)
   - Risks and follow-ups
