// Runs before `wrangler deploy --env production` (the "build" command of the production env in
// wrangler.jsonc). Stops the deploy while the production settings still have PASTE- placeholders or other
// values the live site cannot work without. Secrets are not in the file; /admin warns about those.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** JSON with // and /* comments and trailing commas, as wrangler.jsonc allows. */
export function parseJsonc(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2);
      if (i < 0) break;
      i++;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

const TEST_SITEKEY = /^[123]x0{20}/;

/** What is wrong with the production env of a parsed wrangler config. Empty: ready to deploy. */
export function productionProblems(config) {
  const env = config?.env?.production;
  if (!env) return ['There is no "production" part in wrangler.jsonc.'];
  const out = [];
  const walk = (value, path) => {
    if (typeof value === 'string' && value.includes('PASTE-')) out.push(`${path} still says "${value}".`);
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`);
  };
  walk(env.routes, 'routes');
  walk(env.vars, 'vars');
  const vars = env.vars ?? {};
  const text = (k) => String(vars[k] ?? '').trim();
  if (!/^https:\/\/[^/\s]+/.test(text('SITE_URL'))) out.push('vars.SITE_URL must be the website address with https://, for example "https://example.org".');
  if (!text('TURNSTILE_SITEKEY')) out.push('vars.TURNSTILE_SITEKEY is empty: paste the Turnstile site key.');
  else if (TEST_SITEKEY.test(text('TURNSTILE_SITEKEY'))) out.push('vars.TURNSTILE_SITEKEY is a Cloudflare test key: paste your own site key.');
  if (!text('ADMIN_EMAILS')) out.push('vars.ADMIN_EMAILS is empty: nobody could open /admin. Add the organizers\' addresses.');
  if (env.workers_dev !== false) out.push('"workers_dev" must stay false, or the site gets a second address.');
  return [...new Set(out)];
}

function main() {
  const file = fileURLToPath(new URL('../wrangler.jsonc', import.meta.url));
  const config = parseJsonc(readFileSync(file, 'utf8'));
  const problems = productionProblems(config);
  if (problems.length) {
    console.error('\nNot deployed. Fix these in the "production" part of apps/worker/wrangler.jsonc, then deploy again:\n');
    for (const p of problems) console.error(`  - ${p}`);
    console.error('');
    process.exit(1);
  }
  const allowlist = String(config.env.production.vars?.EMAIL_ALLOWLIST ?? '').trim();
  console.log('Production settings are filled in.');
  if (allowlist) console.log(`Test mode: emails go only to ${allowlist} (EMAIL_ALLOWLIST).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
