import { SITE_SUBPATHS } from '@/lib/pwaManifest';

export type InstallChannel = 'evergreen' | 'dev' | 'release' | 'local';

export interface InstallInfo {
  readonly channel: InstallChannel;
  readonly channelLabel: string;
  readonly address: string;
  readonly openedAt: string | null;
  /** URL to the published static Version Picker page (`/versions/`). */
  readonly versionsUrl: string;
}

export interface PageLocation {
  readonly origin: string;
  readonly pathname: string;
}

const RELEASE_BASE = /\/prod\/([^/]+)\/$/;

function channelOf(baseUrl: string): Pick<InstallInfo, 'channel' | 'channelLabel'> {
  if (baseUrl.endsWith('/dev/')) return { channel: 'dev', channelLabel: 'Development (main)' };
  const version = RELEASE_BASE.exec(baseUrl)?.[1];
  if (version) return { channel: 'release', channelLabel: `Release ${version}` };
  if (baseUrl === '/') return { channel: 'local', channelLabel: 'Local build' };
  return { channel: 'evergreen', channelLabel: 'Evergreen (newest release)' };
}

function siteRootOf(baseUrl: string, channel: InstallChannel): string {
  if (channel === 'dev') return baseUrl.slice(0, -'dev/'.length);
  if (channel === 'release') return baseUrl.replace(RELEASE_BASE, '/');
  return baseUrl;
}

function isOwnPage(baseUrl: string, channel: InstallChannel, pathname: string): boolean {
  if (!`${pathname}/`.startsWith(baseUrl)) return false;
  if (channel !== 'evergreen') return true;
  const [firstSegment = ''] = pathname.slice(baseUrl.length).split('/');
  return !SITE_SUBPATHS.includes(firstSegment);
}

export function describeInstall(baseUrl: string, page: PageLocation): InstallInfo {
  const { channel, channelLabel } = channelOf(baseUrl);
  const root = siteRootOf(baseUrl, channel);
  return {
    channel,
    channelLabel,
    address: `${page.origin}${baseUrl}`,
    openedAt: isOwnPage(baseUrl, channel, page.pathname) ? null : `${page.origin}${page.pathname}`,
    versionsUrl: `${root}versions/`,
  };
}
