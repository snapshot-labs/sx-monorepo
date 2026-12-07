import { type AddressInfo } from 'node:net';
import { afterAll, describe, expect, it } from 'bun:test';
import express from 'express';
import { sendServerCard, serverCard } from '../src/server-card.js';

const app = express();
app.route('/server-card').get(sendServerCard).options(sendServerCard);
const server = app.listen(0);
const url = `http://localhost:${(server.address() as AddressInfo).port}/server-card`;
afterAll(() => {
  server.close();
});

describe('server card', () => {
  it('follows the server card schema', () => {
    expect(serverCard.$schema).toBe(
      'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json'
    );
    expect(serverCard.name).toMatch(/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    expect(serverCard.description.length).toBeLessThanOrEqual(100);
    // Only the extension's fields: tools stay out, agents list them live
    expect(Object.keys(serverCard).sort()).toEqual([
      '$schema',
      'description',
      'icons',
      'name',
      'remotes',
      'repository',
      'title',
      'version',
      'websiteUrl'
    ]);
    expect(serverCard.remotes).toEqual([
      expect.objectContaining({
        type: 'streamable-http',
        url: 'https://mcp.snapshot.box'
      })
    ]);
  });

  it('serves it with its media type, CORS and caching', async () => {
    const res = await fetch(url, {
      headers: { accept: 'application/mcp-server-card+json' }
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toStartWith(
      'application/mcp-server-card+json'
    );
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('access-control-expose-headers')).toBe('ETag');
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(await res.json()).toEqual(JSON.parse(JSON.stringify(serverCard)));

    const again = await fetch(url, {
      headers: { 'if-none-match': res.headers.get('etag')! }
    });
    expect(again.status).toBe(304);
    const stale = await fetch(url, {
      headers: { 'if-none-match': 'W/"stale"' }
    });
    expect(stale.status).toBe(200);
  });

  it('answers the browser preflight', async () => {
    const res = await fetch(url, { method: 'OPTIONS' });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toBe(
      'Content-Type, If-None-Match'
    );
  });
});
