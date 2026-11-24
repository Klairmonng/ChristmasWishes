import { handleApi } from './api';
import type { Env } from './env';
import { defaultRuntime } from './runtime';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, defaultRuntime());

    // Static files are served before the Worker runs; anything reaching here has no matching file.
    const notFound = await env.ASSETS.fetch(new Request(new URL('/404.html', url)));
    return new Response(notFound.body, { status: 404, headers: notFound.headers });
  },
} satisfies ExportedHandler<Env>;
