/// <reference types="google-apps-script" />
import {
  CATEGORIES,
  CLAIM_STATUSES,
  DEFAULT_SETTINGS,
  defaultEmailText,
  EMAIL_KINDS,
  emailTextKey,
  FIELD_MODES,
  HANDOFF_MODES,
  LANGS,
} from '@cw/core';
import type { GasContext } from './gas';
import {
  CHILD_HEADERS,
  CLAIM_COLUMNS,
  CLAIM_EDITABLE,
  CLAIM_HEADERS,
  cellText,
  LOG_HEADERS,
  MESSAGES_HEADERS,
  normalizeHeader,
  QUEUE_COLUMNS,
  queueFormula,
  SETTINGS_HEADERS,
  TAB,
  toCell,
} from './schema';
import { SETTING_KEYS, settingKind, settingsCells } from './settings-sheet';

type Sheet = GoogleAppsScript.Spreadsheet.Sheet;

const TIME_ZONE = 'Europe/Sofia';
const JOB_FUNCTION = 'runJob';
const EDIT_FUNCTION = 'onSheetEdit';
// Every minute would use up the free account's 90 minutes of trigger time a day; edits run the job right away.
const JOB_MINUTES = 5;
const PROTECTION_NOTE = 'Christmas Wishes: managed by the script';

/**
 * Creates or repairs every tab. Safe to run again: existing rows and values are kept, missing
 * columns are added at the end, and missing Settings and Messages rows are filled with defaults.
 */
export function runSetup(ctx: GasContext): string[] {
  const { ss, repo } = ctx;
  const done: string[] = [];
  ss.setSpreadsheetTimeZone(TIME_ZONE);

  const children = ensureTab(ss, TAB.children, CHILD_HEADERS, done);
  const claims = ensureTab(ss, TAB.claims, CLAIM_HEADERS, done);
  const queue = ensureTab(ss, TAB.queue, QUEUE_COLUMNS, done);
  const settings = ensureTab(ss, TAB.settings, SETTINGS_HEADERS, done);
  const messages = ensureTab(ss, TAB.messages, MESSAGES_HEADERS, done);
  const log = ensureTab(ss, TAB.log, LOG_HEADERS, done);

  seedSettings(settings, done);
  repo.refresh();
  seedMessages(messages, ctx, done);
  formatChildren(children, ctx);
  formatClaims(claims);
  buildQueue(queue, claims);
  formatSettings(settings);
  formatMessages(messages);
  warnOnly(log, []);
  ensureJobTrigger(done);
  ensureEditTrigger(ss, done);

  repo.refresh();
  const codes = repo.fillChildCodes();
  if (codes.length) done.push(`Child codes filled: ${codes.join(', ')}`);
  repo.syncChildStates();
  return done;
}

function columns(sheet: Sheet): Map<string, number> {
  const width = sheet.getLastColumn();
  const header = width ? sheet.getRange(1, 1, 1, width).getValues()[0]! : [];
  return new Map(header.map((h, i) => [normalizeHeader(h), i + 1] as const).filter(([h]) => h));
}

function ensureTab(ss: GoogleAppsScript.Spreadsheet.Spreadsheet, name: string, headers: readonly string[], done: string[]): Sheet {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    done.push(`Tab created: ${name}`);
  }
  const have = columns(sheet);
  const missing = headers.filter((h) => !have.has(h));
  if (missing.length) {
    const start = have.size ? sheet.getLastColumn() + 1 : 1;
    if (sheet.getMaxColumns() < start + missing.length - 1) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), start + missing.length - 1 - sheet.getMaxColumns());
    }
    sheet.getRange(1, start, 1, missing.length).setValues([missing]);
    if (have.size) done.push(`${name}: columns added: ${missing.join(', ')}`);
  }
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight('bold');
  return sheet;
}

