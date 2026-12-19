import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('getRpcUrl', () => {
  it('only tags the client without an API key', async () => {
    vi.stubEnv('VITE_BROVIDER_API_KEY', '');
    const { getRpcUrl } = await import('@/helpers/provider');

    expect(getRpcUrl(1)).toBe('https://rpc.brovider.xyz/1?client=ui');
  });

  it('adds the API key when the build has one', async () => {
    vi.stubEnv('VITE_BROVIDER_API_KEY', 'abc123');
    const { getRpcUrl } = await import('@/helpers/provider');

    expect(getRpcUrl('sn')).toBe(
      'https://rpc.brovider.xyz/sn?client=ui&apiKey=abc123'
    );
  });
});
