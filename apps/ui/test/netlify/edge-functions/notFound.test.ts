// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import defaultRoutes from '@/routes/default';
import { orgRootRoutes } from '@/routes/organization';
import whiteLabelRoutes from '@/routes/whiteLabel';
import notFound, { config } from '../../../netlify/edge-functions/notFound';

// What Netlify would answer without the function: _redirects' 302 to the app
const toApp = (path: string) =>
  new Response(null, { status: 302, headers: { location: `/#${path}` } });

const get = (path: string, accept = 'text/html', next = toApp(path)) =>
  notFound(
    new Request(`https://snapshot.box${path}`, { headers: { accept } }),
    { next: async () => next }
  );

// Netlify only runs the function where the config matches the whole path
const matches = (pattern: string, path: string) =>
  new RegExp(`^(?:${pattern})$`).test(path);
const runs = (path: string) =>
  matches(config.pattern, path) &&
  !config.excludedPattern.some(pattern => matches(pattern, path));

describe('notFound', () => {
  // On snapshot.box and on custom domains (a space's or an organization's)
  it('leaves every route of the app to the redirect', async () => {
    const paths = [defaultRoutes, whiteLabelRoutes, orgRootRoutes].flatMap(
      routes =>
        createRouter({ history: createMemoryHistory(), routes })
          .getRoutes()
          .map(route => route.path)
    );
    // The first segment, when it's fixed text rather than a :param
    const segments = new Set(
      paths.map(path => path.split('/')[1]).filter(s => s && !s.startsWith(':'))
    );
    expect(segments.size).toBeGreaterThan(15);
    for (const segment of segments) {
      expect(await get(`/${segment}/x`), segment).toBeUndefined();
    }
  });

  it.each([
    '/',
    '/s:ens.eth',
    '/s%3Aens.eth/proposal/0x1',
    '/eth:0x1/proposals',
    '/ens.eth',
    '/aave',
    '/delegate/safe.eth',
    '/strategy/erc20-balance-of',
    '/sitemaps/ens.eth.xml',
    '/llms.txt'
  ])('leaves %s to the app or its file', async path => {
    expect(await get(path)).toBeUndefined();
  });

  it('serves real files, whatever the path', async () => {
    const file = new Response('export {}', { status: 200 });
    expect(await get('/assets/index.js', 'text/html', file)).toBe(file);
    const elsewhere = new Response(null, {
      status: 302,
      headers: { location: 'https://sh5.co/x' }
    });
    expect(await get('/x', 'text/html', elsewhere)).toBe(elsewhere);
  });

  it.each([
    '/some-path-that-does-not-exist',
    '/.well-known/api-catalog',
    '/.env',
    '/wp-admin/install.php'
  ])('answers %s with a 404', async path => {
    expect(runs(path)).toBe(true);
    const res = (await get(path))!;
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('vary')).toBe('Accept');
    expect(await res.text()).toContain('Page not found');
  });

  it('answers in Markdown when asked', async () => {
    const res = (await get('/nothing-here', 'text/markdown'))!;
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe(
      'text/markdown; charset=utf-8'
    );
    expect(await res.text()).toContain(
      '- For agents: https://snapshot.box/llms.txt'
    );
  });

  it('keeps the requested path out of the page', async () => {
    const res = (await get('/<script>alert(1)</script>'))!;
    expect(await res.text()).not.toContain('<script>');
  });

  it.each([
    '/',
    '/assets/index.js',
    '/s:ens.eth',
    '/s:ens.eth/proposal/0x1',
    '/llms.txt',
    '/.netlify/x'
  ])("doesn't run on %s", path => {
    expect(runs(path)).toBe(false);
  });
});
