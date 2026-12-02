# Move customer records into Orbit

In your Orbit app, open **Settings › Data** and choose **Start an import**. Choose the source, select CSV files, check which column holds each detail, and run a dry run. Give the import a name, such as “Old CRM”, and use the same name every time you import an updated file from the same place: Orbit then updates the records it imported before instead of adding them twice. Re-importing an unchanged file changes nothing; changed files and records you edited in Orbit always go through a new review and are never silently overwritten.

Orbit accepts up to eight files, 1,000 rows and 2 MB per file, with 100,000 characters per cell. Use UTF-8 CSV, quoted multiline text and unique headers. Export columns vary by vendor settings, language and custom fields: presets only fill the headers they recognise, so check every other column yourself. When one cell lists several IDs, choose the character that separates them. Orbit never matches imported names to records already in your workspace. A contact or deal has one company; choose a primary company before import if the source has several. Deals can link several contacts. Notes can link contacts, companies and deals. Include the linked records in the same import.

For deal close dates, use `YYYY-MM-DD` to keep the calendar date in your workspace time zone.

## Your own spreadsheet

Choose **Generic CSV** for a sheet from your own records. A contacts file with `email,name,company` headers maps automatically; check or change those choices before the dry run. Without a Company ID, the company name links to a unique matching company in the uploaded companies file, ignoring capitals and surrounding spaces. If several companies share that name, the contact waits for you to map a Company ID. If no uploaded company matches, Orbit creates one company for each different name. A mapped Company ID takes precedence. None of these name matches merge with a company already in Orbit.

Every other column in a generic spreadsheet comes in as a custom field with the column’s name, for example `Seats`; whole numbers and decimals become numbers. Under **Other columns in this file**, choose **Leave out** for any column you do not want. Columns you leave out stay only in Orbit’s private copy of your file. For HubSpot and Pipedrive exports, other columns start as Leave out.

Contacts need no ID column when every row has an email address: Orbit recognises each contact by email (ignoring capitals and spaces) when you import again. Rows with a missing or invalid email are not imported. Keep the import name and the emails the same when you re-import; file names and row order do not matter. If addresses may change, choose your own ID column from the first import. A chosen ID column with an empty cell is not imported. Companies, deals and notes always need an ID column, as do HubSpot and Pipedrive records. Generic CSV gets the same review, Do not contact safeguards and undo as vendor exports.

Orbit emails only people who agreed to it. Unless your file has a permission column saying `subscribed`, new contacts are marked **Do not contact**, and the review says how many. If you have their permission, choose **I confirm they agreed to hear from us** before the dry run.

## HubSpot

The installation owner can instead choose HubSpot CSV and use **Read a HubSpot account** in Settings › Data › Start an import. Create a HubSpot private app with read scopes `crm.objects.contacts.read`, `crm.objects.companies.read`, `crm.objects.deals.read` and `crm.objects.owners.read`, plus any read scope named by a refused object. Remove write permissions. Paste its token into the password field; Orbit seals it with this installation's encryption key and never shows it again. Disconnect deletes it. Tokens and private staging do not travel in either archive, so a restored installation stays paused until its owner connects again. Disconnect any destination HubSpot connection before a local CLI restore; Records restore removes its held connection when publication succeeds.

Choose **Pull HubSpot records**. Orbit reads CRM v3 companies, contacts, deals, owners, properties, pipelines, notes, calls, meetings and tasks, and CRM v4 associations. Every completed page is saved; **Resume HubSpot pull** continues a failed pull. The reviewed bundle supports up to 1,000 rows of each type and 2 MB per generated CSV. Larger accounts must export smaller batches with stable IDs; an unavailable object or property names the read permission or exact object to export rather than silently dropping it. Choose Contact, Company, deal and task owners separately and map each source pipeline stage to an Orbit stage. No mapping invites users. Unmapped owners stay unassigned. Supported custom record properties keep their source names, and the review lists unsupported properties and per-type totals.

