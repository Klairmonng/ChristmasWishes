# Christmas Wishes — Design Spec

**Date:** 2026-11-25 · **Status:** Design approved, awaiting spec review · **Feature slug:** `christmas-wishes`

**Revision 2026-11-26 (client feedback):** organizers approve every offer by hand, and several donors may offer for one
child while they wait (queue sorted by date). Email confirmation is a setting. Each donor form field can be switched
to required, optional or off. Children get an internal `address` column and the gift type is set when the child is
added. Child codes use a prefix from Settings and are numbered automatically. One donor may choose any number of
children (`max_claims_per_donor` 0 = no limit, the default). Online cancellation by donors is a setting, off by
default; the FAQ answer about cancelling shows only while it is on. Child addresses are picked from a list in
Settings (`child_addresses`). The gift budget hint can be switched off and organizers write its full text. The status
page and emails tell donors to write the child's name, age and gift code on the package. Organizers can rewrite the
subject and text of every donor email in each language (`Messages` tab).

## 1. Summary
A website for a volunteer group in the Blagoevgrad region (Bulgaria). People pick a child's Christmas wish and commit
to gifting it. Each child can have exactly one donor. Organizers collect the gifts from donors and deliver them to the
children. Donor details go to a private Google Sheet, which is also the organizers' admin panel. Donors follow their
gift's status on the site and get email and (optional) SMS updates.

The link will be shared in chat groups and on Facebook/Instagram, so the site must be fast on phones, look
trustworthy, and resist bots.

## 2. Goals and success criteria
| Goal | Measure |
|---|---|
| Every child gets exactly one gift | 0 double claims; every published child confirmed before the deadline |
| Low friction for donors | A claim takes < 2 min on a phone; ≥ 90% of reservations confirmed within 24 h |
| Organizers stay in control | All admin work happens in the Sheet; no code changes needed during the campaign |
| Donor privacy | No donor data on any public endpoint; all donor data deleted by the deletion date |
| Works where the link is shared | Loads in < 3 s on mobile 4G; works in Facebook, Instagram, Messenger and Viber in-app browsers |

## 3. Context and constraints
- Campaign length: 1–2 months. Launch ≈ 9 Dec 2026. Gifts ready for collection by ≈ 15 Dec 2026. Donor data deleted
  31 Jan 2027. The deadline and the deletion date are Sheet settings; claims open when `campaign_open` is ticked.
- 25 children now, Blagoevgrad region only. Must expand later without a rewrite (more children, regions, handoff modes).
- Organizer: informal community group (no legal entity). Country: Bulgaria → GDPR + Bulgarian Personal Data Protection Act.
- Languages: Bulgarian (default), Macedonian, English.
- Hosting: Cloudflare, free plan only. Running cost: the domain plus a few euros of SMS.
- The whole system must also run locally for testing, without any accounts.
- Dev machine: Node 24, npm 10, Git 2.40, cloudflared 2024.10. No Docker.

## 4. Scope
**At launch**
- Wish list with filters, claim form, one-donor-per-child lock, email confirmation, private status page (cancel button when `donor_cancellation` is on)
- Organizer admin in Google Sheets (children, claims, settings); status dropdowns trigger notifications
- Email notifications in 3 languages; SMS on confirmation and delivery for donors who opt in
- Expiry of unconfirmed reservations, reminder before the deadline, "resend links"
- Bot protection, GDPR (consent, privacy notice, automatic deletion), child safeguarding
- Campaign open/close switch, deadline, progress counter, per-language link previews, FAQ with gift guidance
- Cookieless analytics, uptime monitoring, daily Sheet backups, error alerts
- Local, staging and production environments

**Built, switched off in Settings:** drop-off point mode; courier mode (Speedy/Econt) with tracking number and a link to
the courier's public tracking page.

**Later (interfaces prepared, not built):** automatic courier status polling (needs a courier account or a
tracking-service key), Viber messages, moving storage to Cloudflare D1.

