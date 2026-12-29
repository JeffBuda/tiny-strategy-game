import packageJson from '../../package.json';

/**
 * The version displayed in the Dev tab and written into diagnostic reports.
 * `vite.config.ts` derives it from git history; `package.json` is the fallback.
 */
export const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? packageJson.version;
