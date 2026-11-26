# Christmas Wishes

A website where people choose a child's Christmas wish and buy the gift. Each child gets one donor.
Volunteers collect the gifts and bring them to the children in the Blagoevgrad region.

This guide explains how to set up the live version. You don't need to know programming: follow the steps in
order and copy the commands exactly.

## What you need

- A Windows computer with internet.
- A Google account. This account will own the Google Sheet with all the data, so turn on 2-step verification
  for it: https://myaccount.google.com/security
- About 30 minutes.

## Part 1: Get the files and the tools

1. Download the project: on the project's GitHub page, click the green **Code** button, then **Download ZIP**.
   Open the downloaded file and click **Extract all**.
2. Install Node.js: go to https://nodejs.org, download the version marked **LTS** and install it. Keep all the
   options as they are.
3. Open the extracted folder in File Explorer. Click the address bar at the top, type `powershell` and press Enter.
   A window with text opens. This is where you paste the commands below.
4. Paste this and press Enter. Wait until it finishes (a few minutes):
   ```powershell
   npm install
   ```

## Part 2: Create the Google Sheet

1. Go to https://sheets.new while signed in to the Google account. A new, empty Sheet opens.
2. Click the title at the top left ("Untitled spreadsheet") and name it, for example `Christmas Wishes`.
3. In the menu, click **Extensions**, then **Apps Script**. A new tab opens.
4. In that tab, click the gear icon (**Project Settings**) on the left. Find **Script ID** and click **Copy**.
   Keep this tab open.
5. Turn on access for the tools: open https://script.google.com/home/usersettings and switch
   **Google Apps Script API** to **On**.

## Part 3: Upload the script

Go back to the PowerShell window and paste these commands one at a time, pressing Enter after each.

1. Go to the script's folder:
   ```powershell
   cd apps\apps-script
   ```
2. Sign in to Google. A browser window opens: choose the same Google account and click **Allow**.
   ```powershell
   npx @google/clasp login
   ```
3. Connect this folder to your Sheet. Replace `PASTE-SCRIPT-ID` with the Script ID you copied in Part 2:
   ```powershell
   npx @google/clasp clone PASTE-SCRIPT-ID --rootDir dist
   ```
4. Upload the script:
   ```powershell
   npm run push
   ```
5. Make a secret password that the website uses to talk to the Sheet. This prints a long line of letters and
   numbers. Copy it and keep it somewhere safe. You need it now and again when the website is set up.
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

## Part 4: Settings for the script

1. Go back to the Apps Script tab and reload it (press F5).
2. Click the gear icon (**Project Settings**), scroll down to **Script properties** and click
   **Add script property**.
3. Add these, one per row (name on the left, value on the right), then click **Save script properties**:

   | Name | Value |
   |---|---|
   | `BACKEND_SECRET` | The secret password from Part 3 |
   | `SITE_URL` | The website's address, for example `https://example.org` |
   | `EMAIL_PROVIDER` | `gmail`. Emails are sent from this Google account (about 100 a day at most). |
   | `EMAIL_FROM_NAME` | The name donors see as the sender, for example `Коледни желания` |
   | `EMAIL_REPLY_TO` | The organizers' email address, for donors' replies |

   Only while testing, also add `EMAIL_ALLOWLIST` with your own email address. Then emails go only to you.
   Delete it before the real start.

## Part 5: Prepare the Sheet

1. In the Apps Script tab, click **Editor** (the `< >` icon) on the left.
2. At the top, next to **Debug**, choose **setup** in the list, then click **Run**.
3. Google asks for permission. Click **Review permissions** and choose the account. If Google says
   "Google hasn't verified this app", click **Advanced**, then **Go to ... (unsafe)**. This is your own script.
   Then click **Allow**.
4. Wait until the log at the bottom says **Execution completed**.
5. Go back to the Sheet and reload it. It now has the tabs Children, Claims, Queue, Settings, Messages and Log,
   and a menu called **Коледни желания**.

## Part 6: Put the script online

1. In the Apps Script tab, click **Deploy** (top right), then **New deployment**.
2. Click the gear icon next to **Select type** and choose **Web app**.
3. Set **Execute as** to **Me** and **Who has access** to **Anyone**. This is safe: the script only answers the
   website, which knows the secret password.
4. Click **Deploy** and copy the **Web app URL**. The website needs it, together with the secret password.

## Part 7: Fill in the Sheet

- **Settings:** fill in at least `organizer_public_email` (shown on the site) and `organizer_alert_email` (where
  notifications go). Every setting has a note in Bulgarian that explains it.
- **Children:** add one row per child. Leave the `code` column empty: the Sheet fills it in.

## Part 8: Try the website on your computer with the real Sheet

Before the website is online, you can open it on your own computer. It then uses your real Google Sheet: offers
appear in Claims, and emails are sent.

1. In Apps Script, Script properties (Part 4), set `SITE_URL` to `http://localhost:8787` so the links in the emails
   open the site on your computer. Add `EMAIL_ALLOWLIST` with your own email address, so no one else gets emails.
2. In the project folder, open the folder `apps\worker`. Copy the file `.dev.vars.sheet.example` and name the copy
   `.dev.vars.sheet`.
3. Open `.dev.vars.sheet` with Notepad (right-click, **Open with**, **Notepad**) and fill in the first two values:
   - after `BACKEND_URL=`, paste the Web app URL from Part 6
   - after `BACKEND_SECRET=`, paste the secret password from Part 3

   Save the file.
4. In PowerShell, go to the project folder and start the site:
   ```powershell
   npm run local:sheet
   ```
5. Open http://localhost:8787 in your browser. Make an offer for a child and check that it appears in the Claims
   tab of the Sheet.

To stop the site, press Ctrl+C in the PowerShell window. Before the real start, change `SITE_URL` to the real
website address and delete `EMAIL_ALLOWLIST`.

Good to know:

- The site waits up to 30 seconds before it shows changes you make in the Sheet.
- When you change something in the Sheet, for example a status, the email usually goes out within a minute.
  Reminders and other timed emails go out within 5 minutes.

## Website

Setting up the website (Cloudflare) will be added here.

## Updating the script later

1. Download the new files (Part 1, steps 1 and 3) and run `npm install` again.
2. Copy the file `apps\apps-script\.clasp.json` from the old folder to the same place in the new folder.
3. In PowerShell, run `cd apps\apps-script` and then `npm run push`.
4. In the Apps Script tab: **Deploy**, **Manage deployments**, click the pencil icon, set **Version** to
   **New version**, and click **Deploy**. The web app address stays the same.
5. In the Sheet, reload the page and use the menu **Коледни желания**, **Настрой / поправи таблицата**. This adds
   anything new the update needs. It does not delete any data.

More technical detail: [apps/apps-script/README.md](apps/apps-script/README.md).
