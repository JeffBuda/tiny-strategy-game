# Art Style Rules (32×32 Locked Pipeline)

- Never commit raw unlinted raster PNGs to `src/assets/`.
- Author all sprites at native 32×32 via `PixelGrid(32)` and shared primitives in `src/art/parts.ts`.
- Only use keys from `palette.json`. Never hardcode faction colors—always use canonical ramp keys `1` (highlight), `2` (mid), `3` (shade), `4` (deep shade).
- Light source is strictly top-left: place `1`/`W` on top-left surfaces and `3`/`4` on bottom-right surfaces.
- Finish every unit body with `g.outline('K')` BEFORE drawing wakes, rotors, or muzzle flashes.
- Register every new tile or unit in `assets.manifest.json` with exact frame counts and baseline bounds.
- Run `npm run art:build && npm run art:lint` and visually inspect `dist/tsg-spritesheet-preview.png` before completing any art task.