/** The whole column below the header. */
function body(sheet: Sheet, col: number) {
  return sheet.getRange(2, col, Math.max(sheet.getMaxRows() - 1, 1), 1);
}

const dropdown = (values: readonly string[], allowInvalid = false) =>
  SpreadsheetApp.newDataValidation().requireValueInList([...values], true).setAllowInvalid(allowInvalid).build();
const checkbox = () => SpreadsheetApp.newDataValidation().requireCheckbox().build();

/** Warning-only protection of the whole tab, except the given columns. */
function warnOnly(sheet: Sheet, editableCols: number[]) {
  for (const p of sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET)) {
    if (p.getDescription() === PROTECTION_NOTE) p.remove();
  }
  const protection = sheet.protect().setDescription(PROTECTION_NOTE).setWarningOnly(true);
  if (editableCols.length) protection.setUnprotectedRanges(editableCols.map((c) => body(sheet, c)));
}

function formatChildren(sheet: Sheet, ctx: GasContext) {
  const col = columns(sheet);
  for (const h of ['code', 'first_name', 'first_name_latin', 'wish_bg', 'wish_mk', 'wish_en', 'address', 'state', 'internal_notes']) {
    body(sheet, col.get(h)!).setNumberFormat('@');
  }
  body(sheet, col.get('category')!).setDataValidation(dropdown(CATEGORIES));
  body(sheet, col.get('published')!).setDataValidation(checkbox());
  body(sheet, col.get('guardian_consent')!).setDataValidation(checkbox());
  applyAddressDropdown(sheet, ctx.repo.getSettings().childAddresses);
  const editable = CHILD_HEADERS.filter((h) => h !== 'state').map((h) => col.get(h)!);
  warnOnly(sheet, editable);
}

/** Children.address dropdown from the `child_addresses` setting. Run again when the list changes. */
export function applyAddressDropdown(sheet: Sheet, addresses: string[]) {
  const range = body(sheet, columns(sheet).get('address')!);
  if (addresses.length) range.setDataValidation(dropdown(addresses));
  else range.clearDataValidations();
}

function formatClaims(sheet: Sheet) {
  const col = columns(sheet);
  for (const [header, , type] of CLAIM_COLUMNS) {
    const range = body(sheet, col.get(header)!);
    if (type === 'bool') range.setDataValidation(checkbox());
    // Plain text, so phone numbers keep their + and timestamps stay as written.
    else if (type !== 'int') range.setNumberFormat('@');
  }
  body(sheet, col.get('status')!).setDataValidation(dropdown(CLAIM_STATUSES));
  body(sheet, col.get('handoff_mode')!).setDataValidation(dropdown(HANDOFF_MODES));
  warnOnly(sheet, CLAIM_EDITABLE.map((h) => col.get(h)!));
}

function buildQueue(queue: Sheet, claims: Sheet) {
  const claimCols = new Map([...columns(claims)].map(([h, i]) => [h, i - 1] as const));
  queue.getRange(1, 1, 1, QUEUE_COLUMNS.length).setValues([QUEUE_COLUMNS]);
  if (queue.getMaxRows() > 1) queue.getRange(2, 1, queue.getMaxRows() - 1, queue.getMaxColumns()).clearContent();
  queue.getRange(2, 1).setFormula(queueFormula(claimCols));
  warnOnly(queue, []);
}

function seedSettings(sheet: Sheet, done: string[]) {
  const col = columns(sheet);
  const last = sheet.getLastRow();
  const keys = new Set(
    last > 1
      ? sheet
          .getRange(2, col.get('key')!, last - 1, 1)
          .getValues()
          .map((r) => cellText(r[0]).toLowerCase())
      : [],
  );
  const defaults = settingsCells(DEFAULT_SETTINGS);
  const rows = SETTING_KEYS.filter(([key]) => !keys.has(key)).map(([key, , note]) => {
    const row: unknown[] = new Array(sheet.getLastColumn()).fill('');
    row[col.get('key')! - 1] = key;
    row[col.get('value')! - 1] = toCell(defaults.get(key) ?? '');
    row[col.get('note')! - 1] = note;
    return row;
  });
  if (rows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0]!.length).setValues(rows);
    done.push(`Settings added: ${rows.length}`);
  }
}

