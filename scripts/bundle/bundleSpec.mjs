// What one deliverable bundle is, shared by the build, the check and the assembler.
//
//   <base>index.html, sw.js, manifest.webmanifest   the app (the only part with a service worker)
//   <base>storybook/                                component storybook
//   <base>bundle.json                               build metadata

export const REQUIRED_FILES = [
  'index.html',
  'sw.js',
  'manifest.webmanifest',
  'bundle.json',
  'storybook/index.html',
];

export const SEPARATE_PARTS = ['storybook'];

export const RESERVED_TOP_LEVEL = ['dev', 'prod', 'versions', 'versions.json'];

export const CHANNELS = ['dev', 'evergreen', 'snapshot'];

export const RETAINED_SNAPSHOTS = 10;

export const MAX_SITE_BYTES = 800 * 1024 * 1024;

export const RELEASE_TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/;

export const bundleAssetName = (version, variant) => `bundle-${version}-${variant}.zip`;

export function storageNamespace(channel, version) {
  if (channel === 'dev') return 'dev';
  if (channel === 'snapshot') return `v${version}`;
  return '';
}

export function bundleBase(siteBase, channel, version) {
  if (channel === 'dev') return `${siteBase}dev/`;
  if (channel === 'snapshot') return `${siteBase}prod/${version}/`;
  return siteBase;
}
