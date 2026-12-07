// What path links get. The app routes on the hash (/#/…), so the server only sees
// a path for links typed or shared without it:
// - a space or proposal (s:ens.eth, its colon maybe encoded): the redirect into the
//   app, or its Markdown page for agents that ask for Markdown
// - anything else that isn't a file: _redirects answers 404 with the app, which
//   moves the path into the hash (src/routes/index.ts); agents asking for Markdown
//   get this Markdown 404 instead
// crawlers.ts (bot previews, .md pages) runs later in the chain, after every
// uncached function, so this one asks the rest of the chain first and only acts
// when the answer is the app's 404.
const MARKDOWN_PAGE = /^\/[^/]+(\/proposal\/[^/]+)?$/;

const NOT_FOUND = (origin: string) => `# Page not found

There is no page at this address. Spaces and proposals live at paths like \`/s:ens.eth\` and \`/s:ens.eth/proposal/<id>\`, and adding \`.md\` gives Markdown.

- Snapshot: ${origin}
- For agents: ${origin}/llms.txt
- Sitemap: ${origin}/sitemap.xml
- Docs: https://docs.snapshot.box
`;

export default async (
  request: Request,
  context: { next: () => Promise<Response> }
): Promise<Response | undefined> => {
  const url = new URL(request.url);
  const isMarkdown = request.headers.get('accept')?.includes('text/markdown');

  const isSpace = /:|%3a/i.test(url.pathname.split('/')[1]);
  const redirect = (location: string) =>
    new Response(null, { status: 302, headers: { location, vary: 'Accept' } });

  if (isSpace && isMarkdown && MARKDOWN_PAGE.test(url.pathname)) {
    return redirect(`${url.pathname}.md`);
  }
  if (!isSpace && !isMarkdown) return;

  // A bot preview, a file or a proxied sitemap answers as is
  const res = await context.next();
  if (res.status !== 404) return res;
  if (isSpace) return redirect(`/${url.search}#${url.pathname}`);
  return new Response(NOT_FOUND(url.origin), {
    status: 404,
    headers: { 'content-type': 'text/markdown; charset=utf-8', vary: 'Accept' }
  });
};

// Netlify matches a pattern against the whole path. The app's assets, .md pages
// (crawlers.ts) and files (a dot in the first segment before any colon, so never
// a space like s:ens.eth) never run the function
export const config = {
  pattern: '^/.+$',
  excludedPattern: [
    '^/assets/.*$',
    '^/\\.netlify/.*$',
    '^/.*\\.md$',
    '^/[^./:%][^/:%]*\\..*$'
  ],
  onError: 'bypass'
};
