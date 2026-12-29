#!/usr/bin/env node
/**
 * Rebrands a forked/templated repository in one command:
 *
 *   npm run init-game -- --name="Pixel Quest" --slug="pixel-quest" [--short="PixelQuest"] [--description="..."]
 *
 * Updates app.config.json, package.json, index.html, and .gitleaks.toml.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function buildInitPlan({ name, slug, shortName, description }) {
  if (!name || !name.trim()) throw new Error('--name is required');
  if (!slug || !SLUG_PATTERN.test(slug)) {
    throw new Error('--slug must be lowercase kebab-case (e.g. "my-game")');
  }
  const cleanName = name.trim();
  const cleanShort = (shortName?.trim() || cleanName).slice(0, 16);
  const cleanDesc = description?.trim() || `${cleanName} — an installable iOS-ready PWA game.`;
  const dbBase = slug.replaceAll('-', '_');
  return {
    name: cleanName,
    shortName: cleanShort,
    slug,
    description: cleanDesc,
    storagePrefix: slug,
    dbName: `${dbBase}_db`,
    logsDbName: `${dbBase}_logs`,
  };
}

export function applyInitPlan(root, plan) {
  const configPath = path.join(root, 'app.config.json');
  const existingConfig = JSON.parse(readFileSync(configPath, 'utf8'));
  const nextConfig = { ...existingConfig, ...plan };
  writeFileSync(configPath, `${JSON.stringify(nextConfig, null, 2)}\n`);

  const pkgPath = path.join(root, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.name = plan.slug;
  pkg.description = plan.description;
  pkg.version = '0.1.0';
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

  const htmlPath = path.join(root, 'index.html');
  let html = readFileSync(htmlPath, 'utf8');
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${plan.name}</title>`);
  html = html.replace(
    /(name="apple-mobile-web-app-title"\s+content=")[^"]*(")/,
    `$1${plan.shortName}$2`
  );
  writeFileSync(htmlPath, html);

  const gitleaksPath = path.join(root, '.gitleaks.toml');
  let gitleaks = readFileSync(gitleaksPath, 'utf8');
  gitleaks = gitleaks.replace(/^title = ".*"$/m, `title = "${plan.slug} gitleaks config"`);
  writeFileSync(gitleaksPath, gitleaks);
}

function main() {
  const { values } = parseArgs({
    options: {
      name: { type: 'string' },
      slug: { type: 'string' },
      short: { type: 'string' },
      description: { type: 'string' },
    },
  });
  const plan = buildInitPlan({
    name: values.name,
    slug: values.slug,
    shortName: values.short,
    description: values.description,
  });
  applyInitPlan(process.cwd(), plan);
  console.log(
    `Initialized "${plan.name}" (${plan.slug}) in app.config.json, package.json, index.html, and .gitleaks.toml.`
  );
  console.log(
    'Next: customize public/icon.svg and run `npm run generate-pwa-assets`, then `npm run verify`.'
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
