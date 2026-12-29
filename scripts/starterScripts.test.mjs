import { describe, expect, it } from 'vitest';
import { buildInitPlan } from './initGame.mjs';
import { classify } from './classify-changes.mjs';
import { buildVersionsModel, renderVersionsPage } from './bundle/versionsPage.mjs';
import { selectReleases } from './bundle/releaseSelection.mjs';
import { bundleBase, storageNamespace } from './bundle/bundleSpec.mjs';
import { countSuppressions } from './guards/ratchet.mjs';
import { countEffects } from './guards/effectBudget.mjs';
import { protectedConfigProblems } from './guards/protectedConfigGuard.mjs';

describe('starter tooling scripts', () => {
  it('builds a clean init-game plan and rejects invalid slugs', () => {
    const plan = buildInitPlan({ name: 'Pixel Quest', slug: 'pixel-quest' });
    expect(plan.dbName).toBe('pixel_quest_db');
    expect(plan.logsDbName).toBe('pixel_quest_logs');
    expect(() => buildInitPlan({ name: 'Bad', slug: 'Not Valid!' })).toThrow();
  });

  it('classifies docs-only vs code changes accurately', () => {
    expect(classify(['README.md', 'docs/FORKING.md']).any_code).toBe(false);
    expect(classify(['src/engine/prng.ts']).engine_core).toBe(true);
    expect(classify(['app.config.json']).tooling_config).toBe(true);
  });

  it('renders the static version picker page and selects releases', () => {
    const model = buildVersionsModel({
      evergreen: {
        version: '1.0.0',
        source: 'release',
        sha: 'abcdef1234567',
        builtAt: '2026-01-01T00:00:00Z',
      },
      dev: { sha: '9999999999999', builtAt: '2026-01-02T00:00:00Z' },
      snapshots: [
        {
          version: '1.0.0',
          sha: 'abcdef1234567',
          releasedAt: '2026-01-01T00:00:00Z',
          prerelease: false,
        },
      ],
      generatedAt: '2026-01-02T00:00:00Z',
    });
    const html = renderVersionsPage(model, { themeColor: '#0e121b', appName: 'My Game' });
    expect(html).toContain('My Game');
    expect(html).toContain('prod/1.0.0/');
    expect(html).toContain('dev/');

    const selected = selectReleases([
      {
        tag_name: 'v1.0.0',
        draft: false,
        prerelease: false,
        published_at: '2026-01-01T00:00:00Z',
        assets: [{ name: 'bundle-1.0.0-snapshot.zip' }, { name: 'bundle-1.0.0-evergreen.zip' }],
      },
    ]);
    expect(selected.evergreenTag).toBe('v1.0.0');
    expect(storageNamespace('snapshot', '1.0.0')).toBe('v1.0.0');
    expect(bundleBase('/repo/', 'dev', 'dev')).toBe('/repo/dev/');
  });

  it('enforces slop guards (ratchet, effectBudget, protectedConfigGuard)', () => {
    expect(
      countSuppressions('const x = y as string; // eslint-disable-next-line').eslintDisable
    ).toBe(1);
    expect(countEffects('useEffect(() => {}, []);')).toBe(1);
    expect(
      protectedConfigProblems({ branch: 'feat/demo', files: ['eslint.config.js'] }).length
    ).toBeGreaterThan(0);
    expect(protectedConfigProblems({ branch: 'lint/rules', files: ['eslint.config.js'] })).toEqual(
      []
    );
  });
});
