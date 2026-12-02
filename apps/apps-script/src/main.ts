/// <reference types="google-apps-script" />
/**
 * Apps Script entry points. The build bundles this file with core and adds a top-level function
 * for each export listed in build.mjs, because Apps Script only calls global functions.
 */
import { handleRpc, tick, type Result, type TickReport } from '@cw/core';
import { gasContext, gasSecurity, type GasContext } from './gas';
import { TAB } from './schema';
import { applyAddressDropdown, runSetup } from './setup';

const MAX_LOG_ROWS = 5000;
const KEEP_LOG_ROWS = 4000;
/** Cache flags so edits made while the job runs get one more run instead of a second, competing job. */
const JOB_RUNNING = 'jobRunning';
const JOB_AGAIN = 'jobAgain';
const JOB_FLAG_TTL_S = 300;
const MAX_EXTRA_RUNS = 3;
/** Edits in these tabs can need emails or codes right away. */
const EDIT_TABS: readonly string[] = [TAB.claims, TAB.children, TAB.settings];

/** The Worker's signed RPC calls. Apps Script can't read headers, so everything is in the body. */
export function doPost(e: GoogleAppsScript.Events.DoPost) {
  let result: Result<unknown>;
  try {
    const ctx = gasContext();
    result = handleRpc(e?.postData?.contents ?? '', ctx.deps, gasSecurity(ctx.cfg.backendSecret));
  } catch {
    result = { ok: false, error: 'backend_unavailable' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

/** Nothing is public here; the Worker uses the `health` RPC. */
export function doGet() {
  return ContentService.createTextOutput('ok');
}

/**
 * The job: codes, expiry, approvals, notifications, reminders, deletion, digest. Runs every 5 minutes and
 * right after organizers edit the Sheet (`onSheetEdit`).
 */
export function runJob(): TickReport {
  const cache = CacheService.getScriptCache();
  cache.put(JOB_RUNNING, '1', JOB_FLAG_TTL_S);
  try {
    let report = runJobOnce();
    for (let i = 0; i < MAX_EXTRA_RUNS && cache.get(JOB_AGAIN); i++) {
      cache.remove(JOB_AGAIN);
      report = runJobOnce();
    }
    return report;
  } finally {
    cache.remove(JOB_RUNNING);
  }
}

/**
 * Installable on-edit trigger (set up by `setup`), so a status change sends its email within seconds
 * instead of waiting for the 5-minute run. Runs as the Sheet's owner, whoever made the edit.
 */
export function onSheetEdit(e: GoogleAppsScript.Events.SheetsOnEdit) {
  const tab = e?.range?.getSheet().getName() ?? '';
  if (!EDIT_TABS.includes(tab)) return;
  const cache = CacheService.getScriptCache();
  if (cache.get(JOB_RUNNING)) {
    cache.put(JOB_AGAIN, '1', JOB_FLAG_TTL_S);
    return;
  }
  runJob();
}

function runJobOnce(): TickReport {
  const ctx = gasContext();
  const { repo, deps } = ctx;
  deps.lock.run(() => {
    const codes = repo.fillChildCodes();
    if (codes.length) repo.log({ at: new Date().toISOString(), level: 'info', event: 'child_codes_filled', detail: codes.join(', ') });
  });
  const report = tick(deps);
  const housekeeping: [string, () => void][] = [
    ['states', () => deps.lock.run(() => repo.syncChildStates())],
    ['addresses', () => syncAddressDropdown(ctx)],
    ['problems', () => reportProblems(ctx)],
    ['log', () => trimLog(ctx)],
  ];
  for (const [name, run] of housekeeping) {
    try {
      run();
    } catch (e) {
      report.failedSteps.push(name);
      repo.log({
        at: new Date().toISOString(),
        level: 'error',
        event: 'job_step_failed',
        detail: `${name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200),
      });
    }
  }
  return report;
}

/** Creates or repairs the tabs, dropdowns, protection and the job trigger. Run from the editor or the menu. */
export function setup() {
  const ctx = gasContext();
  const done = ctx.deps.lock.run(() => runSetup(ctx));
  tell(ctx, done.length ? done.join('\n') : 'Всичко е наред.', 'Настройка');
}

export function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Коледни желания')
    .addItem('Пусни проверката сега', 'menuRunJob')
    .addItem('Попълни кодовете на децата', 'menuFillCodes')
    .addItem('Подреди Claims по дете и дата', 'menuSortClaims')
    .addSeparator()
    .addItem('Настрой / поправи таблицата', 'setup')
    .addToUi();
}

export function menuRunJob() {
  const report = runJob();
  const ctx = gasContext();
  const failed = report.failedSteps.length ? ` Грешки: ${report.failedSteps.join(', ')} (виж Log).` : '';
  tell(ctx, `Изпратени известия: ${report.notified}. Отказани: ${report.declined}. Изтекли: ${report.expired}.${failed}`);
}

export function menuFillCodes() {
  const ctx = gasContext();
  const codes = ctx.deps.lock.run(() => {
    const given = ctx.repo.fillChildCodes();
    ctx.repo.syncChildStates();
    return given;
  });
  tell(ctx, codes.length ? `Нови кодове: ${codes.join(', ')}` : 'Всички деца вече имат код.');
}

/** Sorts Claims by child code, then date. Run by organizers, so rows never move while they edit. */
export function menuSortClaims() {
  const ctx = gasContext();
  ctx.deps.lock.run(() => {
    const sheet = ctx.ss.getSheetByName(TAB.claims);
    if (!sheet || sheet.getLastRow() < 3) return;
    const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]!.map((h) => String(h).trim().toLowerCase());
    const code = header.indexOf('child_code') + 1;
    const created = header.indexOf('created_at') + 1;
    if (!code || !created) throw new Error('Claims needs child_code and created_at columns');
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn())
      .sort([
        { column: code, ascending: true },
        { column: created, ascending: true },
      ]);
  });
  tell(ctx, 'Claims е подреден.');
}

function syncAddressDropdown(ctx: GasContext) {
  const list = ctx.repo.getSettings().childAddresses;
  const key = JSON.stringify(list);
  if (ctx.repo.getMeta('addressDropdown') === key) return;
  const sheet = ctx.ss.getSheetByName(TAB.children);
  if (!sheet) return;
  applyAddressDropdown(sheet, list);
  ctx.repo.setMeta('addressDropdown', key);
}

/** Logs each unreadable Claims row once, so organizers see it in the digest. */
function reportProblems(ctx: GasContext) {
  ctx.repo.listClaims();
  const reported = new Set<string>(JSON.parse(ctx.repo.getMeta('reportedProblems') ?? '[]') as string[]);
  const fresh = ctx.repo.problems().filter((p) => !reported.has(p));
  for (const p of fresh) {
    ctx.repo.log({ at: new Date().toISOString(), level: 'error', event: 'sheet_problem', detail: p.slice(0, 200) });
    reported.add(p);
  }
  if (fresh.length) ctx.repo.setMeta('reportedProblems', JSON.stringify([...reported].slice(-200)));
}

function trimLog(ctx: GasContext) {
  const sheet = ctx.ss.getSheetByName(TAB.log);
  if (!sheet) return;
  const rows = sheet.getLastRow() - 1;
  if (rows > MAX_LOG_ROWS) sheet.deleteRows(2, rows - KEEP_LOG_ROWS);
}

/** A toast in the Sheet, or the execution log when run from the editor. */
function tell(ctx: GasContext, message: string, title = 'Коледни желания') {
  try {
    ctx.ss.toast(message, title, 10);
  } catch {
    /* no UI */
  }
  console.log(`${title}: ${message}`);
}
