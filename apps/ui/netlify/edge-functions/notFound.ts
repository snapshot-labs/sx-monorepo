import aliases from '../../src/helpers/aliases.json' with { type: 'json' };

// A real 404 for paths that can't be a page of the app, so agents don't take
// every path for a page. App paths keep _redirects' 302 to /#/.
// First segments of the app's routes (src/routes, white-label pages included),
// the legacy redirects in src/routes/index.ts and legacy space names; the
// test checks them against src/routes
const APP_PATHS = new Set([
  'about',
  'contacts',
  'create',
  'delegate',
  'delegates',
  'discussions',
  'ecosystem',
  'explore',
  'home',
  'leaderboard',
  'network',
  'notifications',
  'org',
  'playground',
  'privacy-policy',
  'pro',
  'profile',
  'proposal',
  'proposals',
  'settings',
  'sitemaps',
  'strategy',
  'terms-of-use',
  'treasury',
  'upgrade',
  ...Object.keys(aliases)
]);

const MARKDOWN = (origin: string) => `# Page not found

There is no page at this address. Spaces and proposals live at paths like \`/s:ens.eth\` and \`/s:ens.eth/proposal/<id>\`, and adding \`.md\` gives Markdown.

- Snapshot: ${origin}
- For agents: ${origin}/llms.txt
- Sitemap: ${origin}/sitemap.xml
- Docs: https://docs.snapshot.box
`;

const HTML = `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Page not found</title>
<body style="font-family: system-ui, sans-serif; margin: 4rem 1rem; text-align: center">
<h1>Page not found</h1>
<p>There is no page at this address. <a href="/">Go to Snapshot</a></p>
</body>
</html>
`;

export default async (
  request: Request,
  context: { next: () => Promise<Response> }
): Promise<Response | undefined> => {
  const url = new URL(request.url);
  const first = url.pathname.split('/')[1];
  // The home page, a space (s:ens.eth, its colon maybe encoded), an ENS name or a file
  if (!first || /:|%3a|^[^.].*\./i.test(first) || APP_PATHS.has(first)) {
    return;
  }

  // Netlify answers first: a real file (the app's /assets) is served as is, and
  // only what _redirects would send to the app becomes a 404
  const res = await context.next();
  if (res.status !== 302 || !res.headers.get('location')?.startsWith('/#/')) {
    return res;
  }

  const isMarkdown = request.headers.get('accept')?.includes('text/markdown');
  return new Response(isMarkdown ? MARKDOWN(url.origin) : HTML, {
    status: 404,
    headers: {
      'content-type': isMarkdown
        ? 'text/markdown; charset=utf-8'
        : 'text/html; charset=utf-8',
      vary: 'Accept'
    }
  });
};

// The same exclusions as above, so most requests never run the function.
// Netlify matches a pattern against the whole path
export const config = {
  pattern: '^/.+$',
  excludedPattern: [
    '^/assets/.*$',
    '^/\\.netlify/.*$',
    '^/[^/]*(:|%3[aA]).*$',
    '^/[^./][^/]*\\..*$'
  ],
  onError: 'bypass'
};
