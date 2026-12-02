import type { PublicChild } from '@cw/core';
import { $, childName, errorText, fmt, h, link, loadChildren, quote, t, wishOf } from './client';

const grid = $('#tags')!;
const status = $('#wishes-status')!;
const form = $<HTMLFormElement>('#filters')!;
const ageSel = $<HTMLSelectElement>('#f-age')!;
const catSel = $<HTMLSelectElement>('#f-cat')!;
const onlyFree = $<HTMLInputElement>('#f-free')!;

const AGE_GROUPS: Record<string, [number, number]> = { '0-3': [0, 3], '4-6': [4, 6], '7-10': [7, 10], '11+': [11, 99] };
let all: PublicChild[] = [];
let open = true;

function card(c: PublicChild, i: number) {
  const free = c.state === 'available';
  const tilt = ((i * 37) % 5) - 2; // slight, stable hand-pinned look
  return h(
    'article',
    { class: `tag${free ? '' : ' is-taken'}`, style: `--tilt:${tilt * 0.4}deg` },
    h('span', { class: 'tag__code' }, c.code),
    h('h2', { class: 'tag__name' }, childName(c)),
    h(
      'p',
      { class: 'tag__meta' },
      fmt(t.common.years, { age: c.age }),
      h('span', { class: 'chip' }, (t.categories as Record<string, string>)[c.category] ?? c.category),
    ),
    h('p', { class: 'tag__wish' }, quote(wishOf(c.wish))),
    free && c.waiting > 0 ? h('p', { class: 'tag__waiting' }, t.wishes.waiting) : null,
    free && open
      ? h('a', { class: 'btn', href: `${link('claim/')}?child=${encodeURIComponent(c.code)}` }, t.wishes.cta)
      : free
        ? null
        : h('span', { class: 'stamp' }, c.state === 'delivered' ? `${t.wishes.delivered} ✓` : `${t.wishes.taken} ✓`),
  );
}

function render() {
  const [min, max] = AGE_GROUPS[ageSel.value] ?? [0, 99];
  const list = all.filter(
    (c) => c.age >= min && c.age <= max && (!catSel.value || c.category === catSel.value) && (!onlyFree.checked || c.state === 'available'),
  );
  grid.replaceChildren(...list.map(card));
  status.textContent = list.length ? fmt(t.wishes.count, { n: list.length }) : t.wishes.empty;
}

form.addEventListener('change', render);
form.addEventListener('submit', (e) => e.preventDefault());

loadChildren().then((r) => {
  if (!r.ok) {
    status.textContent = errorText(r.error);
    return;
  }
  // Free wishes first; among them, the ones nobody has offered for yet.
  const rank = (c: PublicChild) => (c.state !== 'available' ? 2 : c.waiting > 0 ? 1 : 0);
  all = r.children.slice().sort((a, b) => rank(a) - rank(b));
  open = r.campaign.open;
  const cats = [...new Set(all.map((c) => c.category))];
  for (const c of cats) catSel.append(h('option', { value: c }, (t.categories as Record<string, string>)[c] ?? c));
  render();
});
