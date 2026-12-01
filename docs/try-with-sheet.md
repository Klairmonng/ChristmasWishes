# Try the website on your computer with the real Sheet

First set up the Sheet: [Set up the Google Sheet](google-sheet.md). The parts named below are in that guide.

Before the website is online, you can open it on your own computer. It then uses your real Google Sheet: offers
appear in Claims, and emails are sent.

1. In Apps Script, Script properties ([Part 4](google-sheet.md#part-4-settings-for-the-script)), set `SITE_URL`
   to `http://localhost:8787` so the links in the emails open the site on your computer. Add `EMAIL_ALLOWLIST`
   with your own email address, so no one else gets emails.
2. In the project folder, open the folder `apps\worker`. Copy the file `.dev.vars.sheet.example` and name the copy
   `.dev.vars.sheet`.
3. Open `.dev.vars.sheet` with Notepad (right-click, **Open with**, **Notepad**) and fill in the first two values:
   - after `BACKEND_URL=`, paste the Web app URL from [Part 6](google-sheet.md#part-6-put-the-script-online)
   - after `BACKEND_SECRET=`, paste the secret password from [Part 3](google-sheet.md#part-3-upload-the-script)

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
