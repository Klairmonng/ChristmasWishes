# Christmas Wishes

A website where people choose a child's Christmas wish and buy the gift. Each child gets one person who gives
the gift (the donor). Volunteers collect the gifts and bring them to the children in the Blagoevgrad region.

The site is in Bulgarian, Macedonian and English.

This guide is for the organizers. All you need is a computer with a web browser and the Google account the
Sheet was shared with.

## Before you start

- The person who set up the site shares a Google Sheet with you. Google sends you an email about it. Open the
  Sheet from that email, or find it in Google Drive (drive.google.com).
- Use a computer if you can. The Google Sheets app on a phone works for small changes, but the special menu
  (see below) only shows on a computer.
- Google saves every change by itself. There is no Save button.
- Made a mistake? Press Ctrl+Z (on a Mac: Cmd+Z) to undo it.

## How a donation works

1. A donor opens the website, picks a child and fills in a short form.
2. The donor gets an email and presses the button in it to confirm.
3. You approve the offer in the Sheet.
4. The donor brings the gift to you.
5. You give the gift to the child.

The donor gets an email after each step. You never send these emails yourself: the Sheet sends them for you,
at most 5 minutes after you change something. Steps 2 and 3 can be switched off in Settings.

## The parts of the Sheet

At the bottom of the screen there are tabs, like the pages of a notebook. Click a tab to open it.

- **Children:** the list of children.
- **Claims:** every offer from a donor, one row each.
- **Queue:** the offers waiting for your approval. You can only look here; changes are made in Claims.
- **Settings:** how the site works.
- **Messages:** the text of the emails donors get.
- **Log:** a record of what the Sheet did. You don't need it.

## Everyday tasks

### Add a child

1. Open the **Children** tab and go to the first empty row.
2. Fill in:
   - **first_name:** the child's first name, in Cyrillic.
   - **first_name_latin:** the same name in Latin letters, for the English site. You can leave it empty.
   - **age:** a number, for example 7.
   - **category:** click the cell and choose from the list (toy, book, creative, sport, clothing, other).
   - **wish_bg:** the wish in Bulgarian. **wish_mk** and **wish_en** are the same wish in Macedonian and English.
     You can leave those two empty.
   - **address:** click the cell and choose the child's address from the list. It is never shown on the site.
   - **guardian_consent:** tick it once you have the consent of the child's parent or guardian.
   - **published:** tick it when the child should appear on the site.
   - **internal_notes:** notes for the organizers. Never shown on the site.
3. Leave **code** and **state** empty. The Sheet fills them in within 5 minutes.

The child appears on the site only when both **published** and **guardian_consent** are ticked. To hide a child,
remove the tick from **published**.

Never write a child's surname, school, village or anything else that could show who the child is.

### Approve an offer

You get an email when someone offers a gift and waits for your approval.

1. Open the **Queue** tab. It lists the waiting offers by child. The person who offered first is on top.
   In the **status** column, **pending** means the donor has confirmed by email. **reserved** means they have not
   pressed the link in the email yet.
2. Choose the donor. Note the child's code (**child_code**) and the donor's name (**donor_name**).
3. Open the **Claims** tab and find the row with the same child code and donor name.
   Tip: press Ctrl+F (on a Mac: Cmd+F) and type the donor's name.
4. Click the **status** cell in that row and choose **confirmed**.

Within 5 minutes the donor gets a thank-you email that says what to do next. Everyone else who offered for that
child gets an email that the child already has a donor, so they can choose another child.

### A donor brings the gift

In **Claims**, change the donor's **status** to **collected**. The donor gets an email that you have the gift.

### The child gets the gift

In **Claims**, change the **status** to **delivered**. The donor gets an email (and an SMS, if they asked for one
and SMS is switched on).

### A donor lost their email

In **Claims**, tick **resend_links** in the donor's row. Within 5 minutes the donor gets an email with their links
again. The tick goes away by itself.

### A donor can't give the gift after all

In **Claims**, change the **status** to **cancelled**. The donor gets an email, and the child shows on the site
again for other donors.

### Stop taking new offers

In **Settings**, remove the tick in the **value** cell next to **campaign_open**. Donors can still see their own
donations. Tick it again to open the site again.

### Change the text of an email

