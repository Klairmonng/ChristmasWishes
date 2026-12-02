import type { ChildrenView, HandoffMode, PublicChild } from '@cw/core';
import {
  $,
  api,
  childName,
  consentVersion,
  date,
  errorText,
  fmt,
  h,
  lang,
  link,
  loadChildren,
  quote,
  randomKey,
  t,
  wishOf,
  type StatusView,
} from './client';

declare global {
  interface Window {
    turnstile?: {
      render(el: HTMLElement, opts: Record<string, unknown>): string;
      reset(id?: string): void;
    };
  }
}

const code = new URLSearchParams(location.search).get('child')?.toUpperCase() ?? '';
const form = $<HTMLFormElement>('#claim-form')!;
const summary = $('#child-summary')!;
const alertBox = $('#claim-alert')!;
const submit = $<HTMLButtonElement>('#claim-submit')!;
const success = $('#claim-success')!;
const pickupFields = $('#pickup-fields')!;
const handoffBox = $('#handoff-box')!;
const dropoffInfo = $('#dropoff-info')!;

const idempotencyKey = randomKey(); // same key for every retry from this page
let turnstileToken = '';
let organizerApproval = false;
let chosen: PublicChild | undefined;
let widgetId: string | undefined;

function showAlert(message: string, extra?: Node) {
  alertBox.replaceChildren(message, ...(extra ? [' ', extra] : []));
  alertBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function clearErrors() {
  alertBox.replaceChildren();
  for (const el of form.querySelectorAll('.field.has-error')) el.classList.remove('has-error');
  for (const el of form.querySelectorAll('[data-error-for]')) el.textContent = '';
}

function fieldMessage(field: string, problem: string): string {
  const fe = t.fieldErrors as Record<string, string>;
  if (field === 'consent') return fe.consent!;
  if (problem === 'too_long') return fe.too_long!;
  if (problem === 'invalid' && fe[field]) return fe[field]!;
  if (problem === 'invalid' && field === 'address') return fe.address!;
  return problem === 'required' ? fe.required! : fe.invalid!;
}

function selectedMode(): HandoffMode {
  return ((form.elements.namedItem('handoffMode') as RadioNodeList | null)?.value as HandoffMode) || 'pickup';
}

function updateMode() {
  const mode = selectedMode();
  pickupFields.hidden = mode !== 'pickup';
  dropoffInfo.hidden = mode !== 'dropoff';
}

function loadTurnstile(siteKey: string) {
  const mount = () => {
    if (!window.turnstile) return;
    widgetId = window.turnstile.render($('#turnstile')!, {
      sitekey: siteKey,
      action: 'claim',
      language: lang === 'en' ? 'en' : lang === 'mk' ? 'mk' : 'bg',
      callback: (token: string) => (turnstileToken = token),
      'expired-callback': () => (turnstileToken = ''),
      'error-callback': () => (turnstileToken = ''),
    });
  };
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  s.async = true;
  s.addEventListener('load', mount);
  document.head.append(s);
}

/** A token works once, and the server spends it on every try that passes its own field check. */
function resetTurnstile() {
  turnstileToken = '';
  if (window.turnstile && widgetId !== undefined) window.turnstile.reset(widgetId);
}

/** Shows, hides and marks fields as the organizers set them in Settings. */
function applyFieldSettings(campaign: ChildrenView['campaign']) {
  for (const [field, mode] of Object.entries(campaign.fields)) {
    const box = $(`[data-field="${field}"]`, form);
    if (!box) continue;
    box.hidden = mode === 'off';
    const input = box.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input,select,textarea');
    if (input) {
      input.required = mode === 'required';
      input.disabled = mode === 'off';
      if (mode === 'optional' && input instanceof HTMLSelectElement && input.options[0]?.value !== '') {
        input.prepend(h('option', { value: '' }, '–'));
        input.value = '';
      }
    }
    // Safe to run again with newer settings: the label is rebuilt from its original text.
    const label = box.querySelector('label');
    if (label) {
      label.dataset.text ??= label.textContent ?? '';
      label.textContent = label.dataset.text + (mode === 'optional' ? t.claim.optional : '');
    }
  }
  $('#sms-box')!.hidden = campaign.fields.phone === 'off' || !campaign.smsEnabled;
  $('#email-hint')!.textContent = campaign.emailConfirmation ? t.claim.emailHint : t.claim.emailHintUpdates;
}

/** What the donor writes on the package: child's name, age and gift code. */
function packageLabel(): string {
  return chosen ? `${childName(chosen)}, ${fmt(t.common.years, { age: chosen.age })}, ${code}` : code;
}

function renderSummary(c: PublicChild) {
  summary.replaceChildren(
    h('p', { class: 'muted' }, t.claim.chosen),
    h(
      'div',
      { class: 'child-summary' },
      h('h2', {}, childName(c)),
      h('span', { class: 'muted' }, fmt(t.common.years, { age: c.age })),
      h('span', { class: 'tag__code' }, c.code),
    ),
    h('p', { class: 'tag__wish' }, quote(wishOf(c.wish))),
  );
}

loadChildren().then((r) => {
  if (!r.ok) {
    showAlert(errorText(r.error));
    return;
  }
  const child = r.children.find((c) => c.code === code);
  chosen = child;
  if (!r.campaign.open) {
    summary.replaceChildren(h('p', { class: 'alert' }, t.errors.campaign_closed));
    return;
  }
  if (!child || child.state !== 'available') {
    summary.replaceChildren(h('p', { class: 'alert' }, t.claim.notFound), h('p', {}, h('a', { href: link('wishes/') }, t.claim.backToWishes)));
    return;
  }
  renderSummary(child);

  // Handoff choices (only shown when more than one mode is switched on).
  const modes = r.campaign.handoffModes.length ? r.campaign.handoffModes : (['pickup'] as HandoffMode[]);
  const radios = $('#handoff-options')!;
  radios.replaceChildren(
    ...modes.map((m, i) =>
      h(
        'label',
        { class: 'choice' },
        h('input', { type: 'radio', name: 'handoffMode', value: m, checked: i === 0 }),
        h('span', {}, (t.claim.handoff as Record<string, string>)[m] ?? m),
      ),
    ),
  );
  handoffBox.hidden = modes.length < 2;
  const place = r.campaign.dropoffLocation[lang] || r.campaign.dropoffLocation.bg;
  dropoffInfo.textContent = place ? fmt(t.claim.dropoffAt, { place }) : '';

  const muni = $<HTMLSelectElement>('#f-municipality')!;
  for (const m of r.campaign.pickupMunicipalities) muni.append(h('option', { value: m }, m));

  // Organizers write the budget hint themselves; it is empty when switched off.
  const hint = r.campaign.giftBudgetHint[lang] || r.campaign.giftBudgetHint.bg;
  if (hint) $('#budget-hint')!.textContent = hint;

  applyFieldSettings(r.campaign);
  organizerApproval = r.campaign.organizerApproval;
  form.hidden = false;
  updateMode();
  loadTurnstile(r.turnstileSiteKey);
});

form.addEventListener('change', (e) => {
  if ((e.target as HTMLInputElement).name === 'handoffMode') updateMode();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors();
  const fd = new FormData(form);
  const value = (k: string) => String(fd.get(k) ?? '');
  const body = {
    childCode: code,
    name: value('name'),
    phone: value('phone'),
    email: value('email'),
    handoffMode: selectedMode(),
    municipality: value('municipality'),
    address: value('address'),
    pickupWindow: value('pickupWindow'),
    notes: value('notes'),
    lang,
    smsOptIn: fd.get('smsOptIn') === 'on',
    consent: fd.get('consent') === 'on',
    consentVersion,
    idempotencyKey,
    website: value('website'),
    turnstileToken,
  };

  // The widget is on the page but not done yet (for example the box is not ticked): sending now would
  // only fail the security check.
  if (widgetId !== undefined && !turnstileToken) {
    showAlert(t.errors.turnstile_missing);
    return;
  }

  submit.disabled = true;
  submit.textContent = t.claim.sending;
  const res = await api<{ statusToken: string }>('/api/claims', body);
  submit.disabled = false;
  submit.textContent = t.claim.submit;

  if (res.ok) {
    form.hidden = true;
    summary.hidden = true;
    const statusHref = `${link('status/')}#${res.statusToken}`;
    const st = await api<StatusView>('/api/status', { statusToken: res.statusToken });
    // The first status depends on Settings: email link, organizer approval, or confirmed at once.
    const status = st.ok ? st.status : 'reserved';
    const time = st.ok && st.confirmBy ? date(st.confirmBy, true) : '';
    const [title, text] =
      status === 'reserved'
        ? [
            t.claim.successTitle,
            fmt(organizerApproval ? t.claim.successTextApproval : t.claim.successText, { email: body.email.trim(), time }),
          ]
        : status === 'pending'
          ? [t.claim.successPendingTitle, t.claim.successPendingText]
          : [t.claim.successConfirmedTitle, fmt(t.claim.successConfirmedText, { label: packageLabel() })];
    const parts: Node[] = [h('h2', {}, title), h('p', {}, text)];
    if (status === 'reserved') parts.push(h('p', { class: 'muted' }, t.claim.successSpam));
    parts.push(
      h('p', { class: 'muted' }, t.claim.successSaveLink),
      h(
        'p',
        { class: 'row' },
        h('a', { class: 'btn btn--ghost', href: statusHref }, t.claim.successStatus),
        h('a', { class: 'btn', href: link('wishes/') }, t.claim.anotherWish),
      ),
    );
    success.replaceChildren(...parts);
    success.hidden = false;
    success.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  resetTurnstile(); // any failure: the next try needs a fresh token

  if (res.error === 'validation' && res.fields) {
    // Organizers may have changed the form settings since this page loaded. If the backend flags a field
    // this form hides, load the current settings so the donor can see and fill it in.
    if (Object.keys(res.fields).some((f) => $(`[data-field="${f}"]`, form)?.hidden)) {
      const fresh = await loadChildren(true);
      if (fresh.ok) {
        applyFieldSettings(fresh.campaign);
        organizerApproval = fresh.campaign.organizerApproval;
        updateMode();
      }
    }
    let first: HTMLElement | null = null;
    for (const [field, problem] of Object.entries(res.fields)) {
      const msg = $(`[data-error-for="${field}"]`, form);
      if (msg) {
        msg.textContent = fieldMessage(field, problem);
        msg.closest('.field')?.classList.add('has-error');
        first ??= msg.closest('.field');
      }
    }
    showAlert(t.errors.validation);
    first?.querySelector<HTMLElement>('input,select,textarea')?.focus();
    return;
  }

  if (['child_taken', 'child_not_found', 'campaign_closed', 'already_applied'].includes(res.error)) {
    form.hidden = true;
    showAlert(errorText(res.error), h('a', { href: link('wishes/') }, t.claim.backToWishes));
    return;
  }
  showAlert(errorText(res.error));
});
