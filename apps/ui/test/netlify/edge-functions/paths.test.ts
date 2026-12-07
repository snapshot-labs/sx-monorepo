import { describe, expect, it, vi } from 'vitest';
import paths, { config } from '../../../netlify/edge-functions/paths';

// What Netlify answers without the function: _redirects' 404 with the app
const appWith404 = () => new Response('<!doctype html>', { status: 404 });

const get = (path: string, accept = 'text/html', next = appWith404()) =>
  paths(new Request(`https://snapshot.box${path}`, { headers: { accept } }), {
    next: async () => next
  });

// The rest of the chain: crawlers.ts, files, _redirects
const chain = (res: Response) => vi.fn(async () => res);

// Netlify only runs the function where the config matches the whole path
const matches = (pattern: string, path: string) =>
  new RegExp(`^(?:${pattern})$`).test(path);
const runs = (path: string) =>
  matches(config.pattern, path) &&
  !config.excludedPattern.some(pattern => matches(pattern, path));

describe('paths', () => {
  it.each([
    ['/s:ens.eth', '/#/s:ens.eth'],
    ['/s:ens.eth/proposal/0x1', '/#/s:ens.eth/proposal/0x1'],
    ['/s%3Aens.eth/delegates', '/#/s%3Aens.eth/delegates'],
    ['/eth:0x1/proposals', '/#/eth:0x1/proposals'],
    ['/s:ens.eth?walletId=abc', '/?walletId=abc#/s:ens.eth']
  ])('redirects the space link %s into the app', async (path, location) => {
    expect(runs(path.split('?')[0])).toBe(true);
    const res = (await get(path))!;
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(location);
    expect(res.headers.get('vary')).toBe('Accept');
  });

  it.each([
    ['/s:ens.eth', '/s:ens.eth.md'],
    ['/s:ens.eth/proposal/0x1', '/s:ens.eth/proposal/0x1.md'],
    ['/s:ens.eth/delegates', '/#/s:ens.eth/delegates']
  ])('sends Markdown agents on %s to %s', async (path, location) => {
    const res = (await get(path, 'text/markdown'))!;
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(location);
  });

  it('keeps bot previews from crawlers.ts, which runs later in the chain', async () => {
    const preview = new Response('<html>share page</html>', { status: 200 });
    const next = chain(preview);
    const res = await paths(
      new Request('https://snapshot.box/s:ens.eth/proposal/0x1', {
        headers: { 'user-agent': 'Twitterbot/1.0' }
      }),
      { next }
    );
    expect(res).toBe(preview);
    expect(next).toHaveBeenCalledOnce();
  });

  it("doesn't ask the chain when the answer is already known", async () => {
    const next = chain(appWith404());
    const markdown = (path: string) =>
      paths(
        new Request(`https://snapshot.box${path}`, {
          headers: { accept: 'text/markdown' }
        }),
        { next }
      );
    await markdown('/s:ens.eth');
    await paths(new Request('https://snapshot.box/explore'), { next });
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['/explore', '/some-path-that-does-not-exist', '/.well-known/x'])(
    'leaves %s to Netlify, which answers 404 with the app',
    async path => {
      expect(await get(path)).toBeUndefined();
    }
  );

  it('answers Markdown agents with a Markdown 404', async () => {
    const res = (await get('/nothing-here', 'text/markdown'))!;
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe(
      'text/markdown; charset=utf-8'
    );
    expect(await res.text()).toContain(
      '- For agents: https://snapshot.box/llms.txt'
    );
  });

  it.each([
    '/%2F%2Fevil.com:x',
    '/http:%2F%2Fevil.com',
    '/s:a\r\nSet-Cookie: x',
    '/s:ens.eth/\u2028?x=%0d%0a'
  ])('never redirects %j off the site', async path => {
    for (const accept of ['text/html', 'text/markdown']) {
      const location = (await get(path, accept))!.headers.get('location')!;
      expect(new URL(location, 'https://snapshot.box').origin).toBe(
        'https://snapshot.box'
      );
      expect(location).not.toMatch(/[\0-\x1f\u2028\u2029]/);
    }
  });

  it("keeps what Netlify serves when it isn't a 404", async () => {
    const file = new Response('<urlset/>', { status: 200 });
    expect(await get('/sitemaps/s:ens.eth.xml', 'text/markdown', file)).toBe(
      file
    );
  });

  it.each([
    '/',
    '/assets/index.js',
    '/llms.txt',
    '/favicon.svg',
    '/ens.eth',
    '/s:ens.eth.md',
    '/s:ens.eth/proposal/0x1.md',
    '/.netlify/x'
  ])("doesn't run on %s", path => {
    expect(runs(path)).toBe(false);
  });

  it.each(['/s:ens.eth', '/s:ens.eth/proposal/0x1', '/explore', '/.env'])(
    'runs on %s',
    path => {
      expect(runs(path)).toBe(true);
    }
  );
});
