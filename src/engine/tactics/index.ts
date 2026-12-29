/**
 * Public entrypoint for the standalone, UI-agnostic Tiny Strategy tactical engine.
 * All external consumers (PWA shell, alternative UIs, CLI, AI runners, servers)
 * MUST import exclusively from this barrel—deep imports into internal modules are
 * forbidden by ESLint and dependency-cruiser.
 */
export const TACTICS_ENGINE_API_VERSION = 1;
