# Admin page: only for the organizers

This guide is for the Cloudflare version of the website. When you are done:

- The website stays open to everyone. Donors never log in; they use the private links in their emails.
- Only the admin page (`/admin` and everything under it) asks for a login.
- Organizers log in with their email address and a code that Cloudflare emails to them. Nobody needs a
  password.
- Only the email addresses you list can get in.

It takes about 30 minutes, plus waiting for the domain in Part 0.

## How the protection works

There are two locks, and both must say yes:

1. **Cloudflare Access** shows the login page in front of `/admin`. It only sends login codes to the addresses
   on your list.
2. **The website itself** checks the Access login again on every visit to `/admin`, and only lets in the
   addresses in `ADMIN_EMAILS`. If Access is switched off or set up wrong, the admin page shows "Forbidden"
   instead of opening.

## What you need

- A Cloudflare account. Turn on two-step login for it (**My Profile**, **Authentication**).
- A domain for the website, for example `misiadobro.com`. Part 0 shows how to buy one in Cloudflare or add
  one you already own.
- The email addresses of the organizers.

Cloudflare sometimes renames menus. If a name below is different, look for the closest one.

## Part 0: Get a domain in Cloudflare (once)

Access only works for domains in your Cloudflare account. Until the domain is there, the **Domain** list in
Part 4 is empty. Do A if you need a new domain, or B if you already own one.

### A: Buy a new domain in Cloudflare

This is the simplest way: the domain is ready for the website and the login right away.

1. Log in at https://dash.cloudflare.com and choose **Domain Registration**, **Register Domains**.
2. Search for the domain, for example `misiadobro.com`, and choose **Purchase**. Cloudflare charges what the
   domain costs, with nothing added. It does not sell every ending: `.bg`, for example, is not available.
3. Fill in the owner's details (the organization) and pay. Turn on **Auto renew**, so the domain does not run
   out during the campaign.
4. The domain appears under **Websites** as **Active** within a few minutes.

### B: Use a domain you already own

Use this for a domain bought somewhere else, for example a `.bg` domain.

1. Choose **Add a domain**, type the domain, and continue. Choose the **Free** plan.
2. Cloudflare looks for the domain's DNS records and shows what it found.
   - If the domain already has a website or email, check that the list has the same records as your current
     DNS provider, especially **MX** (email) and **TXT**. Add the missing ones before you continue, or the
     website or email stops working after step 3.
   - If it found 0 records and the domain has no website or email yet, that is normal. Continue.
3. Cloudflare shows two nameservers, for example `ana.ns.cloudflare.com`. Log in where you registered the
   domain and replace its nameservers with these two.
4. Wait until Cloudflare shows the domain as **Active**. It emails you when it is. This usually takes an hour
   or less, sometimes up to a day.

### Choose the website's address

- the whole domain, for example `misiadobro.com`, or
- a subdomain, for example `koleda.misiadobro.com`, if the domain already has another website.

Everywhere this guide says `YOUR-DOMAIN`, use this address.

## Part 1: Turn on Zero Trust (once)

1. Log in at https://dash.cloudflare.com and choose **Zero Trust** in the menu on the left.
2. Choose a team name, for example `koledni-zhelania`. Your team domain is then
   `koledni-zhelania.cloudflareaccess.com`. Write it down: you need it in Part 5.
3. Choose the **Free** plan. Cloudflare asks for payment details even for the Free plan, but it does not
   charge you. The Free plan covers up to 50 people, which is enough.

You can see the team name later under **Zero Trust**, **Settings**.

## Part 2: Turn on login with an email code

New Zero Trust accounts do not have it switched on.

1. Go to **Zero Trust**, **Integrations**, **Identity providers**.
2. Choose **Add new identity provider**, then **One-time PIN**, and save.

## Part 3: Make the list of organizers

1. Go to **Zero Trust**, **Access controls**, **Policies**, and choose **Add a policy**.
2. Fill in:
   - **Policy name**: `Organizers`
   - **Action**: `Allow`
   - **Session duration**: `24 hours` (or shorter)
3. Under **Rules**, add an **Include** rule with the selector **Emails**, and type the email address of every
   organizer.
4. Save.

Do not use any of these as the Include rule. Each of them lets strangers in:

- **Everyone**
- **Login Methods** with **One-time PIN**: that lets in anyone who can receive an email
- **Emails ending in** with a free mail provider such as `gmail.com` or `abv.bg`

## Part 4: Put the login in front of /admin

1. Go to **Zero Trust**, **Access controls**, **Applications**, choose **Create new application**, then
   **Self-hosted and private**.
2. If it asks for a name, write `Christmas Wishes admin`.
3. Choose **Add public hostname**. As **Domain**, choose your domain from Part 0. If the website is on a
   subdomain, type it in the **Subdomain** box, for example `koleda`. In the **Path** box, type `admin`.
4. Choose **Add public hostname** again, with the same domain and subdomain, and type `admin/*` in the
   **Path** box.
   You need both: `admin/*` does not cover the page `/admin` itself, and `admin` alone may not cover the pages
   under it, such as the CSV downloads.

   Add only these two. Do not add the domain without a path: then the login would be in front of the whole
   website, and donors could not open it.

   "Public hostname" is right, even though the admin page is not public. It means the page has an address on
   the internet, and Access puts the login in front of it. "Private hostname" is for computers inside an
   office network and would need an extra program on every organizer's computer.
