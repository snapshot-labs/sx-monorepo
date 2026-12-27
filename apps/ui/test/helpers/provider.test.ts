import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('getRpcUrl', () => {
  it('sends no API key when the build has none', async () => {
    vi.stubEnv('VITE_KEYCARD_API_KEY', '');
    const { getRpcUrl } = await import('@/helpers/provider');

    expect(getRpcUrl(1)).toBe('https://rpc.brovider.xyz/1');
  });

  it('adds the API key when the build has one', async () => {
    vi.stubEnv('VITE_KEYCARD_API_KEY', 'abc123');
    const { getRpcUrl } = await import('@/helpers/provider');

    expect(getRpcUrl('sn')).toBe('https://rpc.brovider.xyz/sn?apiKey=abc123');
  });
});
