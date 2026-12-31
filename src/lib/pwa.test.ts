import { describe, expect, it, vi } from 'vitest';
import { createInitialGameState } from '@/engine/gameStateMachine';
import { resolveBundleBase } from '@/lib/bundleBase';
import { isControlEnabled } from '@/lib/featureFlags';
import { forceFreshInstall } from '@/lib/forceUpdate';
import { resolveHudTitle } from '@/lib/hudTitle';
import { describeInstall } from '@/lib/installInfo';
import { readInstallRecord, recordRun } from '@/lib/installRecord';
import { detectIosInstallStatus } from '@/lib/iosInstall';
import { parseSaveJson, serializeSave, validateAndMigrateState } from '@/lib/persistence';
import { buildPwaManifest, hslTokenToHex, navigateFallbackDenylist } from '@/lib/pwaManifest';
import { createPwaUpdateStore } from '@/lib/pwaUpdateStore';
import { lookup, omitKey } from '@/lib/records';
import { withStorageNamespace } from '@/lib/storageNamespace';

describe('PWA, versioning, persistence, and utility libs', () => {
  it('resolves bundle bases and storage namespaces safely', () => {
    expect(resolveBundleBase(undefined, '/app/')).toBe('/app/');
    expect(resolveBundleBase('/app/dev/', '/app/')).toBe('/app/dev/');
    expect(() => resolveBundleBase('bad-base', '/app/')).toThrow();
    expect(withStorageNamespace('db', '')).toBe('db');
    expect(withStorageNamespace('db', 'v1.2.3')).toBe('db__v1_2_3');
  });

  it('builds manifest and denylist from appConfig', () => {
    const manifest = buildPwaManifest('/pwa-game-starter/');
    expect(manifest.start_url).toBe('/pwa-game-starter/');
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/);
    expect(hslTokenToHex('222 30% 8%')).toMatch(/^#[0-9a-f]{6}$/);
    const denylist = navigateFallbackDenylist('/pwa-game-starter/');
    expect(denylist.some((re) => re.test('/pwa-game-starter/versions/'))).toBe(true);
    expect(denylist.some((re) => re.test('/pwa-game-starter/dev/'))).toBe(true);
  });

  it('describes install channels and versionsUrl accurately', () => {
    const dev = describeInstall('/repo/dev/', {
      origin: 'https://example.github.io',
      pathname: '/repo/dev/',
    });
    expect(dev.channel).toBe('dev');
    expect(dev.versionsUrl).toBe('/repo/versions/');
    expect(dev.openedAt).toBeNull();

    const rel = describeInstall('/repo/prod/1.0.0/', {
      origin: 'https://example.github.io',
      pathname: '/repo/prod/1.0.0/',
    });
    expect(rel.channel).toBe('release');
    expect(rel.versionsUrl).toBe('/repo/versions/');

    const evergreenWrongPath = describeInstall('/repo/', {
      origin: 'https://example.github.io',
      pathname: '/repo/dev/',
    });
    expect(evergreenWrongPath.openedAt).toBe('https://example.github.io/repo/dev/');
  });

  it('records install timestamp once per version', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
    };
    const r1 = recordRun(storage, '1.0.0', 1000);
    const r2 = recordRun(storage, '1.0.0', 2000);
    expect(r2.since).toBe(r1.since);
    expect(readInstallRecord(storage)?.version).toBe('1.0.0');
  });

  it('manages PWA update store and forceFreshInstall safely', async () => {
    const store = createPwaUpdateStore();
    const apply = vi.fn();
    store.attachChecker(() => Promise.resolve('current'));
    await store.checkForUpdate();
    expect(store.getSnapshot().check).toBe('current');

    store.markUpdateReady(apply);
    expect(store.getSnapshot().updateReady).toBe(true);
    store.applyUpdate();
    expect(apply).toHaveBeenCalledTimes(1);

    const reload = vi.fn();
    const del = vi.fn().mockResolvedValue(true);
    const unregister = vi.fn().mockResolvedValue(true);
    const outcome = await forceFreshInstall({
      isReachable: () => Promise.resolve(true),
      findRegistration: () => Promise.resolve({ scope: 'https://x.io/app/', unregister }),
      cacheStorage: {
        keys: () =>
          Promise.resolve([
            'workbox-precache-v2-https://x.io/app/',
            'workbox-precache-v2-https://x.io/app/dev/',
          ]),
        delete: del,
      },
      reload,
    });
    expect(outcome).toBe('reloading');
    expect(del).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('serializes, parses, and migrates saves cleanly', () => {
    const initial = createInitialGameState('save-seed');
    const json = serializeSave(initial, 12345);
    const parsed = parseSaveJson(json);
    expect(parsed?.state.seed).toBe('save-seed');
    expect(parsed?.state.battle.mapId).toBe('island-strait');
    expect(parsed?.lastTimestampMs).toBe(12345);

    // Stale schemaVersion=1 save (including legacy HELLO phase) migrates back to BATTLE cleanly
    const legacy = validateAndMigrateState({
      schemaVersion: 1,
      seed: 'legacy-seed',
      rngState: 77,
      gamePhase: 'HELLO',
      counter: 9,
      elapsedSeconds: 12,
    });
    expect(legacy?.gamePhase).toBe('BATTLE');
    expect(legacy?.counter).toBe(9);
    expect(legacy?.battle.tactical.phase).toBe('ORDERS');

    expect(parseSaveJson('not-json')).toBeNull();
    expect(validateAndMigrateState({})).toBeNull();
  });

  it('checks iOS status, feature flags, HUD title, and record helpers', () => {
    expect(detectIosInstallStatus('iPhone OS 18', false, () => false).canShowGuide).toBe(true);
    expect(detectIosInstallStatus('iPhone OS 18', true, () => false).canShowGuide).toBe(false);
    expect(isControlEnabled('dev.experimental-banner', false)).toBe(false);
    expect(isControlEnabled('dev.experimental-banner', true)).toBe(true);
    expect(resolveHudTitle({ gamePhase: 'BATTLE' })).toBe('Island Strait Skirmish');
    expect(resolveHudTitle({ gamePhase: 'MINIGAME', minigameTitle: 'TAP_COUNTER' })).toBe(
      'TAP_COUNTER'
    );
    expect(lookup({ a: 1 }, 'a')).toBe(1);
    expect(lookup({ a: 1 }, 'constructor')).toBeUndefined();
    expect(omitKey({ a: 1, b: 2 }, 'a')).toEqual({ b: 2 });
  });
});
