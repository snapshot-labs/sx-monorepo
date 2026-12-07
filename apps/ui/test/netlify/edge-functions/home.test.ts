import { afterEach, describe, expect, it, vi } from 'vitest';
import home, { config } from '../../../netlify/edge-functions/home';

const LLMS = '# Snapshot\n\n> Snapshot is where decisions get made.\n';

describe('home', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('only runs for agents asking for Markdown', () => {
    const accept = new RegExp(config.header.accept);
    expect(accept.test('text/markdown')).toBe(true);
    expect(accept.test('text/markdown, text/html;q=0.9')).toBe(true);
    expect(
      accept.test(
        'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      )
    ).toBe(false);
  });

  it('answers with llms.txt as Markdown', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response(LLMS)
    );
    vi.stubGlobal('fetch', fetch);
    const res = (await home(new Request('https://snapshot.box/')))!;
    expect(fetch.mock.calls[0]![0].toString()).toBe(
      'https://snapshot.box/llms.txt'
    );
    expect(res.headers.get('content-type')).toBe(
      'text/markdown; charset=utf-8'
    );
    expect(res.headers.get('vary')).toBe('Accept');
    expect(await res.text()).toBe(LLMS);
  });

  it.each([
    'https://testnet.snapshot.box/',
    'https://deploy-preview-1--snapshot-livenet.netlify.app/'
  ])('answers on %s', async url => {
    vi.stubGlobal('fetch', async () => new Response(LLMS));
    expect(await home(new Request(url))).toBeDefined();
  });

  it.each(['https://vote.ensdao.org/', 'https://notsnapshot.box/'])(
    'leaves the custom domain %s alone',
    async url => {
      const fetch = vi.fn();
      vi.stubGlobal('fetch', fetch);
      expect(await home(new Request(url))).toBeUndefined();
      expect(fetch).not.toHaveBeenCalled();
    }
  );

  it('falls back to the app when llms.txt is missing', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    expect(await home(new Request('https://snapshot.box/'))).toBeUndefined();
  });

  it('throws when llms.txt is unreachable, so Netlify serves the app', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new DOMException('timed out', 'TimeoutError');
    });
    await expect(home(new Request('https://snapshot.box/'))).rejects.toThrow();
    expect(config.onError).toBe('bypass');
  });
});
