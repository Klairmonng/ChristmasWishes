import { handleAdmin, type AdminStore } from './admin/handler';
import { CHILDREN_KEY, handleApi } from './api';
import { BREVO_EVENTS_PATH, handleBrevoEvents, type EmailEventStore } from './brevo-events';
import type { Env } from './env';
import { defaultRuntime } from './runtime';
import { storeStub, usesStore } from './store/config';

export { WishesStore } from './store/durable-object';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Before the public API: Brevo calls from few addresses and must not hit the per-address rate limit.
    if (url.pathname === BREVO_EVENTS_PATH || url.pathname.startsWith(`${BREVO_EVENTS_PATH}/`)) return handleBrevoEvents(request, env, () => storeStub(env) as unknown as EmailEventStore);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, defaultRuntime());

    // The admin page exists only with the Cloudflare backend; with the Sheet, the Sheet is the admin page.
    if (usesStore(env) && (url.pathname === '/admin' || url.pathname.startsWith('/admin/'))) {
      const rt = defaultRuntime();
      return handleAdmin(request, env, {
        store: () => storeStub(env) as unknown as AdminStore,
        fetch: rt.fetch,
        onChange: () => rt.cache.delete(CHILDREN_KEY),
      });
    }

    // Static files are served before the Worker runs; anything reaching here has no matching file.
    const notFound = await env.ASSETS.fetch(new Request(new URL('/404.html', url)));
    return new Response(notFound.body, { status: 404, headers: notFound.headers });
  },

  /** Cron Trigger: expiry, approvals, reminders, data deletion and the daily digest. */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (!usesStore(env)) return;
    ctx.waitUntil(storeStub(env).runJob());
  },
} satisfies ExportedHandler<Env>;