function formatSettings(sheet: Sheet) {
  const col = columns(sheet);
  const last = sheet.getLastRow();
  if (last < 2) return;
  const keys = sheet.getRange(2, col.get('key')!, last - 1, 1).getValues();
  keys.forEach(([k], i) => {
    const cell = sheet.getRange(i + 2, col.get('value')!);
    const kind = settingKind(cellText(k).toLowerCase());
    if (kind === 'bool') cell.setDataValidation(checkbox());
    else if (kind === 'mode') cell.setDataValidation(dropdown(FIELD_MODES));
    else if (kind === 'date') cell.setNumberFormat('yyyy-mm-dd');
    else if (kind && kind !== 'int') cell.setNumberFormat('@').setWrap(true);
  });
  sheet.setColumnWidth(col.get('value')!, 320);
  sheet.setColumnWidth(col.get('note')!, 420);
  warnOnly(sheet, [col.get('value')!]);
}

/** One row per email kind and language, filled with the built-in text so organizers can edit it. */
function seedMessages(sheet: Sheet, ctx: GasContext, done: string[]) {
  const col = columns(sheet);
  const last = sheet.getLastRow();
  const have = new Set(
    last > 1
      ? sheet
          .getRange(2, 1, last - 1, sheet.getLastColumn())
          .getValues()
          .map((r) => emailTextKey(cellText(r[col.get('kind')! - 1]).toLowerCase(), cellText(r[col.get('lang')! - 1]).toLowerCase() as 'bg'))
      : [],
  );
  const settings = ctx.repo.getSettings();
  const rows: unknown[][] = [];
  for (const kind of EMAIL_KINDS) {
    for (const lang of LANGS) {
      if (have.has(emailTextKey(kind, lang))) continue;
      const text = defaultEmailText(kind, lang, settings);
      const row: unknown[] = new Array(sheet.getLastColumn()).fill('');
      row[col.get('kind')! - 1] = kind;
      row[col.get('lang')! - 1] = lang;
      row[col.get('subject')! - 1] = toCell(text.subject);
      row[col.get('body')! - 1] = toCell(text.body);
      rows.push(row);
    }
  }
  if (rows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0]!.length).setValues(rows);
    done.push(`Messages added: ${rows.length}`);
  }
}

function formatMessages(sheet: Sheet) {
  const col = columns(sheet);
  body(sheet, col.get('kind')!).setDataValidation(dropdown(EMAIL_KINDS));
  body(sheet, col.get('lang')!).setDataValidation(dropdown(LANGS));
  for (const h of ['subject', 'body']) body(sheet, col.get(h)!).setNumberFormat('@').setWrap(true);
  sheet.setColumnWidth(col.get('subject')!, 320);
  sheet.setColumnWidth(col.get('body')!, 640);
  warnOnly(sheet, [col.get('subject')!, col.get('body')!]);
}

function ensureJobTrigger(done: string[]) {
  const existing = ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === JOB_FUNCTION);
  if (existing.length === 1) return;
  for (const t of existing) ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger(JOB_FUNCTION).timeBased().everyMinutes(JOB_MINUTES).create();
  done.push(`Job trigger: every ${JOB_MINUTES} min`);
}

function ensureEditTrigger(ss: GoogleAppsScript.Spreadsheet.Spreadsheet, done: string[]) {
  const existing = ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === EDIT_FUNCTION);
  if (existing.length === 1) return;
  for (const t of existing) ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger(EDIT_FUNCTION).forSpreadsheet(ss).onEdit().create();
  done.push('Edit trigger: the job runs right after changes in the Sheet');
}
