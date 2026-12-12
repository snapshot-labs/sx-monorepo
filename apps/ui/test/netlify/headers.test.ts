import { readFileSync } from 'fs';
import { expect, it } from 'vitest';

const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

it('lets the hosts allowed in main.ts, and only them, frame the app', () => {
  const knownHosts =
    read('src/main.ts')
      .match(/const knownHosts = \[([^\]]*)\]/)?.[1]
      .match(/'[^']+'/g) ?? [];
  const frameAncestors =
    read('public/_headers').match(/frame-ancestors ([^;\n]*)/)?.[1] ?? '';

  expect(knownHosts.length).toBeGreaterThan(0);
  expect(frameAncestors.split(' ')).toEqual([
    "'self'",
    ...knownHosts.map(host => `https://${host.slice(1, -1)}`)
  ]);
});