Save the dry run, review its rows and consent, then Apply. Opted-out and hard-bounced contacts become suppression before any customer record. Calls and meetings become editable native timeline entries; tasks become native sales tasks with their associations, without recurrence or outbound actions. Apply rechecks the saved provider pages for changed source or revoked access before publishing the bundle, then uses the same suppression-first checkpoints as CSV. A rate limit shows the provider retry time; retry after that time to resume saved progress. Re-importing unchanged source adds nothing. Undo removes only unchanged imported effects and preserves native edits and independent stops.

This connected pull does not include leads, email activity, attachments or workflows. Export those separately for reconciliation; file counts and byte totals are not claimed here. Authorized test-account and real customer-export proof remain pending. Provider HTTP-edge proof uses synthetic records and does not establish live-account acceptance.

Export Contacts, Companies and Deals separately, including Record ID, the selected properties, associations and all associated records. Keep unsubscribed contacts in the export. Select English headers if using the preset. Include email information such as Unsubscribed from all email, hard bounce reason and quarantine flags. Map any additional email-type opt-out field into the do-not-contact field, consolidating multiple positive opt-out columns before upload when necessary. Company name on a contact is not its actual company association.

Ordinary Contacts, Companies and Deals CSVs do not include complete note history. Upload a separate authorized notes export with Record ID, Note Body, Activity date (or Create Date), Activity assigned to, Associated Contact IDs, Associated Company IDs and Associated Deal IDs, including whichever associations the notes use. Orbit maps these labels automatically. Activity date takes precedence when both dates are present; Create Date supplies the time for an export without Activity date. Check that the chosen date is the note's occurrence time. Older prepared files with Note ID, hs_note_body, hs_timestamp, hubspot_owner_id, Contact IDs, Company IDs and Deal IDs still map automatically. Notes import as literal text; HTML is not executed.

