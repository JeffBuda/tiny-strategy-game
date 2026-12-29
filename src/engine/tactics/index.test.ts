import { describe, expect, it } from 'vitest';
import { TACTICS_ENGINE_API_VERSION } from './index';

describe('tactics engine public barrel', () => {
  it('exports the standalone API version constant', () => {
    expect(TACTICS_ENGINE_API_VERSION).toBe(1);
  });
});
