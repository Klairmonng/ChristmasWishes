/**
 * The few spreadsheet operations the repo needs. The Apps Script version wraps SpreadsheetApp;
 * tests use an in-memory fake. Rows and columns are 1-based, like in Sheets.
 */
export interface SheetTab {
  /** Every row with data, the header row included. */
  read(): unknown[][];
  readRow(row: number): unknown[];
  readCell(row: number, col: number): unknown;
  write(row: number, col: number, value: unknown): void;
  append(values: unknown[]): void;
}

export interface Workbook {
  tab(name: string): SheetTab | null;
}

/** Key/value store outside the Sheet (Script Properties in Apps Script). */
export interface MetaStore {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
}
