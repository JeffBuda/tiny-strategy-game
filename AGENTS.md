# Agent Instructions (Summary)

Full project instructions live in `CLAUDE.md`.

- **Pre-push gate:** run `npm run check:fast` + targeted Vitest tests before every push.
- **Full verification:** run `npm run verify` once before declaring work complete (diff coverage >= 85%, zero circular deps, zero lint warnings, all slop guards passing).
- **Protected guardrail files:** never weaken `eslint.config.js`, `eslint-rules/**`, `scripts/guards/**`, `knip*.json`, `.dependency-cruiser.cjs`, or `.github/workflows/**` on feature/fix branches.
- **Multi-agent safe servers:** always use `npm run dev:free` and clean up spawned servers before finishing.
- **Handoff:** follow `.claude/skills/pr-audit-handoff/SKILL.md` (mirrored at `.agents/skills/pr-audit-handoff/SKILL.md`) when opening a PR.
