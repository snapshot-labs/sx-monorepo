// The home page as Markdown for agents that ask for it: llms.txt, which says
// what Snapshot is and where to go next. Only on Snapshot's own hosts: a
// custom domain's home page is its space
const OWN_HOST = /(^|\.)snapshot\.(box|org)$|\.netlify\.app$|^localhost$/;

export default async (request: Request): Promise<Response | undefined> => {
  const url = new URL(request.url);
  if (!OWN_HOST.test(url.hostname)) return;

  const res = await fetch(new URL('/llms.txt', url), {
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) return;
  return new Response(res.body, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      vary: 'Accept'
    }
  });
};

export const config = {
  path: '/',
  header: { accept: 'text/markdown' },
  onError: 'bypass'
};
