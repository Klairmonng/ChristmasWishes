# Christmas Wishes

People pick a child's Christmas wish and gift it — exactly one donor per child. Volunteers in the Blagoevgrad region
collect the gifts and deliver them. Site in Bulgarian, Macedonian and English.

Design: `.10x/specs/2026-11-25-christmas-wishes-design.md` · Decisions: `.10x/adrs/`

## Run it locally (no accounts needed)

Requires Node 20+.

```powershell
npm install
npm run local
```

Then open:

| What | Address |
|---|---|
| The website | http://localhost:8787 |
| Local admin (stands in for the Google Sheet) | http://127.0.0.1:8788/admin |

Everything runs on your PC with 25 fictional children. Emails and SMS are **not sent** — they appear in the
**Outbox** section of the admin page exactly as donors would receive them.

In the admin page you can:
- change a claim's status (same as organizers editing the Sheet) — the donor notification appears in the Outbox
- tick "resend links", edit children and settings, close the campaign
- move the clock forward (+25 hours tests reservation expiry; +3 days tests reminders)
- simulate email/SMS failures, run the job now, reset all data

`npm run dev` does the same with live reload of the website on http://localhost:4321.

### Test on your phone
- **Same Wi-Fi:** open `http://<your PC's IP>:8787` on the phone (the `npm run local` output lists the addresses).
  Windows may ask to allow Node/Wrangler through the firewall.
- **Inside Facebook / Instagram / Viber / Messenger:** create a temporary public link and send it to yourself:

  ```powershell
  cloudflared tunnel --url http://localhost:8787
  ```

  Use fake data only — anyone with the link can open it while the tunnel runs. Stop it with Ctrl+C.

## Tests

```powershell
npm test
```

```powershell
npm run typecheck
```

## Layout

| Folder | What |
|---|---|
| `packages/core` | Shared rules: validation, one-donor-per-child lock logic, statuses, scheduled job, email/SMS texts |
| `apps/web` | Astro static site (BG at `/`, `/mk/`, `/en/`) |
| `apps/worker` | Cloudflare Worker: serves the site and the `/api` |
| `apps/local-backend` | Local stand-in for Google Apps Script + Sheets, with the admin page and Outbox |
| `apps/apps-script` | Production backend on Google Sheets (next milestone) |