1. Open the **Messages** tab. Each row is one email in one language (bg, mk or en). The **kind** column says which
   email it is:
   - **reserved:** "please confirm your gift"
   - **pending:** "we received your offer"
   - **confirmed:** "thank you, here is what to do next"
   - **reminder:** a reminder a few days before the deadline
   - **collected:** "we have your gift"
   - **delivered:** "the child received your gift"
   - **expired:** the donor did not confirm in time
   - **cancelled:** the donation was cancelled
   - **declined:** another donor was chosen for this child
   - **links:** the donor's links, sent again
   - **shipped:** sent by courier (not used now)
2. Change the **subject** (the title of the email) or the **body** (the text).

Good to know:

- Words in curly brackets, like {child} or {code}, are filled in by themselves, for example with the child's name
  or the gift code. Keep the brackets and don't change the words inside them.
- To start a new paragraph, leave an empty line. To start a new line inside a cell, press Ctrl+Enter
  (on a Mac: Cmd+Enter).
- The greeting, the buttons and the signature are added by themselves.
- To go back to the original text, delete both the subject and the body in that row.

### Change a setting

Open the **Settings** tab. The **key** column has the name of the setting. Change only the **value** column.
The **note** column explains each setting in Bulgarian. A tick means "on", no tick means "off".

The ones you will use most:

- **campaign_open:** the site takes new offers.
- **deadline:** the last day for gifts, written like 2026-12-15.
- **organizer_approval:** you approve every offer.
- **email_confirmation:** donors confirm with a link in an email.
- **donor_cancellation:** donors can cancel by themselves. When it is off, they write to you instead.
- **max_claims_per_donor:** how many children one donor can choose. 0 means no limit.
- **field_phone**, **field_email** and the other **field_** rows: whether a form field must be filled in
  (required), can be left empty (optional) or is hidden (off).
- **gift_budget_hint_enabled** and **gift_budget_hint_bg:** the sentence about how much a gift should cost.
- **child_addresses:** the addresses you choose from in the Children tab. Put each address on its own line
  (Ctrl+Enter), or add another row with child_addresses in the key column.
- **data_deletion_date:** the day the donors' details are deleted.
- **organizer_public_email:** the email address shown on the site.
- **organizer_alert_email:** where your notifications go (new offers, problems).

Changes show on the site within a minute.

## The Коледни желания menu

At the top of the Sheet, after Help, there is a menu called **Коледни желания**. If you don't see it, reload the
page (press F5).

- **Пусни проверката сега** (run the check now): sends the emails right away instead of waiting up to 5 minutes.
- **Попълни кодовете на децата** (fill in the child codes).
- **Подреди Claims по дете и дата** (sort Claims by child and date).
- **Настрой / поправи таблицата** (repair the Sheet): use it if a tab or a column was deleted by mistake.

The first time you use the menu, Google asks you to allow it. If Google says the app is not verified, ask the person
who set up the Sheet before you go on.

## What the status words mean

In the **status** column of Claims:

- **reserved:** the donor has not pressed the link in the email yet.
- **pending:** waiting for your approval.
- **confirmed:** approved. This person gives the gift.
- **collected:** you have the gift.
- **delivered:** the child has the gift.
- **cancelled:** the donation was cancelled.
- **expired:** the donor did not press the email link in time (24 hours, see Settings).
- **declined:** another donor was chosen for this child.
- **shipped:** sent by courier (not used now).

In the **state** column of Children: **available** (no donor yet), **taken** (has a donor), **delivered**.

## Please don't

- rename the tabs, or change the words in the first row of any tab
- delete rows in Claims. Change the status instead.
- go on if Google warns you when you change a cell. The Sheet fills that cell by itself, so press Cancel.
- share the Sheet with anyone who is not an organizer, or copy donors' details anywhere else

## Privacy

- The site shows only a child's first name, age and wish.
- Donors' details stay in this Sheet.
- On the day in **data_deletion_date**, the Sheet deletes the donors' details and the children's addresses by
  itself.

## If something goes wrong

- Once a day, a list of problems is emailed to **organizer_alert_email**. Forward it to the person who set up
  the site.
- If emails stop going out, use the menu: **Пусни проверката сега**. If that doesn't help, tell the person who set
  up the site.

## For the person who sets it up

You can skip this part.

- Google Sheet and script: [apps/apps-script/README.md](apps/apps-script/README.md)
- Website and Cloudflare: to be added
- Code: `packages/core` (rules), `apps/web` (site), `apps/worker` (Cloudflare Worker), `apps/apps-script`
  (the Sheet's script)
- Commands: `npm test`, `npm run typecheck`, `npm run build -w @cw/apps-script`
- Plans and decisions: the `.10x` folder