**Out of scope:** donor accounts or passwords, money donations or payments, child photos or letters, an admin website for
production (the Sheet is the admin panel), marketing emails.

## 5. Architecture
```
Phone browser
   │ HTTPS
   ▼
Cloudflare Worker ── serves the static site (Astro build, BG/MK/EN)
   │ /api/*: validation, Turnstile check, rate limits, 30 s cache of the children list
   │ signed JSON (HMAC)
   ▼
Google Apps Script web app ── reads/writes Google Sheet (Children, Claims, Settings, Log)
   │ business rules run under LockService; time-driven job every 5 min
   ▼
Brevo (email + SMS)
```

| Component | Responsibility | Depends on |
|---|---|---|
| `core` (shared TypeScript) | Domain types, validation, phone/email normalization, claim rules, status state machine, notification rendering (email HTML + SMS text, 3 languages), job logic. No platform APIs | Interfaces: `Repo`, `Lock`, `Clock`, `Mailer`, `Sms`, `Ids` |
| `web` (Astro static site) | Pages, i18n, theme, client-side filters, forms. Talks only to `/api` | Worker API |
| `worker` (Cloudflare Worker) | Serves static assets, public API, Turnstile verification, rate limits, input validation (via `core`), caching, signs backend calls | `BACKEND_URL`, shared secret |
| `apps-script` (Google Apps Script) | Production backend: `core` + Sheet repo, LockService, Brevo adapters, `doPost` RPC entry, time-driven job | Google Sheet, Brevo |
| `local-backend` (Node) | Local stand-in for Apps Script with the same RPC contract: `core` + JSON-file repo, in-process lock, Outbox mailer/SMS, local admin page | Local files only |

Key properties:
- The Worker is the only public API. The backend address is configuration, so the same Worker runs against the local
  backend, the staging Apps Script or the production Apps Script.
- Every rule that needs atomicity ("is the child free?", "is the donor under the limit?") runs inside the backend lock.
- Platform specifics live in adapters. Changing storage later (e.g. D1) means a new `Repo` adapter, not new rules.

## 6. Data model (Google Sheet)
### `Children` — one row per child (organizers edit)
| Column | Notes |
|---|---|
| `code` | Unique gift code, e.g. `CW-001`. Left empty, the script fills in the next free number for `child_code_prefix` |
| `first_name` | Cyrillic. Required |
| `first_name_latin` | Optional; shown on the English site, falls back to `first_name` |
| `age` | Whole number. Required |
| `category` | Gift type, set when the child is added. Dropdown: toy, book, creative, sport, clothing, other |
| `wish_bg` | Required |
| `wish_mk`, `wish_en` | Optional; fall back to `wish_bg` |
| `published` | Checkbox. A child is shown only when `published` and `guardian_consent` are both ticked |
| `guardian_consent` | Checkbox; organizers collect consent offline |
| `address` | Where organizers deliver the gift. Dropdown from `child_addresses` (Settings). Internal only: never sent to the site. Cleared on `data_deletion_date` |
| `state` | Script-managed: available / taken / delivered |
| `internal_notes` | Never leaves the Sheet |

### `Claims` — one row per claim (script appends; organizers edit `status`, `organizer_notes`, `resend_links`)
| Group | Columns |
|---|---|
| Identity | `claim_id`, `created_at`, `child_code`, `status` (dropdown), `handoff_mode`. The tab is sorted by `child_code`, then `created_at`, so the first donor for each child is on top |
| Donor | `donor_name`, `phone` (E.164, stored as text), `email` (lower-case), `municipality`, `address`, `pickup_window`, `donor_notes`, `lang`, `sms_opt_in` |
| Consent | `consent_at`, `consent_version` |
| Tokens | `status_token`, `confirm_token`, `idempotency_key` (hidden, script-managed) |
| Timeline | `expires_at` (empty when there is no email link), `pending_at`, `confirmed_at`, `shipped_at`, `collected_at`, `delivered_at`, `cancelled_at`, `expired_at`, `declined_at` |
| Courier | `courier`, `tracking_number` |
| Notifications | `last_notified_status`, `notify_attempts`, `reminder_sent_at`, `resend_links` (checkbox) |
| Admin | `organizer_notes`, `anonymized_at` |

