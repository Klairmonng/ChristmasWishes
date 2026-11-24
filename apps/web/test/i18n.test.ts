import { describe, expect, it } from 'vitest';
import bg from '../src/i18n/bg.json';
import en from '../src/i18n/en.json';
import mk from '../src/i18n/mk.json';

function shape(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return [`${path}[${value.length}]`, ...value.flatMap((v, i) => shape(v, `${path}[${i}]`))];
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => shape(v, path ? `${path}.${k}` : k));
  return [path];
}

describe('site translations', () => {
  it('Macedonian and English have exactly the same keys as Bulgarian', () => {
    expect(shape(mk)).toEqual(shape(bg));
    expect(shape(en)).toEqual(shape(bg));
  });

  it('no empty strings', () => {
    for (const dict of [bg, mk, en]) {
      const strings = JSON.stringify(dict).match(/""/g);
      expect(strings).toBeNull();
    }
  });
});
