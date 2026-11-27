// Bundles src/main.ts with core into one Apps Script file (dist/Code.js) plus the manifest.
import { copyFileSync, mkdirSync } from 'node:fs';
import { build } from 'esbuild';

/** Exports of src/main.ts that Apps Script calls by name (web app, triggers, menu). */
const ENTRY_POINTS = ['doPost', 'doGet', 'runJob', 'onSheetEdit', 'setup', 'onOpen', 'menuRunJob', 'menuFillCodes', 'menuSortClaims'];

mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/Code.js',
  bundle: true,
  format: 'iife',
  globalName: 'CW',
  // Apps Script's V8 runtime; lower syntax keeps esbuild output on the safe side.
  target: 'es2019',
  charset: 'utf8',
  legalComments: 'none',
  footer: { js: ENTRY_POINTS.map((name) => `function ${name}(e) { return CW.${name}(e); }`).join('\n') },
  logLevel: 'info',
});
copyFileSync('appsscript.json', 'dist/appsscript.json');
