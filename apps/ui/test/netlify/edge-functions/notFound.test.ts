// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import defaultRoutes from '@/routes/default';
import { orgRootRoutes } from '@/routes/organization';
import whiteLabelRoutes from '@/routes/whiteLabel';
import notFound, { config } from '../../../netlify/edge-functions/notFound';

const get = (path: string, accept = 'text/html') =>
  notFound(new Request(`https://snapshot.box${path}`, { headers: { accept } }));

// Netlify only runs the function where the config matches
const runs = (path: string) =>
  new RegExp(config.pattern).test(path) &&
  !config.excludedPattern.some(pattern => new RegExp(pattern).test(path));

describe('notFound', () => {
  // On snapshot.box and on custom domains (a space's or an organization's)
  it('leaves every route of the app to the redirect', () => {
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
      expect(get(`/${segment}/x`), segment).toBeUndefined();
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
  ])('leaves %s to the app or its file', path => {
    expect(get(path)).toBeUndefined();
  });

  it.each([
    '/some-path-that-does-not-exist',
    '/.well-known/api-catalog',
    '/.env',
    '/wp-admin/install.php'
  ])('answers %s with a 404', async path => {
    expect(runs(path)).toBe(true);
    const res = get(path)!;
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('vary')).toBe('Accept');
    expect(await res.text()).toContain('Page not found');
  });

  it('answers in Markdown when asked', async () => {
    const res = get('/nothing-here', 'text/markdown')!;
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe(
      'text/markdown; charset=utf-8'
    );
    expect(await res.text()).toContain(
      '- For agents: https://snapshot.box/llms.txt'
    );
  });

  it('keeps the requested path out of the page', async () => {
    const res = get('/<script>alert(1)</script>')!;
    expect(await res.text()).not.toContain('<script>');
  });

  it.each(['/', '/assets/index.js', '/s:ens.eth', '/llms.txt', '/.netlify/x'])(
    "doesn't run on %s",
    path => {
      expect(runs(path)).toBe(false);
    }
  );
});