Script-managed columns get warning-only protection so organizers don't change them by accident.

### `Queue` — read-only view (formula)
Waiting offers (`reserved`, `pending`) grouped by child, oldest first:
`=SORT(FILTER(Claims!A:Z, (Claims!D:D="pending")+(Claims!D:D="reserved")), <child_code col>, TRUE, <created_at col>, TRUE)`.
Organizers approve an offer by setting its `status` to `confirmed` in `Claims`.

### `Settings` — key/value (organizers edit)
| Key | Default |
|---|---|
| `campaign_open` | TRUE |
| `deadline` | 2026-12-15 |
| `max_claims_per_donor` | 0 = no limit (client decision 2026-11-26: one donor may choose several children) |
| `donor_cancellation` | FALSE. TRUE shows a cancel button on the status page and mentions it in the confirmation email and FAQ. FALSE: donors write to the organizers, who cancel in the Sheet |
| `email_confirmation` | TRUE. Donors press a link in an email. FALSE: no link; the offer goes straight to approval, or is confirmed at once. Ignored when the email field is off |
| `confirm_window_hours` | 24 (time to press the email link) |
| `organizer_approval` | TRUE. Organizers approve each offer; several donors may offer for one child meanwhile. FALSE: first come, first served, one offer per child |
| `field_phone`, `field_email`, `field_municipality`, `field_address`, `field_pickup_window`, `field_notes` | `required` / `optional` / `off`. Defaults: all required except notes (optional). Name and consent are always required. Phone and email can't both be off; the script turns phone back on |
| `child_code_prefix` | `CW`. 1–6 Latin letters or digits, starting with a letter. Applies to new children only |
| `reminder_days_before_deadline` | 3 |
| `handoff_modes` | `pickup` (allowed values: pickup, dropoff, courier) |
| `pickup_municipalities` | The 14 municipalities of Blagoevgrad Province |
| `dropoff_location_bg` / `_mk` / `_en` | Empty (drop-off is off) |
| `sms_enabled` | TRUE (applies only to donors who opted in) |
| `gift_budget_hint_enabled` | TRUE. FALSE hides the hint on the form, in the FAQ and in the confirmation email |
| `gift_budget_hint_bg` / `_mk` / `_en` | The full hint donors see, written by organizers, e.g. "Ориентировъчна стойност на подаръка: €20–30." MK/EN fall back to BG |
| `child_addresses` | List of addresses for the `Children.address` dropdown (about 6 now). Internal only; cleared on `data_deletion_date` |
| `data_deletion_date` | 2027-01-31 |
| `organizer_public_email` | Contact address shown on the site |
| `organizer_alert_email` | Where alerts and digests go |

### `Messages` — organizers' own email texts (organizers edit)
One row per email kind and language: `kind` (reserved, pending, confirmed, reminder, shipped, collected, delivered,
expired, cancelled, declined, links), `lang` (bg/mk/en), `subject`, `body`. Setup fills every row with the built-in
text. An empty cell means "use the built-in text". A blank line in `body` starts a new paragraph. Placeholders filled
in when sending: `{name}`, `{child}`, `{age}`, `{wish}`, `{code}`, `{deadline}`, `{confirmBy}`, `{handoff}`,
`{budget}`, `{dropoff}`, `{tracking}`, `{organizerEmail}`; unknown ones are sent as typed. The greeting, buttons,
links, sign-off and footer are always added by the system, so links can't break. SMS texts stay fixed (70-character
limit).