Official references: [record exports](https://knowledge.hubspot.com/import-and-export/export-records), [contact properties](https://knowledge.hubspot.com/properties/hubspots-default-contact-properties), [contact data export](https://knowledge.hubspot.com/import-and-export/export-contact-data), [notes fields](https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/guide).

## Pipedrive

Export People, Organizations, Deals and Notes separately under Tools and apps → Export data → CSV. Include system IDs and linked-record IDs. The documented English ID labels include Person - ID, Organization - ID and Deal - ID. Other selected headers vary; map them explicitly. Export notes separately with their note ID, content, occurrence time and linked records. Include people without deals.

Map the primary email's Marketing status to permission and custom do-not-contact fields to do-not-contact. Unsubscribed or bounced addresses remain stopped. A People export does not establish that independently retained email suppression statuses with no surviving person are complete; supply a separate suppression CSV from your available suppression source too.

Official references: [export data](https://support.pipedrive.com/en/article/exporting-data-from-pipedrive), [system IDs](https://support.pipedrive.com/en/article/updating-pipedrive-data-with-a-spreadsheet), [marketing contacts](https://support.pipedrive.com/en/article/campaigns-marketing-contacts).

## Suppression, review and undo

The separate suppression CSV needs an Email column; map its header if different. Any malformed suppression address blocks application of the whole import until corrected. Positive do-not-contact, bounce and quarantine values win over permission. New contacts are held as do-not-contact by default. An explicitly mapped permission value `subscribed`, or an explicit per-import contactability choice with your attestation that you may contact these people, makes a new imported contact eligible for later operator review. Review this choice before the dry run. The attestation applies only where no permission value is supplied. Missing permission never grants contactability on its own; explicit pending, unknown and no-consent values remain held. Existing do-not-contact stops, unsubscribes, bounces and quarantine always win.

Dry run writes no customer records and sends no messages. It retains a private review and the uploaded bytes so Apply can use the exact reviewed result. Every rejected source row has its file, row and reason. Mapped source owners, stages and descriptions stay as historical evidence; unmapped columns remain only in the private uploaded source. You map source deal stages to existing Orbit stages; source owners never gain an operator identity, invitation or access grant. Existing native identities are associated without replacing their fields. New opportunities have no score, queue action or approved mail.

Application first commits all suppression evidence atomically. Until that succeeds, native contact creation and mail approval/dispatch stay blocked. Stops update contactability revisions and cancel queued or scheduled work. If application fails part-way, reopen its review to continue explicitly or undo. The application never retries a provider send.

Undo uses Base import-kit's recorded before images and ownership. It removes unchanged imported records, associations and notes, preserves native edits and their required records, and removes only the import's own suppression proofs. Independent operator/provider suppression remains. Suppression is one atomic safety group: if later records or edits depend on a hold, undo conservatively retains that group and reports the retained effects. Cancelled work is never revived. Re-imported jobs that reused another job's data cannot undo that job's effects.

Deleting a contact withdraws affected source copies and review uploads; affected pending reviews must be recreated from current source data. Other imported rows that mention the contact's mailbox, including rejected rows and kept companies or deals, lose their retained source too, and any uploaded file containing it is withdrawn; Orbit redacts the mailbox from those kept records, and import undo then leaves them in place. Import status and safe undo remain available. Related imported notes are erased with their attributed contact. Anonymous stop proofs remain.

Import source bytes, reviews, job authority and live undo metadata are private to this installation and excluded from Records and local installation archives. Native records, their inert provenance and keyed suppression proofs remain portable. Reconnecting providers and fresh sign-in remain separate recovery steps.

For SendGrid unsubscribe reflection, configure Orbit's trusted product-scoped event relay (RER product `orbit`) or the native verified webhook. Provider-side suppression alone cannot update Orbit. The signed relay must forward unsubscribe/bounce events with the Orbit delivery correlation; forged posts are rejected. No shared provider webhook setting is changed by this importer.

The HubSpot export labels were checked against the official record export, contact, company, deal, [activity properties](https://knowledge.hubspot.com/properties/hubspots-default-activity-properties) and notes documentation on 11 November 2026. The Pipedrive recipe was checked on 12 October 2026. Validation uses synthetic vendor-shaped CSVs, including the separately prepared notes/suppression recipes. No real vendor account or real customer export was supplied; real-export roundtrip remains unverified.

## Move HubSpot files in with an agent

Use an existing Orbit installation-owner session and make a restore point before applying to a populated workspace. This path reads local files and does not connect to HubSpot. The owner reviews native access separately from customer ownership. CRM import never admits operators, sends assignment notices or prepares outreach.

Export English CSVs for **Contacts**, **Companies** and **Deals** with **Record ID**, the properties you need and all associated record IDs. Upload the CSVs without opening and resaving them in a spreadsheet, which can round long IDs or rewrite timestamps. Use each original filename and a stable numeric HubSpot portal ID. Orbit links by ID. It does not infer a contact-company link from the free-text **Company Name** property. A deal's contact IDs are all kept. A list of associated IDs alone cannot designate a primary contact. A row with multiple company IDs needs an explicit single-company mapping before it can be carried. Supply the destination stage ID and lifecycle for each deal stage. If **Pipeline** is present, use `Pipeline: Deal stage` as the mapping key. Set the workspace currency to the source deal currency and export **Currency** or **Currency Code** with each amount. For a single-currency export without currency values, set `sourceCurrency` to the verified three-letter source currency. Conflicting currencies and amounts that cannot be stored exactly in cents are reported per row. A date-only close date uses the Orbit workspace time zone. Date-times need their source offset.

For people, use **Settings › Users & Teams › Export view** to export an active-users view and any separate non-active view as CSV. The export does not include a status column. Check the source view filter when exporting. Put only the User IDs you have authorized for full native Orbit access in `admitUserIds`. Orbit has its own permissions. HubSpot teams, roles and permission sets require a separate access decision. Existing restricted or inactive Orbit operators keep their current access. Selected new operators arrive active through the standard Team API. They can use their normal Orbit sign-in and receive no import invitation or confirmation message.

For contact permission, export a separate Contacts segment restricted to people with documented consent for **One to one** and confirmed email. Supply its **Record ID** and **Email** columns as `confirmedSubscribers`. The importer matches both fields exactly, allowing case differences in the email. A false or blank opt-out field alone does not establish consent. Global and one-to-one opt-outs, hard bounces, quarantine and native stops take precedence. Use `suppression` for a separate CSV of addresses with retained opt-outs, including addresses without a live contact. Orbit carries contactability for reviewed one-to-one messages. Other HubSpot subscription types and campaign memberships have no equivalent in this import.

Use the following multipart file part names. Include the applicable files for each review.

| Part | Source |
| --- | --- |
| `companies`, `contacts`, `deals` | HubSpot CRM index CSV exports |
| `notes` | Notes activity CSV with the fields listed above |
| `notesApi` | Saved CRM v3 Notes list JSON with `hs_note_body`, `hs_timestamp`, `hubspot_owner_id`, `hs_attachment_ids` and `contacts,companies,deals` associations |
| `confirmedSubscribers`, `suppression` | Confirmed segment CSV and opt-out CSV |
| `archivedContacts`, `archivedDeals` | CRM v3 list JSON saved with `archived=true` |
| `tickets` | HubSpot Tickets CSV with **Record ID** for reconciliation |

Upload notes as either CSV or JSON. For API exports, supply complete `results` lists with no uncollected page, including all association results. Use explicit source IDs when resolving missing associations. Archive rows, tickets and file IDs are reported with their source locations and reasons. No attachment link is followed. Attachment bytes, other activity kinds, custom schemas and automation definitions require separate migration. The receipt covers the supplied files. The importer cannot inventory data HubSpot did not export.

The agent script reads this configuration JSON. File paths are relative to the JSON file. The stage ID below is illustrative and must be replaced with the ID from Orbit Settings.

```json
{
  "portalId": "123456",
  "sourceCurrency": "USD",
  "files": {
    "contacts": "contacts.csv",
    "companies": "companies.csv",
    "deals": "deals.csv",
    "notesApi": "notes.json",
    "confirmedSubscribers": "confirmed.csv"
  },
  "stages": {
    "Sales Pipeline: Qualified": {"id": "01J00000000000000000000000", "lifecycle": "open"}
  },
  "activeUsers": "active-users.csv",
  "inactiveUsers": "inactive-users.csv",
  "admitUserIds": ["9021"],
  "ownerEmails": {"Renée Lê": "seller@example.com"}
}
```

Pass a private file holding the current owner's HTTP Cookie header value. Use HTTPS for remote Orbit origins. Local loopback HTTP is supported. The script prints counts, source IDs, reasons and checkpoints. Review the preview before applying.

```sh
pnpm exec tsx scripts/move-hubspot.mts preview "$ORBIT_ORIGIN" "$SESSION_FILE" move.json
pnpm exec tsx scripts/move-hubspot.mts apply "$ORBIT_ORIGIN" "$SESSION_FILE" move.json
```

For HTTP callers, post multipart data to `POST /api/v1/imports/hubspot/files/dry-run` with the actual files and an `options` JSON field containing `portalId`, `stages` and optional `owners` keyed by source owner value. Pass the owner session and same Origin. Use `fileExport` for the per-kind counts and row dispositions. It reflects the saved plan. Apply the reviewed ID with `POST /api/v1/imports/{id}/apply` and `{"confirmed":true,"fingerprint":"…"}` until `job.state` reports `completed`. Keep the review ID and fingerprint to resume an interrupted application. `GET /api/v1/imports/{id}` returns the same review and current job. Uploading the same bytes, filenames and mappings again returns the saved review for that owner, including an unstarted review or a job whose undo is still in progress. A completed undo permits a fresh review. Apply rechecks owner authority and the reviewed deal currency. If workspace settings changed, discard the pending review or undo its partial job before reviewing again. A completed job leaves the workspace unchanged. A previously linked native record keeps its saved fields. Review any linked contact's current permission before later outreach.

The limits are 1,000 rows and 2 MB per file and 16 MiB per HTTP request. See HubSpot's [record exports](https://knowledge.hubspot.com/import-and-export/export-records), [user exports](https://knowledge.hubspot.com/user-management/export-users), [messaging preferences](https://knowledge.hubspot.com/records/manage-your-subscription-preferences-and-types), [double opt-in](https://knowledge.hubspot.com/marketing-email/set-up-double-opt-in-for-emails) and [Notes API](https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/guide).
