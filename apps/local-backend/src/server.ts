import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { handleRpc, tick } from '@cw/core';
import { adminRedirect, handleAdminPost, parseAdminView, renderAdmin, renderEmailPreview } from './admin';
import { localDeps, localSecurity } from './deps';
import { FileStore } from './store';

export interface LocalBackendOptions {
  /** JSON data file; null keeps everything in memory (tests). */
  dataFile: string | null;
  siteUrl: string;
  secret: string;
  /** Job interval in ms; 0 disables the timer. */
  tickMs: number;
}

const MAX_BODY = 64 * 1024;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: string, type: string, extra: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(body);
}

export function startLocalBackend(opts: LocalBackendOptions & { port: number; host?: string }) {
  const store = new FileStore(opts.dataFile);
  const deps = localDeps(store, opts.siteUrl);
  const security = localSecurity(opts.secret);

  const server: Server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;

      if (req.method === 'POST' && path === '/rpc') {
        const body = await readBody(req);
        return send(res, 200, JSON.stringify(handleRpc(body, deps, security)), 'application/json; charset=utf-8');
      }
      if (req.method === 'GET' && (path === '/' || path === '/admin' || path === '/admin/')) {
        if (path === '/') return send(res, 302, '', 'text/plain', { Location: '/admin' });
        return send(res, 200, renderAdmin(store, deps, parseAdminView(url.searchParams)), 'text/html; charset=utf-8');
      }
      const preview = path.match(/^\/admin\/email-preview\/([a-z_]+)\/([a-z]{2})$/);
      if (req.method === 'GET' && preview) {
        const html = renderEmailPreview(deps, preview[1]!, preview[2]!);
        return html ? send(res, 200, html, 'text/html; charset=utf-8') : send(res, 404, 'not found', 'text/plain');
      }
      const outbox = path.match(/^\/admin\/outbox\/(\d+)$/);
      if (req.method === 'GET' && outbox) {
        const entry = store.data.outbox.find((o) => o.id === Number(outbox[1]));
        return entry?.html
          ? send(res, 200, entry.html, 'text/html; charset=utf-8')
          : send(res, 404, 'not found', 'text/plain');
      }
      if (req.method === 'POST' && path.startsWith('/admin/')) {
        const form = new URLSearchParams(await readBody(req));
        const section = handleAdminPost(store, deps, path, form);
        return send(res, 303, '', 'text/plain', { Location: adminRedirect(section, url.searchParams) });
      }
      return send(res, 404, 'not found', 'text/plain');
    } catch (e) {
      console.error('[local-backend]', e instanceof Error ? e.message : e);
      return send(res, 500, JSON.stringify({ ok: false, error: 'internal' }), 'application/json');
    }
  });

  const timer = opts.tickMs > 0 ? setInterval(() => tick(deps), opts.tickMs) : undefined;
  server.on('close', () => timer && clearInterval(timer));

  const ready = new Promise<number>((resolve) => {
    server.listen(opts.port, opts.host ?? '127.0.0.1', () => {
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : opts.port);
    });
  });

  return { server, store, deps, ready };
}
