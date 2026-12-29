#!/usr/bin/env node
/**
 * `npm run minigames:sync` rewrites the generated minigame registry blocks in:
 *   - src/engine/minigames/minigame.types.ts
 *   - src/minigames/index.ts
 *   - src/minigames/ui.index.ts
 * based on folders under `src/minigames/<slug>/`.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeRegistry } from './minigameRegistry.mjs';

export async function syncMinigames() {
  return writeRegistry();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const changed = await syncMinigames();
    process.stdout.write(
      changed.length > 0
        ? `minigames:sync changed:\n  ${changed.join('\n  ')}\n`
        : 'minigames:sync: nothing to change\n'
    );
  } catch (error) {
    process.stderr.write(`minigames:sync failed: ${error.message}\n`);
    process.exit(1);
  }
}
