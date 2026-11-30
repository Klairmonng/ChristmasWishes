# The Cloudflare version

In the Cloudflare version there is no Google Sheet. Organizers use the page `/admin` on the website instead. It
shows donor names, phone numbers, emails and children's addresses, so only organizers may open it.

## Try it on your computer

1. If you have not yet, follow [Get the files and the tools](install.md). Then, in PowerShell, go to the
   project folder and run:
   ```powershell
   npm run local:cf
   ```
2. Open http://localhost:8787 for the site and http://localhost:8787/admin for the admin page. On your own
   computer the admin page opens without a login.
3. The site starts empty, like the live site: add children on the admin page under **Children**.

On your own computer the admin page has two extra buttons under **Job**. They never appear on the live site.

- **Add test children** adds 25 made-up children, to try things out.
- **Delete all data on this computer** deletes all children, offers, settings and emails stored on this
  computer. Tick "yes, delete everything" first.

Good to know:

- Use only test data on your computer.
- The site only answers on this computer. Do not change it to answer on your network (`--ip 0.0.0.0`): a
  Cloudflare test tool on the same address can read and change all data without a login.

## Try it on a phone

A free Cloudflare "quick tunnel" gives the site on your computer a temporary internet address. It needs no
Cloudflare account.

1. Install the tunnel program once:
   ```powershell
   winget install Cloudflare.cloudflared
   ```
   Then close PowerShell and open a new window, so it finds the program.
2. Start the site in one PowerShell window and leave it running:
   ```powershell
   cd C:\Misc\Projects\ChristmasWishes
   npm run local:cf
   ```
3. In a second PowerShell window, start the tunnel:
   ```powershell
   cloudflared tunnel --url http://127.0.0.1:8787
   ```
   Write `127.0.0.1`, not `localhost`: the site only listens on 127.0.0.1. Do not add `--http-host-header`.
4. Open the `https://….trycloudflare.com` address it prints on your phone. The site works there; the admin page
   says "Forbidden". Open the admin page on the computer.
5. When you are done, press Ctrl+C in both windows. While the tunnel runs, anyone with the address can open the
   site.

If the tunnel shows "Unable to reach the origin service", the site in step 2 is not running.

## Before the site goes online: only organizers on the admin page

The whole setup, step by step: [Put the website online on Cloudflare](website.md). For the admin login it
uses [Admin page: only for the organizers](admin-access.md). In short:

- Organizers log in to `/admin` with their email address and a code that Cloudflare emails to them (Cloudflare
  Access, free). No passwords.
- Only the addresses on your list get in: once in Cloudflare Access, and once more in `ADMIN_EMAILS`.
- Donors never log in. The rest of the website stays open to everyone.

Until it is set up, the live admin page shows "Forbidden" to everyone, including you.
