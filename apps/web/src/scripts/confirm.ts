import { $, api, errorText, h, link, t, tokenFromHash, type StatusView } from './client';

const box = $('#confirm-box')!;
const button = $<HTMLButtonElement>('#confirm-button')!;
const token = tokenFromHash();

if (!token) {
  box.replaceChildren(h('p', { class: 'alert' }, t.confirm.missing));
} else {
  button.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = t.confirm.working;
    const r = await api<StatusView & { statusToken: string }>('/api/claims/confirm', { confirmToken: token });
    if (r.ok) {
      // Drop the token from the address bar once used.
      history.replaceState(null, '', location.pathname);
      const toStatus = h('p', {}, h('a', { class: 'btn', href: `${link('status/')}#${r.statusToken}` }, t.confirm.toStatus));
      if (r.status === 'declined') {
        box.replaceChildren(
          h('p', { class: 'alert' }, t.status.declinedText),
          h('p', {}, h('a', { class: 'btn', href: link('wishes/') }, t.status.wishesLink)),
        );
      } else if (r.status === 'pending') {
        box.replaceChildren(h('h2', {}, t.confirm.pendingTitle), h('p', {}, t.confirm.pendingText), toStatus);
      } else {
        box.replaceChildren(h('h2', {}, t.confirm.doneTitle), h('p', {}, t.confirm.doneText), toStatus);
      }
      return;
    }
    button.disabled = false;
    button.textContent = t.confirm.button;
    const extra = r.error === 'expired' ? h('p', {}, h('a', { href: link('wishes/') }, t.status.wishesLink)) : null;
    box.replaceChildren(h('p', { class: 'alert' }, errorText(r.error)), ...(extra ? [extra] : []));
  });
}