### `Log` — append-only
`at`, `level`, `event`, `claim_id`, `detail`. Never contains donor personal data.

### Data rules
- Children's surnames and institutions never enter the system. The child's address is stored in the internal
  `address` column only (client request, 2026-11-26), picked from `child_addresses`, never leaves the Sheet, and is
  cleared (with the list) on `data_deletion_date`.
- A child is **taken** while it has a claim in `confirmed`, `shipped`, `collected` or `delivered`. With
  `organizer_approval` off, a `reserved` or `pending` claim also takes it. It is released when that claim becomes
  `cancelled`, `expired` or `declined`.
- With `organizer_approval` on, any number of donors may wait (`reserved`/`pending`) for one child. Once one is
  confirmed, the job declines the rest and emails them. Two confirmed claims for one child log an error for the digest.
- A donor is identified by normalized phone **or** email (empty values never match). With a
  `max_claims_per_donor` above 0, one donor may hold at most that many active claims. Either way, one donor can offer
  only once per child (`already_applied`).
- Every donor-entered value is written as plain text. Values starting with `=`, `+`, `-`, `@`, tab or CR get a leading
  `'`. This blocks formula injection and keeps `+359…` numbers as text.

## 7. Claim lifecycle
Happy path: `reserved → pending → confirmed → shipped (courier mode only) → collected → delivered`
- `reserved` only when `email_confirmation` is on and the donor gave an email.
- `pending` only when `organizer_approval` is on.
- With both off, a new claim starts as `confirmed`.

Exits: `reserved → expired` when the confirm window passes; `reserved | pending | confirmed → cancelled`;
`reserved | pending → declined` when another donor is confirmed for the child.

| Transition | Triggered by | Rules |
|---|---|---|
| → first status | Donor submits the form | Campaign open; child published and not taken; donor under the limit and not already waiting for this child; all checked inside the lock |
| `reserved → pending` / `confirmed` | Donor presses "Confirm my gift" | Within `confirm_window_hours`. `pending` when approval is on. `declined` if another donor was confirmed meanwhile |
| `pending → confirmed` | Organizer (Sheet `status`, or Approve in the local admin) | Others waiting for the child become `declined` on the next job run |
| `reserved / pending → declined` | 5-min job, or organizer | Another claim for the child is confirmed |
| `reserved → expired` | 5-min job | Confirm window passed |
| `reserved / pending / confirmed → cancelled` | Donor (status page) or organizer (Sheet) | Donors can cancel online only when `donor_cancellation` is on and only in these statuses; otherwise they contact organizers |
| `confirmed → shipped` | Donor enters courier + tracking number | Courier mode only |
| `confirmed / shipped → collected` | Organizer (Sheet) | — |
| `collected → delivered` | Organizer (Sheet) | — |

Organizers may set any status from the Sheet (override). The job fills the matching timestamp, logs non-standard
jumps, and sends the notification for the new status. Confirmed claims never expire automatically; only organizers
release them, because organizers control the pickup.

## 8. Notifications
Rendered by `core` in the donor's language, sent from Apps Script through Brevo, written to the Outbox locally.

