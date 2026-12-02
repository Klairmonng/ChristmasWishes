# Apps Script backend

The live backend. It runs the same rules as the local backend (`packages/core`) and keeps the data in a Google
Sheet, which is also the organizers' admin panel. The Worker calls it with signed requests.

## What it does
- `doPost`: the Worker's signed calls (list children, claim, confirm, status, cancel, tracking, health).
- `runJob`, every 5 minutes and right after organizers edit Claims, Children or Settings (`onSheetEdit`): fills empty child codes, expires old reservations, declines other offers once one is
  approved, sends emails and SMS, reminders, resent links, data deletion, the daily error digest, and updates the
  `state` column and the address dropdown in Children.
- `setup`: creates or repairs the tabs (Children, Claims, Queue, Settings, Messages, Log), dropdowns, checkboxes,
  warning-only protection and the two triggers (every 5 minutes, and on edit). It never deletes data, so you can run it again at any time.
- A "Коледни желания" menu in the Sheet: run the job now, fill child codes, sort Claims, set up the Sheet.

## First setup (staging or production)
1. Sign in to the Google account that will own the Sheet (2-step verification on). Create an empty Google Sheet.
2. In the Sheet: Extensions, Apps Script. In Project Settings, copy the Script ID.
3. Turn on the Apps Script API once: https://script.google.com/home/usersettings
4. In this folder, log in once and point clasp at the script:
   ```
   npx @google/clasp login
   copy .clasp.json.example .clasp.json
   ```
   Then paste the Script ID into `.clasp.json`.
5. Upload the code: `npm run push -w @cw/apps-script`
6. In the Apps Script editor, Project Settings, Script properties, add:

   | Property | Value |
   |---|---|
   | `BACKEND_SECRET` | Same value as the Worker's `BACKEND_SECRET` (a long random string) |
   | `SITE_URL` | The public site, for links in emails, e.g. `https://example.org` |
   | `EMAIL_PROVIDER` | `brevo`, or `gmail` to send from the owner's Gmail while testing |
   | `BREVO_API_KEY` | Brevo API key (for `brevo`) |
   | `EMAIL_FROM` | Sender address on the authenticated domain (for `brevo`) |
   | `EMAIL_FROM_NAME` | Sender name, e.g. `Коледни желания` |
   | `EMAIL_REPLY_TO` | Organizers' address for replies |
   | `EMAIL_ALLOWLIST` | Staging only: addresses or `@domains` that may receive email. Empty sends to everyone |
   | `SMS_PROVIDER` | Empty for now (SMS are skipped). `brevo` once the SMS provider is chosen |
   | `SMS_SENDER` | SMS sender name (for `brevo`) |

7. In the editor, pick `setup` and press Run. Google asks for permissions the first time.
8. Deploy: Deploy, New deployment, type Web app, Execute as: Me, Who has access: Anyone. Copy the web app URL into
   the Worker's `BACKEND_URL`.
9. Later versions: `npm run push -w @cw/apps-script`, then in the editor Deploy, Manage deployments, edit the web
   app and pick New version. This keeps the URL; a new deployment would get a new one.

"Anyone" is safe here: every call must carry a valid signature made with `BACKEND_SECRET`.

## Working in the Sheet
- Children: add a row per child. Leave `code` empty and the job (or the menu) gives the next code. A child is shown
  only when `published` and `guardian_consent` are both ticked. `state` is filled by the script.
- Claims: the script adds a row per offer. Organizers change `status` (dropdown), `organizer_notes` and
  `resend_links`. The other columns warn before you edit them.
- Queue: waiting offers by child, oldest first. Approve an offer by setting its `status` to `confirmed` in Claims.
- Settings: one row per setting, with a note. Child addresses: one per line (Ctrl+Enter), or more rows with the same key.
- Messages: email texts per kind and language, filled with the built-in texts. Clear both cells of a row to go back
  to the built-in text, which also follows Settings (for example the cancellation sentence).
- Log: what the script did. Errors go to `organizer_alert_email` once a day.

## Build and test
- `npm run build -w @cw/apps-script` writes `dist/Code.js` and `dist/appsscript.json`.
- `npm test` runs the Sheet repo against an in-memory Sheet.

## To check on staging
- The Worker follows the 302 redirect Apps Script sends for POST requests.
- Dates in emails use Bulgarian and Macedonian month names in Apps Script.
- The web app can open the Sheet it is bound to.
