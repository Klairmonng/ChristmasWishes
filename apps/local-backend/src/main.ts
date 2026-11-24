import { fileURLToPath } from 'node:url';
import { startLocalBackend } from './server';

const args = process.argv.slice(2);
const arg = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1]! : fallback;
};

const port = Number(arg('port', '8788'));
const siteUrl = arg('site', 'http://localhost:8787');
const dataFile = fileURLToPath(new URL('../.local/data.json', import.meta.url));
const secret = process.env.BACKEND_SECRET ?? 'local-dev-secret';

const { ready } = startLocalBackend({ port, siteUrl, dataFile, secret, tickMs: 30_000 });
ready.then((p) => {
  console.log(`Local backend on http://127.0.0.1:${p}`);
  console.log(`  Admin (stands in for the Google Sheet): http://127.0.0.1:${p}/admin`);
  console.log(`  Email links point to ${siteUrl}`);
});
