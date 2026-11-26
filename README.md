# Christmas Wishes

A website where people choose a child's Christmas wish and buy the gift. Each child gets one donor.
Volunteers collect the gifts and bring them to the children in the Blagoevgrad region.

The site is in Bulgarian, Macedonian and English.

## Try it on your computer

You need [Node.js](https://nodejs.org) version 20 or newer.

1. Open a terminal in this folder.
2. The first time only, run:
   ```powershell
   npm install
   ```
3. Start the test version:
   ```powershell
   npm run local
   ```
4. Open the website: http://localhost:8787
5. Open the admin page: http://127.0.0.1:8788/admin

The test version uses 25 made-up children. It does not send real emails or SMS. You can read them in the
Outbox on the admin page.

On the admin page you can:

- approve offers. When several people offer for the same child, they are listed by date, first one on top.
  Approving one tells the others that the child already has a donor.
- change the status of a donation, for example to "collected" or "delivered"
- move the clock forward to test expired reservations and reminders
- add and edit children, including the gift type and the child's address. The address is picked from a list and
  is never shown on the site.
- change the settings, for example:
  - which form fields are required, optional or hidden
  - whether donors confirm with an email link
  - whether organizers approve each offer
  - whether donors can cancel online (off by default)
  - the most children one donor can choose (0 means no limit, the default)
  - the code prefix for new children (CW gives CW-001, CW-002 and so on)
  - the list of children's addresses for the address dropdown
  - the gift budget hint: on or off, and the text donors see
- change the text of every email donors get, in each language, and preview it
- reset all data

To stop it, press Ctrl+C in the terminal.

## Try it on your phone

- **Same Wi-Fi:** open `http://<your computer's IP address>:8787` on the phone. The terminal shows the address
  after you start the test version.
- **Inside Facebook, Instagram or Viber:** run the command below and open the link it prints. Anyone with the link
  can open the site while it runs, so only use made-up data.
  ```powershell
  cloudflared tunnel --url http://localhost:8787
  ```

## For developers

- Run the tests: `npm test`
- Check the code: `npm run typecheck`
- Plans and decisions: the `.10x` folder
