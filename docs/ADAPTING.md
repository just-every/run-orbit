# Adapt Orbit for a business

Start Orbit from [your checkout](../README.md#work-from-an-existing-clone)
and finish `/setup`. Use a separate checkout and an empty local installation
when trying changes against fictional data.

## Brand and customer wording

- Edit `src/ext/config.ts`. Set `public.name`, `public.description`, and optionally
  `public.accentColor` in `#rrggbb` format. The name appears in the installed
  Lobby, sign-in and the app. The accent applies there and to the buttons on
  newly compiled public enquiry pages. Check the chosen colour in the browser
  against the installed background. The description belongs to the product
  home and separate run site. `demo.enabled` controls the fictional demo.
- Set the workspace name in **Settings › Workspace** to set the sender display
  name used on reviewed customer mail. The sender address and delivery provider
  are configured separately in **Settings › Mail › Sender**.
- Write customer copy in **Settings › Forms**. Set the page title, heading, form
  title and page text, then save, compile and review before approving and
  publishing. The compiled page includes the accent in its reviewed bytes.
  To change the look of a previously published page, compile and review a new
  publication. Visit its printed `/p/<slug>` path in a signed-out window.

## Add and check a record field

1. As the installation owner, open **Settings › Pipeline › Fields**. Select
   Contacts or Companies. Open **Define or change a field**, enter the field
   name and check the generated key (for example `preferred_site`). Choose
   a type and options, then preview affected records and confirm. Leave
   fields optional when old records can legitimately lack a value. These
   definitions live in the installation and need no code or migration.
2. Use **New contact** or **New company** to enter a value on creation. Open the
   resulting record to check it persisted. The API represents values as
   `custom_fields` on write and `custom_fields_json` on read. The separate
   quick opportunity form has its own inputs and supports custom values via
   the Records API or the saved deal's Details panel.
3. In the matching Records list, open **View options** and select the field
   under **Visible columns**. Save the view to keep the column selection.
   Search the list for a distinctive field value. Search uses word prefixes,
   so try the value itself, such as `Richmond`. It also searches the timeline,
   where past field values may appear. Scoped collaborator searches depend
   on the record and field permissions the collaborator holds.
4. Stop dev and use `rer export --output exports/installation.rer` to export the
   installation. The archive carries definitions in `record_custom_fields`,
   and values in the record table's `custom_fields_json`. Treat both as private
   installation data. Restore into an empty installation with the matching
   `rer import` command and verify the value on the record and in search.
   Review the [archive exclusions and reauthorization steps](../OPERATIONS.md#moving-data)
   before using the archive to move an installation.

## Change a workflow

Check **Settings › Workspace › Deal timing** before changing code. It includes
the stale-deal threshold and days before an unanswered customer reply is flagged
in Brief. The same interval sets follow-up deadlines when Orbit sends customer
mail. It counts Monday to Friday in the workspace time zone.
**Settings › Forms** controls routing for published enquiries. If your
decision needs source code, see [record policies](../RECORD-POLICIES.md) for the
policy functions and the entry points that actually consult them.

Record the business settings alongside any source profile. Verify the journey
in the local app. If you are keeping source changes in your fork, stage any
new files and regenerate and check the source lock:

```sh
node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock
node node_modules/@runeditrun/rer/edition-authoring/cli.mjs check
```

Stop the server before the relevant tests and `rer verify`. See
[TESTING.md](../TESTING.md) for the verification commands.
