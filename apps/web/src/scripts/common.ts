import { lang, loadChildren } from './client';

const STORE_KEY = 'cw-lang';

// Keep ?child=… and #token when switching language; remember the choice on this device.
for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-lang-link]')) {
  a.href = a.pathname + location.search + location.hash;
  a.addEventListener('click', () => {
    try {
      localStorage.setItem(STORE_KEY, a.dataset.langLink ?? 'bg');
    } catch {
      /* storage blocked */
    }
  });
}

// Visitors who chose Macedonian/English before land on their language when opening the plain home link.
if (lang === 'bg' && location.pathname === '/' && !location.search && !location.hash) {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORE_KEY);
  } catch {
    /* ignore */
  }
  const internal = document.referrer && new URL(document.referrer).origin === location.origin;
  if ((saved === 'mk' || saved === 'en') && !internal) location.replace(`/${saved}/`);
}

loadChildren().then((r) => {
  if (!r.ok) return;
  // Content that depends on a setting, e.g. the FAQ answer about cancelling online.
  const flags: Record<string, boolean> = { donorCancellation: r.campaign.donorCancellation };
  for (const el of document.querySelectorAll<HTMLElement>('[data-only-when]')) {
    el.hidden = !flags[el.dataset.onlyWhen ?? ''];
  }
  const banner = document.getElementById('closed-banner');
  if (banner && !r.campaign.open) banner.hidden = false;
  const email = r.campaign.organizerPublicEmail;
  for (const el of document.querySelectorAll<HTMLAnchorElement>('[data-fill="email-link"]')) {
    if (email) {
      el.textContent = email;
      el.href = `mailto:${email}`;
    }
  }
});
