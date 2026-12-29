import rawConfig from '../../app.config.json' with { type: 'json' };

export interface AppConfig {
  readonly name: string;
  readonly shortName: string;
  readonly slug: string;
  readonly description: string;
  readonly storagePrefix: string;
  readonly dbName: string;
  readonly logsDbName: string;
  readonly backgroundHsl: string;
  readonly orientation: 'portrait' | 'landscape' | 'any';
}

export const APP_CONFIG: AppConfig = {
  name: rawConfig.name,
  shortName: rawConfig.shortName,
  slug: rawConfig.slug,
  description: rawConfig.description,
  storagePrefix: rawConfig.storagePrefix,
  dbName: rawConfig.dbName,
  logsDbName: rawConfig.logsDbName,
  backgroundHsl: rawConfig.backgroundHsl,
  orientation:
    rawConfig.orientation === 'landscape' || rawConfig.orientation === 'any'
      ? rawConfig.orientation
      : 'portrait',
};
