# Put the website online on Cloudflare

This guide puts the Cloudflare version of the website online: the public site for donors, the admin page for
organizers, and the emails. Follow the parts in order. It takes about 2 hours, most of it waiting for
Cloudflare and Brevo.

Everything on Cloudflare is free for a campaign of this size. You pay only for the domain, and for Brevo if
you send more emails than its free plan allows.

## What you need

- The project files and tools on your computer: [Get the files and the tools](install.md).
- A Cloudflare account (https://dash.cloudflare.com). Turn on two-step login for it (**My Profile**,
  **Authentication**).
- A Brevo account for sending emails (https://www.brevo.com). Turn on two-step login for it too.
- The email addresses of the organizers.

Write down the values you collect on the way in a safe place. Part 6 needs them all.

## Part 1: Get a domain

Follow Part 0 of [Admin page: only for the organizers](admin-access.md#part-0-get-a-domain-in-cloudflare-once).
The simplest way is to buy a new domain, for example `misiadobro.com`, in Cloudflare.

At the end you know the website's address, for example `misiadobro.com`. This guide calls it `YOUR-DOMAIN`.

## Part 2: Spam protection on the offer form (Turnstile)

Turnstile checks that a person, not a program, sends an offer. Donors usually see nothing, or one tick box.

1. In the Cloudflare dashboard, choose **Turnstile**, then **Add widget**.
2. Fill in:
   - **Widget name**: `Christmas Wishes`
   - **Hostname**: `YOUR-DOMAIN`, for example `misiadobro.com`
   - **Widget mode**: **Managed**
3. Choose **Create**.
4. Copy the **Site key** and the **Secret key**. The secret key is a password: do not send it by email or chat.

## Part 3: Login for the organizers (Cloudflare Access)

Follow Parts 1 to 4 of [Admin page: only for the organizers](admin-access.md). Skip its Part 5: Part 6 below
does the same. At the end you have:

- the team domain, for example `koledni-zhelania.cloudflareaccess.com`
- the AUD tag of the application

## Part 4: Emails (Brevo)

Brevo sends the emails to donors and organizers. Emails come from an address at your own domain, for example
`koleda@misiadobro.com`. For that, Brevo must know that the domain is yours.

1. In Brevo, open **Senders, Domains & Dedicated IPs** (in the menu under your name), then **Domains**, and
   choose **Add a domain**. Type `YOUR-DOMAIN`.
2. Brevo shows a few DNS records (usually a Brevo code, DKIM and DMARC). If Brevo offers to set them up in
   Cloudflare for you, accept. If not, add each one in Cloudflare: open your domain, **DNS**, **Records**,
   **Add record**, and copy the type, name and value exactly. For records of type **CNAME**, set
   **Proxy status** to **DNS only**.
3. Back in Brevo, choose **Verify** (or **Authenticate**). It can take up to an hour before Brevo sees the records.
4. Open **SMTP & API**, then **API Keys**, and choose **Generate a new API key**. Name it `Christmas Wishes` and
   copy it. It is a password: do not send it by email or chat.

Brevo's free plan has a daily limit on emails. Check it in Brevo under **Plans**. It is enough for about 25
children.

### Optional: receive replies at your domain

`koleda@misiadobro.com` can only send so far. To receive replies there too, use Cloudflare Email Routing, which
forwards them to an organizer's own inbox:

1. In Cloudflare, open your domain, then **Email**, **Email Routing**, and choose **Get started**.
2. Create the address, for example `koleda`, and as destination type the organizer's own email address.
   Cloudflare sends that address an email with a link to confirm it.
3. Let Cloudflare add the DNS records it asks for.

Only one DNS record of type **TXT** may start with `v=spf1`. If Brevo also asked for one, combine them into one
record, for example `v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all`.

Without Email Routing, use an organizer's own address for replies in Part 6.

## Part 5: SMS (optional)

The website can send short SMS reminders through Brevo. SMS cost money in Brevo, so they are off unless you set
them up. If you do not use SMS, untick **SMS enabled** in the admin page Settings in Part 8. Donors then do
not see the SMS tick box. To text a donor by hand, find the phone number on the admin page under **Claims**,
or in the CSV download.

To use them: buy SMS credits in Brevo, and in Part 6 set `"SMS_PROVIDER"` to `"brevo"` and `"SMS_SENDER"` to a
sender name of up to 11 letters, for example `"Koleda"`.

## Part 6: Fill in the settings file

Open `apps\worker\wrangler.jsonc` in Notepad (right-click, **Open with**, **Notepad**). Find the part that
starts with `"production"`. Replace each `PASTE-...` and fill in the empty values:

| Name | What to write |
|---|---|
| `"pattern"` (under `"routes"`) | `YOUR-DOMAIN`, without `https://`, for example `misiadobro.com` |
| `"SITE_URL"` | `https://` and `YOUR-DOMAIN`, for example `https://misiadobro.com` |
| `"TURNSTILE_SITEKEY"` | The site key from Part 2. Not the secret key. |
| `"ACCESS_TEAM_DOMAIN"` | The team domain from Part 3 |
| `"ACCESS_AUD"` | The AUD tag from Part 3 |
| `"ADMIN_EMAILS"` | The organizers' addresses, separated by commas. The same as in the Access policy. |
| `"EMAIL_FROM"` | The sender address at your domain, for example `koleda@misiadobro.com` |
| `"EMAIL_FROM_NAME"` | The name donors see as the sender. It is already filled in. |
| `"EMAIL_REPLY_TO"` | Where donors' replies go: the Email Routing address from Part 4, or an organizer's address |
| `"EMAIL_ALLOWLIST"` | For now, your own email address. Then emails go only to you while you test. |

Keep the quotes around each value. Leave everything else as it is, especially `"workers_dev": false` and
`"preview_urls": false`: then the website has no second address without the login. Save the file.

The two secret keys (Turnstile and Brevo) do not go in this file. Part 7 stores them in Cloudflare.

## Part 7: Put the website online

In PowerShell, go to the project folder and run these commands one at a time.

1. Build the website:
   ```powershell
   npm run build
   ```
2. Go to the Worker's folder:
   ```powershell
   cd apps\worker
   ```
3. Connect to your Cloudflare account. A browser window opens: log in and choose **Allow**.
   ```powershell
   npx wrangler login
   ```
4. Put the website online:
   ```powershell
   npx wrangler deploy --env production
   ```
   At the end it lists `YOUR-DOMAIN`. Cloudflare makes the DNS record for it by itself.

   First it checks the file from Part 6. If a value still says `PASTE-`, or a required one is empty, it stops
   with "Not deployed" and lists what to fix. Nothing goes online until the list is empty.
5. Store the Turnstile secret key. Paste it when asked and press Enter:
   ```powershell
   npx wrangler secret put TURNSTILE_SECRET --env production
   ```
6. Store the Brevo API key the same way:
   ```powershell
   npx wrangler secret put BREVO_API_KEY --env production
   ```
7. In Cloudflare, open your domain, then **SSL/TLS**, **Edge Certificates**, and turn on
   **Always Use HTTPS**.

### Optional: see on the admin page which emails bounced

Brevo accepts an email first and delivers it later. When the address does not exist or the mailbox is full,
only Brevo knows. With this set up, Brevo tells the website, and the admin page shows **email not delivered**
on those claims, a list under **Emails and SMS**, and a column `email_not_delivered` in the Claims CSV.

1. Make a secret of letters and numbers only:
   ```powershell
   [guid]::NewGuid().ToString('N')
   ```
   Copy the result. It is a password: do not send it by email or chat.
2. Store it. Paste it when asked and press Enter:
   ```powershell
   npx wrangler secret put BREVO_WEBHOOK_SECRET --env production
   ```
3. In Brevo, open **Transactional**, **Settings**, **Webhook**, and choose **Add a new webhook**. In newer
   Brevo accounts it is under **Settings**, **Webhooks**, **Transactional**.
4. As URL, type the following, with your secret in place of `SECRET` and your domain in place of `YOUR-DOMAIN`:
   ```
   https://YOUR-DOMAIN/api/brevo-events/SECRET
   ```
5. Tick **Hard bounce**, **Soft bounce**, **Blocked**, **Invalid email**, **Error** and **Complaint** (spam).
   Leave the others unticked. Save.

Brevo only reports emails sent after this is set up. For earlier ones, look in Brevo under **Transactional**,
**Logs**. Bounces are removed from the website after 60 days, and on the data deletion date with the rest.

## Part 8: Set up the campaign on the admin page

1. Open `https://YOUR-DOMAIN/admin` and log in with your email and the code Cloudflare sends you.
2. At the top, check the yellow notes. While you test, one says that emails go only to you. Any other note
   says what is missing.
3. Under **Settings**, untick **Campaign open** until everything is ready. Then fill in at least:
   - **Deadline** and **Data deletion date**
   - **Organizer name (privacy notice)**, **Public contact email** and **Alert email**
   - **Drop-off location** and **Budget hint**, if you use them
   - **Children's addresses**, one per line
   - **SMS enabled**: untick it if you skipped Part 5

   Choose **Save settings**.
4. Under **Children**, add the children.
5. Under **Email texts**, check the texts. See [Email texts and placeholders](email-texts.md).

## Part 9: Test it

1. Follow Part 6 of [Admin page: only for the organizers](admin-access.md#part-6-check-it): the site opens for
   everyone, the admin page only after the login.
2. Tick **Campaign open** and save. Open `https://YOUR-DOMAIN` on your phone and make an offer for a child with
   your own email address.
3. Within a few minutes you get an email that asks you to confirm your email address. Check that it is not in
   spam, and press the link in it.
4. On the admin page, the offer is now under **Waiting offers**. Choose **Approve** and check that the next
   email arrives.
5. End the test: under **Claims**, set the test offer's status to `cancelled` and save.

## Part 10: Start the campaign

1. In `apps\worker\wrangler.jsonc`, empty `"EMAIL_ALLOWLIST"` again: `"EMAIL_ALLOWLIST": ""`. Save.
2. In PowerShell, in the folder `apps\worker`, run:
   ```powershell
   npx wrangler deploy --env production
   ```
3. On the admin page, check that the note about emails going only to you is gone, and that **Campaign open**
   is ticked.

The website is now live. Send the organizers the text in
[What to tell the organizers](admin-access.md#what-to-tell-the-organizers).

## Updating the website later

The data (children, offers, settings) stays in Cloudflare when you put a new version online.

1. Download the new files ([Get the files and the tools](install.md), steps 1 and 3) and run `npm install`
   again.
2. Open the old and the new `apps\worker\wrangler.jsonc` side by side. Copy your values from Part 6 from the
   old file into the new one. Do not copy the whole file: the new one may have changes the website needs.
3. Run Part 7, steps 1, 2 and 4. The secret keys stay stored; you do not need to enter them again.

## Problems

- **The admin page shows yellow notes at the top:** each one names a setting that is missing or still a
  placeholder, and says how to fix it. For example, "TURNSTILE_SECRET is not set" means every offer fails until
  you run Part 7, step 5.
- **Part 7, step 4 says "You need a workers.dev subdomain" (code 10063):** this happens once on a new
  account. In the Cloudflare dashboard, open **Workers & Pages** (under **Compute**). Opening it creates the
  subdomain. If it asks you to choose a name, any name is fine. Then run step 4 again. The website still does
  not get a `workers.dev` address, because `"workers_dev"` is `false`.
- **The deploy worked, but the browser says the site cannot be found:** right after you buy a domain, your
  computer or your internet router may still remember that the domain did not exist. Try the site on a phone
  with Wi-Fi off. If it opens there, wait up to an hour, or run `ipconfig /flushdns` in PowerShell and restart
  the browser. If it still fails, restart the router.
- **Part 7, step 4 says "Can't infer zone from route" (code 10082):** Cloudflare cannot find `YOUR-DOMAIN` in
  this account. Either the domain is not bought yet, it is still **Pending**, or it is in another Cloudflare
  account. Check under **Domain Registration** and **Websites** that the domain is there and **Active**, in the
  same account you logged in to with `npx wrangler login` (`npx wrangler whoami` shows which). Then run step 4
  again. Until then the website is uploaded but has no address, so nobody can open it.
- **Part 7, step 4 fails because a DNS record already exists:** in Cloudflare, open your domain, **DNS**,
  **Records**, delete the record named like `YOUR-DOMAIN`, and run step 4 again.
- **Offers fail with "The security check failed":** see "When the security check fails" below.
- **No emails arrive:** read the notes at the top of the admin page and the **Emails and SMS** tab. If it
  says the Brevo key is missing, run Part 7, step 6 again. If emails show as failed, check in Brevo that the
  domain is verified (Part 4).
- **An email shows as sent, but the donor never got it:** "sent" means Brevo accepted it. Look for the
  address in Brevo under **Transactional**, **Logs**. To see bounces on the admin page, set up the webhook
  in Part 7 ("see on the admin page which emails bounced").
- **A donor typed their email wrong:** call them for the right address. On the admin page, open **Claims**,
  type it in the email field of their claim and choose **Save**. The links go out again to the new address,
  and later emails go there too.
- **Bounces do not show on the admin page:** check that the webhook URL in Brevo has the same secret as
  `BREVO_WEBHOOK_SECRET` at the end (after `/api/brevo-events/`), and that the secret has at least 16 characters.
- **Emails fail with an error about an IP address:** Brevo blocks API keys used from addresses it does not
  know. The website runs on Cloudflare's servers, whose addresses change, so turn the blocking off: in Brevo,
  open **Security**, **Authorized IPs**, and deactivate the blocking of unknown IP addresses. Then choose
  **Send again** on the failed emails on the admin page.
- **Emails fail with `403`:** Brevo refuses to send. First check Brevo's setting for transactional emails: if
  it is set to **None**, set it to **All**. Otherwise, new Brevo accounts sometimes have to be approved before
  they can send: fill in the company profile in Brevo and, if it still fails, write to Brevo support. Then
  choose **Send again** on the failed emails on the admin page.
- **Organizers get no email:** organizers only get one when an offer waits for approval (after the donor
  presses the link in their email) or when a gift is confirmed without approval. Check that **Alert email** is
  filled in under Settings. Use the Gmail address itself there, not a forwarded address at your domain: Gmail
  may hide an email that seems to come from one of its own "Send mail as" addresses.
- **Emails land in spam:** Brevo has not verified the domain yet, or a DNS record from Part 4 is missing.
- **The admin page says "Forbidden":** see "Problems" in
  [Admin page: only for the organizers](admin-access.md#problems).
- **To see what the website does right now:** in PowerShell, in the folder `apps\worker`, run
  `npx wrangler tail --env production` and use the site. Press Ctrl+C to stop.

## When the security check fails

The security check (Turnstile, Part 2) has two keys that must come from the same widget: the **site key** in
`wrangler.jsonc`, and the **secret key** stored with `npx wrangler secret put`. Check these in order.

1. **Does the website use your site key?** Open `https://YOUR-DOMAIN/api/children` in the browser and look
   for `"turnstileSiteKey"`. It must be the **Site key** of your widget. If it says `PASTE-TURNSTILE-SITE-KEY`
   or starts with `1x0000`, fill in `"TURNSTILE_SITEKEY"` (Part 6) and run Part 7, step 4 again.
2. **Does the box appear on the offer form?** Open a child's offer page. Above the button you should see a
   Cloudflare box, for example "Verify you are human" or "Потвърждавам, че съм човек". If it shows an error
   instead, open the widget in Cloudflare under **Turnstile** and check that **Hostnames** lists `YOUR-DOMAIN`.
3. **What does Cloudflare say?** In PowerShell, in the folder `apps\worker`, run:
   ```powershell
   npx wrangler tail --env production
   ```
   Make a test offer on the website and tick the box. A line starting with `[turnstile] failed:` says why:

   | The line says | What to do |
   |---|---|
   | `TURNSTILE_SECRET is not set` | Store the secret key: Part 7, step 5. |
   | `invalid-input-secret` | The stored secret key is wrong. Copy the **Secret key** again from the same widget as the site key and run Part 7, step 5 again. |
   | `invalid-input-response` | The site key and the secret key come from different widgets. Use both from the same widget. |
   | `no token from the form` | The box was not ticked or did not finish. The form asks donors to tick it. If the box never appears, see step 2. |
   | `timeout-or-duplicate` | The check was too old (about 5 minutes) or used twice. Reload the page and try again. |

   Press Ctrl+C to stop.

After you store a new secret key, it works at once. After you change the site key in `wrangler.jsonc`, run
Part 7, step 4 again, then wait 30 seconds and reload the offer page.
