import type { ChildrenView, FieldErrors, StatusView } from '@cw/core';
import type { Dict } from '../i18n';
import { fmt, formatDate, href, type Lang } from '../lib/text';

export type { ChildrenView, StatusView };

const data = JSON.parse(document.getElementById('cw-data')?.textContent ?? '{}') as {
  lang: Lang;
  t: Dict;
  consentVersion: string;
};
export const lang = data.lang;
export const t = data.t;
export const consentVersion = data.consentVersion;
export const link = (slug = '') => href(lang, slug);
export const date = (value: string, withTime = false) => formatDate(value, lang, withTime);
export { fmt };

export type ApiError = { ok: false; error: keyof Dict['errors'] | string; fields?: FieldErrors };
export type ApiResult<T> = ({ ok: true } & T) | ApiError;

export async function api<T>(path: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
    const json = (await res.json()) as ApiResult<T>;
    return json && typeof json === 'object' && 'ok' in json ? json : { ok: false, error: 'internal' };
  } catch {
    return { ok: false, error: 'backend_unavailable' };
  }
}

let childrenPromise: Promise<ApiResult<ChildrenView>> | undefined;
export const loadChildren = (fresh = false) => {
  if (fresh || !childrenPromise) childrenPromise = api<ChildrenView & { turnstileSiteKey: string }>('/api/children');
  return childrenPromise as Promise<ApiResult<ChildrenView & { turnstileSiteKey: string }>>;
};

export const errorText = (code: string) => (t.errors as Record<string, string>)[code] ?? t.errors.internal;

/** Small DOM builder: text is always set via textContent (never innerHTML). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

/** Works on plain-HTTP LAN addresses too (crypto.randomUUID needs a secure context). */
export function randomKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const childName = (c: { firstName: string; firstNameLatin: string }) => (lang === 'en' ? c.firstNameLatin : c.firstName);
export const wishOf = (w: { bg: string; mk: string; en: string }) => w[lang] || w.bg;
export const quote = (s: string) => (lang === 'en' ? `“${s}”` : `„${s}“`);
export const tokenFromHash =() => location.hash.replace(/^#/, '').trim();
