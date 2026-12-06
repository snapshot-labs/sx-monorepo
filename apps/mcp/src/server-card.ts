import { SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';
import { type Request, type Response } from 'express';
import pkg from '../package.json' with { type: 'json' };
import registry from '../server.json' with { type: 'json' };

export const ICONS = [
  { src: 'https://snapshot.box/favicon-dark.svg', mimeType: 'image/svg+xml', sizes: ['any'], theme: 'light' as const },
  { src: 'https://snapshot.box/favicon.svg', mimeType: 'image/svg+xml', sizes: ['any'], theme: 'dark' as const }
];

// What agents read to find and identify this server before connecting (MCP's
// server card extension, served at <server URL>/server-card). The identity is
// the MCP registry entry's; tools stay out, agents list them live
export const serverCard = {
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: registry.name,
  title: registry.title,
  description: registry.description,
  version: pkg.version,
  websiteUrl: registry.websiteUrl,
  repository: registry.repository,
  icons: ICONS,
  remotes: registry.remotes.map(remote => ({
    ...remote,
    supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS
  }))
};

// Public and read-only, so any site may read it (the extension's CORS and caching rules).
// Express adds the ETag and answers If-None-Match with a 304
export function sendServerCard(req: Request, res: Response): void {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET',
    'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
    'Access-Control-Expose-Headers': 'ETag',
    'Cache-Control': 'public, max-age=3600'
  });
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  res.type('application/mcp-server-card+json').send(JSON.stringify(serverCard));
}
