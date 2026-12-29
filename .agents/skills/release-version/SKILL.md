---
name: release-version
description: Bump package.json version, tag, and publish a GitHub Release to trigger the versioned PWA bundle pipeline.
---

# Release a New Version

1. Confirm `main` is up to date and its latest `.github/workflows/ci.yml` run succeeded.
2. Choose the next semantic version (`MAJOR.MINOR.PATCH`).
3. Update `package.json` (`npm version <version> --no-git-tag-version`), commit, and push to `main`.
4. Wait for CI on `main` to pass for that commit.
5. Publish a GitHub Release for tag `v<version>` (`gh release create v<version> --generate-notes`).
6. `.github/workflows/release.yml` builds and attaches the `snapshot` and `evergreen` bundles and triggers `.github/workflows/deploy-pages.yml` to update `/versions/`.