| Event | Email | SMS (donor opted in and `sms_enabled`) |
|---|---|---|
| `reserved` | "Confirm your gift": confirm button, status link, confirm-by time (text changes when organizers approve) | — |
| `pending` | "We received your offer"; organizers confirm in person; first offer has priority | — |
| `confirmed` | Thank you, wish, what to write on the package (child's name, age, gift code), deadline, next steps, budget hint (if on), status link. Mentions online cancelling only when `donor_cancellation` is on; otherwise asks the donor to tell organizers if they can't give the gift | ✓ |
| Reminder (`reminder_days_before_deadline` before the deadline, not yet collected) | Reminder, with what to write on the package | — |
| `shipped` | Tracking number received | — |
| `collected` | "We have your gift" | — |
| `delivered` | "<name> received your gift" | ✓ |
| `expired` | Reservation expired, link to choose again | — |
| `cancelled` | Cancellation confirmed / released by organizers | — |
| `declined` | Another donor was confirmed first; link to choose another wish | — |
| `resend_links` ticked | Status link (plus confirm link while still `reserved`) | — |
| Organizers: a new offer is `pending` | "New offer for CW-001 waiting for approval" (no donor data) | — |
| Organizers: a claim is confirmed without approval | "New confirmed gift CW-001 – Мария, 7 г." with the child's details, the donor's name and every donor form field switched on in Settings; organizers delete these emails after the campaign | — |
| Organizers: errors | Daily digest, only when the Log has errors | — |

- Donors without an email (field off or left empty) get no emails; they follow the status page and SMS.
- `reserved` and `confirmed` emails go out immediately during the request. The 5-min job is the safety net and also
  sends every organizer-triggered status. Rule: send whenever `status ≠ last_notified_status`, then record it. A status
  is never notified twice. Failures retry on the next run; after 5 attempts the job logs an error for the digest.
- Email comes from the custom domain with SPF, DKIM and DMARC; reply-to is the organizers' address. Brevo's free tier
  allows 300 emails/day; the campaign needs about 8 per donor in total.
- A Cyrillic SMS segment holds only 70 characters, so every SMS text is ≤ 70 characters and contains no link.
- Opening a link in an email never changes anything. Confirm and cancel need a button press, because email security
  scanners open links automatically.

## 9. API
### Public (Worker)
| Endpoint | Purpose | Responses |
|---|---|---|
| `GET /api/children` | Published children (public fields only), stats (total / available / taken / delivered), campaign info (open, deadline, handoff modes, municipalities, drop-off location, budget hint, public contact) | 200, cached 30 s at the edge |
| `POST /api/claims` | Create a claim | 201 `{statusToken}` · 400 validation · 403 campaign closed · 409 `child_taken` / `donor_limit` · 429 · 503 |
| `POST /api/claims/confirm` | `{confirmToken}` | 200 `{statusToken, status}` · 404 · 410 expired |
| `POST /api/status` | `{statusToken}` → child summary, status, timeline, handoff info, `canCancel` | 200 · 404 |
| `POST /api/claims/cancel` | `{statusToken}` | 200 · 404 · 409 not cancellable (also when `donor_cancellation` is off) |
| `POST /api/claims/tracking` | `{statusToken, courier, trackingNumber}` (courier mode) | 200 · 404 · 409 |
| `GET /api/health` | Worker + backend reachability | 200 / 503 |

`POST /api/claims` body: `childCode, name, phone, email, municipality, address, pickupWindow, notes, lang, smsOptIn,
consent, consentVersion, turnstileToken, idempotencyKey, website` (`website` is a honeypot and must be empty).

Tokens travel in request bodies, never in query strings. Pages receive them in the URL fragment (`/status/#<token>`),
which browsers never send to servers or in Referer headers.

### Worker → backend RPC
`POST <BACKEND_URL>` with body `{ data, sig }`. `data` is a JSON string `{op, payload, ts, nonce}`;
`sig` = HMAC-SHA256(shared secret, `data`). The backend rejects bad signatures, `|now − ts| > 300 s` and reused nonces.
Ops: `listChildren`, `createClaim`, `confirmClaim`, `getStatus`, `cancelClaim`, `setTracking`, `health`.
The signature travels in the body because Apps Script can't read request headers.

## 10. Validation
| Field | Rule |
|---|---|
| `name` | 2–80 characters: letters (Cyrillic/Latin), spaces, `-`, `'` |
| `phone` | Valid number, Bulgarian by default; stored as E.164 |
| `email` | Valid format, ≤ 254 characters, lower-cased |
| Field settings | `off`: ignored and stored empty. `optional`: may be empty, checked when filled. If phone and email are both empty, both are flagged |
| `municipality` | One of `pickup_municipalities` (pickup mode) |
| `address` | 5–200 characters (pickup mode) |
| `pickupWindow` | weekday evenings / weekend / any time — call me |
| `notes` | ≤ 500 characters |
| `consent` | Must be true; `consentVersion` recorded |
| `childCode` | Matches `^[A-Z][A-Z0-9]{0,5}-\d{1,5}$` and exists |

Validated in the Worker for fast feedback and again in the backend, which is authoritative.

## 11. Pages and UX
| Path (BG at root; `/mk/…`, `/en/…`) | Content |
|---|---|
| `/` | Goal; how it works (Choose → Confirm → We collect and deliver); progress counter; deadline; who we are; "We never ask for money or card details" |
| `/wishes/` | Gift-tag cards (first name, age, wish, code). Taken cards are stamped "Подарено ✓". A free card with waiting offers says so; free cards without offers come first. Filters: age group, category, available only |
| `/claim/?child=CW-001` | Form (fields follow Settings), consent, SMS opt-in, Turnstile. Success screen depends on the first status: "check your email", "we received your offer", or "you are the donor" |
| `/confirm/#<token>` | Child summary + "Confirm my gift" button |
| `/status/#<token>` | Timeline, what to write on the package: child's name, age and gift code (once confirmed), pickup info, cancel button (when `donor_cancellation` is on), tracking entry (courier mode) |
| `/faq/` | Gift guidance (budget hint, new toys only, wrap the gift and attach the code, how pickup works), contact. The "What if I change my mind?" answer is shown only when `donor_cancellation` is on |
| `/privacy/` | Privacy notice |
| 404 | Friendly not-found page |

- When `campaign_open` is FALSE: a banner on every page, the claim form disabled, a thank-you message.
- The language switcher keeps the current page and remembers the choice on the device. Each language has its own
  title, description and 1200×630 preview image for Facebook, Viber and Messenger link previews.

### Theme: cozy handmade
| Token | Value | Use | Contrast on kraft |
|---|---|---|---|
| `--kraft` | `#F3EADB` | Page background | — |
| `--ink` | `#3A2E25` | Body text | ≈ 11:1 |
| `--red` | `#C0392B` | Buttons, headings, links | ≈ 4.6:1 (white on red ≈ 5.4:1) |
| `--sage` | `#6B8F71` | Decoration and large text only | ≈ 3.0:1 |
| `--honey` | `#E8C07D` | Decoration and highlights only | Too low for text |
| `--tag` | `#FFFBF2` | Gift-tag card surface | — |

- Motifs: gift tags with twine, stamps, dashed "stitch" borders, light kraft texture, hand-drawn SVG icons.
- Fonts: a handwritten display font and a readable body font, both covering Bulgarian and Macedonian Cyrillic
  (including Ѓ Ќ Ѕ Ј Љ Њ Џ), self-hosted as WOFF2. Candidates: Caveat or Marck Script (display), Nunito or PT Sans
  (body). The pick is made during implementation after a glyph check.
- Mobile-first from 360 px width; tap targets ≥ 44 px; WCAG 2.1 AA; decorative animation off under reduced motion.

## 12. Error handling and edge cases
| Case | Behavior |
|---|---|
| Two donors pick the same child | The lock serializes them; the second gets 409 `child_taken` → "Someone just chose Maria" + refreshed list |
| Retry after a timeout | The same `idempotencyKey` returns the original result; no duplicate claim |
| Donor reached the limit (only when `max_claims_per_donor` > 0) | 409 `donor_limit`. Reveals nothing about the other claims |
| Same donor offers twice for one child | 409 `already_applied` |
| Campaign closed while the form is open | 403 → closed message |
| Backend down or lock timeout | 503 → "Please try again in a minute." Nothing is queued |
| Turnstile fails | 400 → ask the donor to retry the check |
| Rate limit hit | 429. Claims: 5 per 10 min per IP. Other API calls: 60 per min per IP |
| Email or SMS send fails | Retried by the job; after 5 attempts → Log error + digest |
| Confirm link used after expiry | 410 → "Reservation expired" + link to the wish list |
| Lost status link | Organizer ticks `resend_links` |
| Child withdrawn after a claim | Organizer cancels the claim (donor notified) and unpublishes the child |

## 13. Security
- The Sheet is shared only with named organizer accounts (no link sharing). The owner account uses 2FA. Apps Script
  runs as the owner; web-app access is "Anyone", but every call must carry a valid HMAC signature.
- Secrets (HMAC key, Brevo key, Turnstile secret) live in Worker secrets, Apps Script Script Properties, or a local
  `.dev.vars` file — never in the repo.
- Public endpoints never return donor data. Tokens carry ≥ 122 bits of randomness and travel only in bodies or fragments.
- Turnstile is verified server-side (success, hostname, action). The form also has a hidden honeypot field.
- Formula-injection guard on every Sheet write (§6).
- Headers: CSP allowing only self, Turnstile and Cloudflare Web Analytics; HSTS; `frame-ancestors 'none'`; `nosniff`;
  strict Referrer-Policy; minimal Permissions-Policy.
- User data is never inserted with `innerHTML`; output is encoded. Logs never contain donor data.

## 14. Privacy (GDPR) and child safeguarding
- Controller: a named organizer acting for the group, with a contact email, stated in the privacy notice.
- Legal basis: consent (GDPR Art. 6(1)(a)) via an unticked checkbox, plus a separate opt-in for SMS. Donors confirm
  they are 18 or older.
- Privacy notice in 3 languages: purposes, data collected, processors (Google, Cloudflare, Brevo), transfers (EU–US Data
  Privacy Framework), retention, rights, and the right to complain to the Commission for Personal Data Protection
  (КЗЛД). The notice is versioned and the version is stored with each consent.
- Minimization: address only for pickup. Cancelled and expired claims are anonymized once their notification is sent.
- Retention: on `data_deletion_date` the job anonymizes all donor fields and tokens and deletes the backup copies.
  Statistics (counts, codes, statuses) are kept.
- No cookies: Cloudflare Web Analytics is cookieless, fonts are self-hosted (no Google Fonts requests), and the
  language choice is stored on the device only.
- Children: guardian consent before publishing; only first name, age and wish are public; no surnames, photos, places
  or institution names; organizers check wishes for identifying details.

## 15. Environments
| | Local | Staging | Production |
|---|---|---|---|
| Site + Worker | Your PC (Cloudflare's local runtime) | Cloudflare preview | Cloudflare, custom domain |
| Backend | `local-backend` (JSON file) | Apps Script + test Sheet | Apps Script + live Sheet |
| Email / SMS | Local Outbox | Brevo, test addresses only | Brevo |
| Turnstile | Official test keys | Real keys | Real keys |
| Data | 25 fictional children | Fictional | Real |

### Local version
- `npm run dev`: site with live reload + Worker + local backend. `npm run local`: production-like build served by the
  Worker, for phone and tunnel testing.
- Local admin page (local only, never deployed): edit children and settings, change claim statuses, tick "resend
  links", view the Outbox (emails and SMS exactly as donors receive them), reset data, run the job now, and move the
  clock forward to test expiry and reminders.
- Phone on the same Wi-Fi: open the PC's local address. In-app browsers (Facebook, Instagram, Viber, Messenger): a
  temporary public link via `cloudflared tunnel --url …`, no account needed. Fictional data only.
- The local Worker can also point at the staging Apps Script to try the real Sheet.

## 16. Testing
| Layer | Tests |
|---|---|
| `core` | Unit: validation, normalization, claim rules, state machine, job logic (fake clock), notification rendering in 3 languages |
| Concurrency | 10 parallel claims for one child against the local backend → exactly 1 succeeds; 5 parallel against staging Apps Script |
| `worker` | Turnstile (mocked), signing, error mapping, caching, rate limits, security headers |
| End-to-end | Playwright on `npm run local` at phone sizes: claim → confirm → status → cancel; race; closed campaign; expiry via clock; language switch; accessibility checks |
| i18n | Every text key exists in BG, MK and EN; every SMS text ≤ 70 characters |
| Manual | In-app browsers via tunnel; link previews; staging emails to Gmail, Abv and Outlook inboxes (spam check) |

## 17. Hosting, cost and operations
- Cost: Cloudflare free plan (Workers, static assets, Turnstile, DNS, Email Routing to forward contact@, Web Analytics);
  Google Sheets + Apps Script free; Brevo free tier for email; SMS pay-as-you-go (≈ 50 messages); domain ≈ €10–30/year.
- Capacity: Workers free plan = 100,000 requests/day, and static files don't count. Only claim and status calls reach
  Apps Script; the children list is cached for 30 s.
- Monitoring: free uptime monitor on `/api/health` every 5 min, alerting organizers; Apps Script trigger-failure
  emails; daily error digest.
- Backups: daily Sheet copy to a private Drive folder, last 7 kept, deleted on the deletion date.
- Runbook topics: backend down, lost status link, wish changes, gift not ready, reassigning a child, closing the
  campaign, data deletion.
- After the campaign: close claims, keep a thank-you page, data deleted 31 Jan 2027. Next season: copy the Sheet
  structure, update Settings, redeploy texts.

## 18. Expansion path
| Need | Change |
|---|---|
| More children or regions | Add rows; extend `pickup_municipalities` |
| Drop-off or courier | Enable in `handoff_modes` |
| Automatic courier tracking | Add a `CourierTracker` adapter (Speedy API with a client account, Econt, or a tracking aggregator) |
| Limit children per donor | Set `max_claims_per_donor` above 0 |
| Viber | Add a notification channel adapter |
| Much more traffic | Workers paid plan; `Repo` adapter for Cloudflare D1 (not planned for this campaign) |

## 19. Risks
| Risk | Mitigation |
|---|---|
| Launch ≈ 9 Dec leaves donors about 6 days before the 15 Dec deadline | Soft-launch as soon as staging passes (target ≈ 5–6 Dec), or move the deadline to ≈ 18 Dec. Decide at spec review |
| Apps Script is slow (1–3 s per call) or hits quotas | Cached list; only claim and status calls reach it; 25 children is far below quotas |
| Emails land in spam | Domain authentication (SPF/DKIM/DMARC); inbox tests on staging |
| Fake claims block children | Turnstile, honeypot, rate limits, 24 h confirm window |
| Macedonian text quality | Native-speaker review before launch |
| Organizers edit the Sheet wrongly | Dropdowns, protected columns, version history, daily backups |
| Apps Script answers POSTs through a redirect | Verify Worker → Apps Script calls in the first implementation task |

## 20. Open items
| Item | Owner | Needed by |
|---|---|---|
| Domain name and registrar (.bg or another TLD) | Organizers + team | Delivery phase (≈ 6 Dec) |
| Controller name and contact email for the privacy notice | Organizers | Before launch |
| SMS provider for Bulgaria (Brevo or a local gateway): price, sender ID | Team | Before the SMS task |
| Children data and guardian consent | Organizers | Before launch |
| Macedonian text review | Organizers (native speaker) | Before launch |
| Gift budget hint | Organizers | Before launch |
| Courier API access | Team | Only when courier mode is enabled (not this campaign) |

## 21. Assumptions to confirm at review
- SMS is an opt-in checkbox.
- Only unconfirmed reservations expire automatically; organizers release confirmed claims manually.
- Bulgarian is served at the root URL (`/`), Macedonian at `/mk/`, English at `/en/`.
- Donors must be 18 or older.
