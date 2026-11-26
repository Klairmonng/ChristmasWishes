import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createMemoryRepo, DEFAULT_SETTINGS, resolveSettings, type Repo, type RepoData } from '@cw/core';
import { seedChildren } from './seed';

export interface OutboxEntry {
  id: number;
  at: string;
  channel: 'email' | 'sms';
  to: string;
  kind: string;
  subject?: string;
  text: string;
  html?: string;
}

export interface LocalData extends RepoData {
  outbox: OutboxEntry[];
}

// Made-up addresses for local testing only.
const TEST_ADDRESSES = [
  'Благоевград, ул. Тестова 1 (тест)',
  'Симитли, ул. Примерна 2 (тест)',
  'Разлог, ул. Измислена 3 (тест)',
  'Петрич, ул. Тестова 4 (тест)',
  'Сандански, ул. Примерна 5 (тест)',
  'Гоце Делчев, ул. Измислена 6 (тест)',
];

export function freshData(): LocalData {
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      giftBudgetHint: {
        bg: 'Ориентировъчна стойност на подаръка: €20–30.',
        mk: 'Ориентациона вредност на подарокот: €20–30.',
        en: 'Suggested gift value: €20–30.',
      },
      childAddresses: TEST_ADDRESSES,
      organizerName: 'Доброволци „Коледни желания“ (тест)',
      organizerPublicEmail: 'contact@example.org',
      organizerAlertEmail: 'organizers@example.org',
      dropoffLocation: { bg: 'Благоевград, пл. „Македония“ 1 (тест)', mk: 'Благоевград, пл. „Македонија“ 1 (тест)', en: 'Blagoevgrad, 1 Makedonia Sq. (test)' },
    },
    children: seedChildren().map((c, i) => ({ ...c, address: TEST_ADDRESSES[i % TEST_ADDRESSES.length] })),
    claims: [],
    log: [],
    meta: {},
    outbox: [],
  };
}

/** JSON-file persistence. The whole dataset lives in memory; every change is written atomically. */
export class FileStore {
  data: LocalData;
  readonly repo: Repo;

  constructor(private readonly file: string | null) {
    this.data = file && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as LocalData) : freshData();
    this.data.outbox ??= [];
    // Older data files miss newer settings.
    this.data.settings = resolveSettings(this.data.settings);
    this.repo = createMemoryRepo(this.data, () => this.save());
    this.save();
  }

  save(): void {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    renameSync(tmp, this.file);
  }

  reset(): void {
    const fresh = freshData();
    // keep object identity so the repo keeps working
    for (const key of Object.keys(this.data) as (keyof LocalData)[]) delete this.data[key];
    Object.assign(this.data, fresh);
    this.save();
  }

  addOutbox(entry: Omit<OutboxEntry, 'id' | 'at'>, at: Date): void {
    const id = (this.data.outbox.at(-1)?.id ?? 0) + 1;
    this.data.outbox.push({ id, at: at.toISOString(), ...entry });
    if (this.data.outbox.length > 500) this.data.outbox.splice(0, this.data.outbox.length - 500);
    this.save();
  }

  get clockOffsetMs(): number {
    return Number(this.data.meta.clockOffsetMs ?? 0) || 0;
  }
  flag(name: 'failEmail' | 'failSms'): boolean {
    return this.data.meta[name] === 'true';
  }
}
