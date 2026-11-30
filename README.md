# Christmas Wishes

A website where people choose a child's Christmas wish and buy the gift. Each child gets one donor.
Volunteers collect the gifts and bring them to the children in the Blagoevgrad region.

The guides below explain how to set up and run the website. You don't need to know programming: follow the
steps in order and copy the commands exactly.

## Guides

Start here:

- [Get the files and the tools](docs/install.md): download the project and install what it needs. Do this once.

The version with the Google Sheet (the Sheet holds the data and is where organizers work):

- [Set up the Google Sheet](docs/google-sheet.md): create the Sheet, upload the script, fill in the settings and
  the children. Also how to update the script later.
- [Try the website on your computer with the real Sheet](docs/try-with-sheet.md).

The Cloudflare version (no Google Sheet; organizers use the page `/admin` on the website):

- [The Cloudflare version](docs/cloudflare.md): try it on your computer or a phone, and keep the admin page safe.
- [Admin page: only for the organizers](docs/admin-access.md): the login for organizers, step by step.

For both versions:

- [Email texts and placeholders](docs/email-texts.md): change what donors read in each email.

Putting the Cloudflare version online:

- [Put the website online on Cloudflare](docs/website.md): domain, spam protection, organizer login, emails,
  and the first test.

More technical detail: [apps/apps-script/README.md](apps/apps-script/README.md).
