# Versioned PWA Hosting & Version Picker

`.github/workflows/deploy-pages.yml` and `.github/workflows/release.yml` publish a multi-channel GitHub Pages site from immutable bundles built by `scripts/bundle/build.mjs` and assembled by `scripts/bundle/assemble.mjs`:

| Path                      | Channel                                                        | Storage Namespace (`VITE_STORAGE_NS`) |
| ------------------------- | -------------------------------------------------------------- | ------------------------------------- |
| `/<slug>/`                | Evergreen (latest release, or `main` before first release)     | `""` (default save keys)              |
| `/<slug>/dev/`            | Development (`main`)                                           | `dev`                                 |
| `/<slug>/prod/<version>/` | Immutable release snapshots (last 10 retained)                 | `v<version>`                          |
| `/<slug>/versions/`       | Static Version Picker page (`scripts/bundle/versionsPage.mjs`) | —                                     |
| `/<slug>/versions.json`   | Machine-readable list of published channels & releases         | —                                     |

## Save Isolation

Because all channels share the same GitHub Pages origin, `src/lib/storageNamespace.ts` appends `VITE_STORAGE_NS` to IndexedDB database names and `localStorage` keys. Opening `/dev/` or an older `/prod/v1.0.0/` build never collides with evergreen saves.

## Version Derivation

`scripts/version/derivedVersion.mjs` derives the display version from `package.json`'s baseline plus the first-parent commit count since the baseline last changed. Run `npm run version:current` to inspect the current commit's derived version.

## Releasing a Version

1. Ensure `main` has a green CI run.
2. Bump `package.json` version (e.g. `npm version 1.1.0 --no-git-tag-version`), commit, and push to `main`.
3. Create and publish a GitHub Release tagged `v1.1.0`. `.github/workflows/release.yml` verifies CI, builds both `snapshot` and `evergreen` bundle zips, attaches them to the release, and triggers `.github/workflows/deploy-pages.yml`.
