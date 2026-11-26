import type { ClaimStatus } from '@cw/core';
import { $, api, childName, date, errorText, fmt, h, lang, link, quote, t, tokenFromHash, wishOf, type StatusView } from './client';

const root = $('#status-root')!;
const token = tokenFromHash();

const TRACKING_URL: Record<string, (n: string) => string> = {
  speedy: (n) => `https://www.speedy.bg/bg/track-shipment?shipmentNumber=${encodeURIComponent(n)}`,
  econt: (n) => `https://www.econt.com/services/track-shipment/${encodeURIComponent(n)}`,
};

function nextText(v: StatusView): string {
  const n = t.status.next;
  const d = date(v.deadline);
  switch (v.status) {
    case 'reserved':
      return fmt(n.reserved, { time: v.confirmBy ? date(v.confirmBy, true) : '' });
    case 'pending':
      return n.pending;
    case 'confirmed': {
      const place = v.dropoffLocation[lang] || v.dropoffLocation.bg;
      if (v.handoffMode === 'dropoff') return fmt(n.confirmed_dropoff, { date: d, place });
      if (v.handoffMode === 'courier') return fmt(n.confirmed_courier, { date: d });
      return fmt(n.confirmed_pickup, { date: d });
    }
    case 'shipped':
      return n.shipped;
    case 'collected':
      return n.collected;
    case 'delivered':
      return n.delivered;
    case 'cancelled':
      return t.status.cancelledText;
    case 'expired':
      return t.status.expiredText;
    case 'declined':
      return t.status.declinedText;
  }
}

function render(v: StatusView) {
  const when = new Map(v.timeline.map((x) => [x.status, x.at]));
  const order: ClaimStatus[] = v.steps;
  const current = order.indexOf(v.status);
  const ended = v.status === 'cancelled' || v.status === 'expired' || v.status === 'declined';

  const timeline = h(
    'ol',
    { class: 'timeline' },
    ...order.map((s, i) =>
      h(
        'li',
        { class: !ended && i < current ? 'done' : !ended && i === current ? (s === 'delivered' ? 'done' : 'current') : '' },
        h('strong', {}, t.status.steps[s as keyof typeof t.status.steps]),
        when.get(s) ? h('span', { class: 'when' }, date(when.get(s)!, true)) : null,
      ),
    ),
  );

  const child = v.child;
  const parts: (Node | null)[] = [
    h('p', { class: 'muted' }, t.status.giftFor),
    child
      ? h(
          'div',
          { class: 'child-summary' },
          h('h2', {}, childName(child)),
          h('span', { class: 'muted' }, fmt(t.common.years, { age: child.age })),
        )
      : null,
    child ? h('p', { class: 'tag__wish' }, quote(wishOf(child.wish))) : null,
    h('p', { class: ended ? 'alert' : 'banner' }, nextText(v)),
  ];

  if (!ended) {
    // The code goes on the package, so show it only once the gift is confirmed (no buying while still waiting).
    if (v.status !== 'reserved' && v.status !== 'pending') {
      // What the donor writes on the package: child's name, age and gift code.
      parts.push(
        h(
          'div',
          { class: 'package-label' },
          h('p', { class: 'label' }, t.status.packageTitle),
          child ? h('p', { class: 'package-label__child' }, `${childName(child)}, ${fmt(t.common.years, { age: child.age })}`) : null,
          h('span', { class: 'big-code', 'aria-label': `${t.status.code}: ${v.childCode}` }, v.childCode),
        ),
        h('p', { class: 'hint' }, t.status.packageHint),
      );
    }
    parts.push(timeline);
  } else {
    parts.push(h('p', {}, h('a', { class: 'btn', href: link('wishes/') }, t.status.wishesLink)));
  }

  if (v.trackingNumber) {
    const url = v.courier ? TRACKING_URL[v.courier]?.(v.trackingNumber) : undefined;
    parts.push(
      h(
        'p',
        {},
        `${t.status.trackingTitle}: ${v.trackingNumber} `,
        url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, t.status.trackingLink) : null,
      ),
    );
  }

  if (v.canAddTracking) {
    const f = h(
      'form',
      { class: 'form card' },
      h('h3', {}, t.status.trackingTitle),
      h(
        'div',
        { class: 'field' },
        h('label', { for: 'f-courier' }, t.status.courier),
        h('select', { id: 'f-courier', name: 'courier' }, h('option', { value: 'speedy' }, 'Speedy'), h('option', { value: 'econt' }, 'Econt')),
      ),
      h(
        'div',
        { class: 'field' },
        h('label', { for: 'f-tracking' }, t.status.trackingNumber),
        h('input', { id: 'f-tracking', name: 'trackingNumber', type: 'text', inputmode: 'numeric', autocomplete: 'off', required: true }),
      ),
      h('p', { class: 'alert', id: 'tracking-alert' }),
      h('button', { class: 'btn', type: 'submit' }, t.status.trackingSubmit),
    );
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(f);
      const r = await api<StatusView>('/api/claims/tracking', {
        statusToken: token,
        courier: fd.get('courier'),
        trackingNumber: fd.get('trackingNumber'),
      });
      if (r.ok) render(r);
      else $('#tracking-alert', f)!.textContent = errorText(r.error);
    });
    parts.push(f);
  }

  if (v.canCancel) {
    const btn = h('button', { class: 'btn btn--ghost btn--small', type: 'button' }, t.status.cancel);
    btn.addEventListener('click', async () => {
      if (!confirm(t.status.cancelConfirm)) return;
      btn.setAttribute('disabled', '');
      const r = await api<StatusView>('/api/claims/cancel', { statusToken: token });
      if (r.ok) render(r);
      else {
        btn.removeAttribute('disabled');
        alert(errorText(r.error));
      }
    });
    parts.push(h('p', {}, btn));
  }

  if (v.organizerPublicEmail) {
    const a = h('a', { href: `mailto:${v.organizerPublicEmail}` }, v.organizerPublicEmail);
    const [before, after] = t.status.contact.split('{email}');
    parts.push(h('p', { class: 'muted' }, before ?? '', a, after ?? ''));
  }

  root.replaceChildren(...parts.filter((p): p is Node => p !== null));
}

if (!token) {
  root.replaceChildren(h('p', { class: 'alert' }, t.confirm.missing));
} else {
  api<StatusView>('/api/status', { statusToken: token }).then((r) => {
    if (r.ok) render(r);
    else root.replaceChildren(h('p', { class: 'alert' }, errorText(r.error)));
  });
}