5. Under **Access policies**, add the `Organizers` policy from Part 3.
6. Under identity providers, choose **One-time PIN**.
7. Set **Session Duration** to `24 hours` or less.
8. Choose **Create**.
9. Open the application again (**Edit**), go to **Additional settings**, and copy the
   **Application Audience (AUD) Tag**. You need it in Part 5. It stays the same unless you delete the
   application.

## Part 5: Tell the website

1. Open `apps\worker\wrangler.jsonc` in Notepad. Under `"production"`, in `"vars"`, fill in:
   - `"ACCESS_TEAM_DOMAIN"`: your team domain from Part 1, for example `"koledni-zhelania.cloudflareaccess.com"`
   - `"ACCESS_AUD"`: the AUD tag from Part 4
   - `"ADMIN_EMAILS"`: the same addresses as in the `Organizers` policy, separated by commas, for example
     `"maria@example.org, ivan@example.org"`
   - `"SITE_URL"`: the website's address from Part 0, with `https://`, for example `"https://misiadobro.com"`

   Also under `"production"`, in `"routes"`, replace `PASTE-YOUR-DOMAIN` with the same address without
   `https://`, for example `misiadobro.com`. Cloudflare then makes the DNS record for the website by itself.
   If a record with that name already exists, putting the website online fails. Delete the old record in
   Cloudflare under **DNS**, **Records** first.
2. Leave `"workers_dev": false` and `"preview_urls": false` as they are. Then the website has no second address
   without the login.
3. In the Cloudflare dashboard, open your domain, then **SSL/TLS**, **Edge Certificates**, and turn on
   **Always Use HTTPS**.
4. Put the website online again. In PowerShell:
   ```powershell
   cd C:\Misc\Projects\ChristmasWishes
   npm run build
   cd apps\worker
   npx wrangler deploy --env production
   ```
   The first time, `npx wrangler login` opens the browser to connect your Cloudflare account.

`ADMIN_EMAILS` is required. While it is empty, the admin page refuses everyone. An entry such as
`@yourdomain.org` lets in every address at your own domain. Entries for free mail providers such as
`@gmail.com` are ignored, so list those organizers one by one.

## Part 6: Check it

Use a private browser window (Ctrl+Shift+N in Chrome and Edge, Ctrl+Shift+P in Firefox).

1. Open `https://YOUR-DOMAIN/`. The website opens without a login.
2. Open `https://YOUR-DOMAIN/admin`. The Cloudflare login page appears. Enter your email, choose
   **Send login code**, and type the code from the email. The admin page opens and shows
   "Signed in as" with your address.
3. In a new private window, open `https://YOUR-DOMAIN/admin/export/claims.csv`. It must ask you to log in too.
4. Try an address that is not on the list. Cloudflare says a code was sent, but no email arrives. That is
   normal: it does not tell strangers which addresses are allowed.

If something is wrong, see "Problems" below.

## What to tell the organizers

You can send them this:

> Open https://YOUR-DOMAIN/admin. Type your email address and press **Send login code**. You get an email from
> noreply@notify.cloudflare.com with a code. Type it in within 10 minutes. You stay logged in for a day.
> On a shared computer, press **Sign out** at the top of the admin page when you are done.

## When an organizer joins or leaves

- **Joins:** add the address to the `Organizers` policy (Part 3) and to `ADMIN_EMAILS` (Part 5), and put the
  website online again.
- **Leaves:** remove the address from both places and put the website online again. Then end their login:
  **Zero Trust**, **Team & Resources**, **Users**, tick the person, **Action**, **Revoke**. They are out
  within a minute.

## While the campaign runs

- On the admin page, the **Log** tab has an **Organizer changes** list with every change and CSV download, and
  who made it. Look at it from time to time. If you see a change nobody remembers, tell the other organizers.
- CSV files and the "new confirmed gift" alert emails contain donor data. Delete them when you no longer need them, and at the latest on the data
  deletion date.

## Problems

- **Cloudflare found 0 DNS records, but the domain should have a website or email:** the domain may not be
  registered yet, or the registration may not be finished. Ask the place where you registered it. A domain
  that is not registered cannot become **Active** in Cloudflare.
- **The domain stays "Pending" in Cloudflare:** the nameservers at the registrar have not been changed to the
  two from Part 0 B yet, or the change has not reached everyone. Check them, then wait a few more hours.
- **The Domain list in Part 4 is empty:** the domain is not in this Cloudflare account yet, or not **Active**
  (Part 0).
- **"Forbidden" after logging in:** the website's own check refused you. Usually the address is missing from
  `ADMIN_EMAILS`, or `ACCESS_AUD` or `ACCESS_TEAM_DOMAIN` has a typo. To see the exact reason, run this in
  PowerShell in the folder `apps\worker`, then open the admin page again:
  ```powershell
  npx wrangler tail --env production
  ```
  Look for a line that starts with `[admin] refused:`.
- **No code arrives:** the address is not in the `Organizers` policy, or the email is in the spam folder.
- **"The code is not valid":** codes work for 10 minutes and only once. Ask for a new one.
- **The admin page opens without a login:** this should not be possible on the live site. Check that the
  website's address is your own domain (not `workers.dev`), and that `"ENVIRONMENT"` under `"production"` is
  `"production"`.
