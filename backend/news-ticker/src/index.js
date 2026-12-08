// Every 15 minutes: ask GitHub to run the news update workflow.
// A run that is already waiting in the "pages" concurrency group is replaced, never stacked.
async function dispatch(env) {
  const r = await fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/${env.WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN_DISPATCH}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'vaagai-news-ticker',
      'x-github-api-version': '2022-11-28',
    },
    body: JSON.stringify({ ref: env.REF }),
  });
  const ok = r.status === 204;
  console.log(`dispatch ${ok ? 'ok' : 'FAILED'} status=${r.status}${ok ? '' : ' ' + (await r.text()).slice(0, 300)}`);
  return ok;
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(dispatch(env));
  },
  async fetch() {
    return new Response('vaagai news ticker: runs on a timer, nothing to see here.\n', { status: 200 });
  },
};
