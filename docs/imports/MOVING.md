# Move customer records into Orbit

**New installation with no prior erasures?** You can load lists. Set the workspace currency, time zone and stages first. In **Settings › Data › Move in**, choose the source, check the column mapping and run the dry run. Review rejected rows, owners, totals and stops with the owner before applying. The business decides when to send to each eligible person after checking permission, policy and approvals.

**If anyone was erased**, remove them at source before choosing a file, previewing or loading anything, including corrected lists, unsubscribe files and send logs. Exclude former and alternate addresses, new IDs, links and related history. Even a dry run can save a file and a blocked mailbox can return under a new ID. Pause forms, pulls and all intake you cannot screen. **Records coming in** alone cannot stop connected mailboxes, forms or individual entries.

**Before sending**, [check stops once against originals](../../MIGRATION-RECOVERY.md#check-stops-and-erased-people) after an update from 0.4.68 or earlier. Include import undo, earlier send logs, former and alternate addresses, every sender and relay. After a temporary then permanent return on the same message, even without erasures, check the actual contact and every sender. Earlier reports could say `stopped: true` without a contact stop. Check each address and every sender and relay. Never replay those reports. Keep affected or uncertain recipients paused. Never retry, switch channels, recreate people, reset stops or assume consent.

For agent moves, [check key access](../../tools/agent-key.md). If **Mail me a link** appears on `/agents/keys`, stop there. It fails before sending.

## Check an earlier move

1. Preserve files, reviews and checkpoints while investigating. Never replay work or restore an older copy. Keep withdrawn reviews and uncertain records out of use. Never change IDs to get past a refusal.
2. After a merge or erasure, keep old writers stopped and timers, agents, **Process due runs**, approvals, imports and retries paused. Use one updated writer on the current store. Have the owner [refresh Workflows and check each deal’s Activity](../../MIGRATION-RECOVERY.md#check-workflow-history) first. A read can change stored history. Check withdrawn versions, duplicate deals and missing tasks separately against independent records.
3. [Check stops and erased people](../../MIGRATION-RECOVERY.md#check-stops-and-erased-people) with the owner in every sender and the relay. Include current, former and extra addresses. An address saved only as text in a custom field does not link a stop to the person. A stop counted as `taken` can match nobody. Keep doubtful addresses blocked. Never recreate an erased person to record a stop.
4. Reports from 0.4.68 or 0.4.69 can still count one receipt on two deals. On 0.4.70 a payment or refund could count on the wrong deal. Activity alone gives no credit. [Check each payment ID, assigned deal, return and older grouped review with the issuer](../../MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). Leave conflicts unresolved and campaign credit open. Do not enter the payment again.

## File formats

The import name identifies the source. Changing it can duplicate records. A changed row or a later edit in Orbit can appear as a difference in the review.

The file picker accepts one file for each record type, 1,000 rows and 2 MB per file, with 100,000 characters per cell. Use UTF-8 CSV, quoted multiline text and unique headers. Export columns vary by vendor settings, language and custom fields: presets only fill the headers they recognise, so check every other column yourself. When one cell lists several IDs, choose the character that separates them. Orbit never matches imported names to records already in your workspace. A contact or deal has one company; choose a primary company before import if the source has several. Deals can link several contacts. Notes can link contacts, companies and deals. Include the linked records in the same import, or import them first under the same name: a row then finds the companies, contacts and deals an earlier import brought by their ID. A larger export can therefore come in as several files, companies first, then contacts, deals and history.

For deal close dates, use `YYYY-MM-DD` to keep the calendar date in your workspace time zone. A date and time without an offset, such as `2027-01-07 09:30`, is that time in your workspace time zone, so set the time zone before you import. A value with an offset keeps it. Orbit refuses a date such as `03/04/2024`, in any file, because it does not say which number is the day: the dry run lists such rows, and you write the date as `2024-04-03`. The [CSV move command](../../tools/csv-move.md) can turn them round for a whole file. A won or lost deal without a date stays won or lost, and reports for a period leave it out.

A deal is open unless the file says otherwise. If the file has a status column with `open`, `won` or `lost`, map it. If a deal is closed because of its stage, such as “Closed Won”, say beside that stage that its deals are won or lost. Their close date becomes the day they closed.

Orbit counts every deal in one currency, the one in your workspace settings. Set it before you import. If your deals file has other currencies, map its currency column and say on the import what one unit of each is worth, for example `1 GBP = 1.1875 EUR`. If the file has such a rate on each deal, map that column too: a deal’s own rate comes before the one for its currency. Orbit carries the converted value and keeps **Original value** and **Rate used** on the deal. A deal in a currency without a rate is not imported, and the dry run says so. Orbit never looks up a rate. Totals in Orbit are totals at the rates you gave, so keep invoicing from the original value.

## Your own spreadsheet

Choose **Generic CSV** for a sheet from your own records. A contacts file with `email,name,company` headers maps automatically; check or change those choices before the dry run. Without a Company ID, the company name links to a unique matching company in the uploaded companies file, ignoring capitals and surrounding spaces. If several companies share that name, the contact waits for you to map a Company ID. If no uploaded company matches, Orbit creates one company for each different name. A mapped Company ID takes precedence. None of these name matches merge with a company already in Orbit.

Every other column in a generic spreadsheet comes in as a custom field with the column’s name, for example `Seats`; whole numbers and decimals become numbers. Under **Other columns in this file**, choose **Leave out** for any column you do not want. Columns you leave out stay only in Orbit’s private copy of your file. For HubSpot and Pipedrive exports, other columns start as Leave out.

Contacts need no ID column when every row has an email address: Orbit recognises each contact by email (ignoring capitals and spaces) when you import again. Rows with a missing or invalid email are not imported. Keep the import name and the emails the same when you re-import; file names and row order do not matter. If addresses may change, choose your own ID column from the first import. A chosen ID column with an empty cell is not imported. Companies, deals and notes always need an ID column, as do HubSpot and Pipedrive records. The [sheet and mail folder guide](../../tools/sheet-move.md) describes the columns for email history and open tasks.

Without a recorded permission or an explicit attestation, new contacts start as **Do not contact**. A permission column cannot clear an existing stop.

## Zoho CRM and other CRMs

**Generic CSV** covers module exports. The [CSV guide](../../tools/csv-move.md) also describes calls, meetings, email, tasks, currency rates, duplicate companies and notes that name only their parent.

## Saved HubSpot and Pipedrive pulls

After an update, [check earlier pulls and copies](../../MIGRATION-RECOVERY.md#check-saved-crm-pulls) with the owner before continuing. A saved page can contain additional addresses that never appeared in the mapped rows. Orbit checks returned values against available erasure marks. A new HubSpot contact request asks for `hs_additional_emails` when advertised. If the provider omitted an address or an older erasure lost its only mark, Orbit cannot reliably recognise the person. Screen the entire source separately.

**Pull withdrawn?** No part of that saved pull can continue. Check for earlier applied work first. For customers still to move, remove erased people and their links at source. In **Move in**, use **Pull HubSpot records** or **Pull supported data** only for an entirely screened account. Otherwise use screened CSVs with stable IDs and the original account label. Compare people, associations, notes and stops against independent totals before applying a new dry run. Review rejected rows and gaps individually. Keep all existing stops.

## HubSpot

Only connect if the whole pull can be screened at source. Check any saved pages before continuing. The [HubSpot guide](../../tools/hubspot-move.md) explains earlier receipts and the limits of exported email history.

The connected pull reads companies, contacts, deals, owners, properties, pipelines, notes, calls, meetings, tasks and associations. It can keep a private copy of each page and recheck the source on Apply. Each type is limited to 1,000 rows and 2 MB per generated CSV. Owner mapping does not invite users. Planned tasks carry no recurrence or outbound action.

The pull omits leads, email activity, attachments and workflows. All deals come in open in the workspace currency, even if the source says otherwise. Tokens and private staging stay out of both archives. Tests used synthetic records. Live accounts and real customer exports remain unverified.

**CSV format**

Export Contacts, Companies and Deals separately, including Record ID, the selected properties, associations and all associated records. Keep unsubscribes for non-erased people in the export. Select English headers if using the preset. Include email information such as Unsubscribed from all email, hard bounce reason and quarantine flags. Map any additional email-type opt-out field into the do-not-contact field, consolidating multiple positive opt-out columns before upload when necessary. Company name on a contact is not its actual company association.

Ordinary Contacts, Companies and Deals CSVs do not include complete note history. Upload a separate authorized notes export with Record ID, Note Body, Activity date (or Create Date), Activity assigned to, Associated Contact IDs, Associated Company IDs and Associated Deal IDs, including whichever associations the notes use. Orbit maps these labels automatically. Activity date takes precedence when both dates are present; Create Date supplies the time for an export without Activity date. Check that the chosen date is the note's occurrence time. Older prepared files with Note ID, hs_note_body, hs_timestamp, hubspot_owner_id, Contact IDs, Company IDs and Deal IDs still map automatically. Notes import as literal text; HTML is not executed.

Official references: [record exports](https://knowledge.hubspot.com/import-and-export/export-records), [contact properties](https://knowledge.hubspot.com/properties/hubspots-default-contact-properties), [contact data export](https://knowledge.hubspot.com/import-and-export/export-contact-data), [notes fields](https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/guide).

## Pipedrive

Check **Other email addresses in Pipedrive**. The [Pipedrive command](../../tools/pipedrive-move.md) saves those addresses as text. A later stop for one of them can leave the main address contactable. Check both independently and keep them blocked.

The command supports activities, planned visits as tasks, and deals in other currencies at the stated rates. The connected pull omits activities and leads and supports only USD deals. The manual files below omit activities and leads.

Export People, Organizations, Deals and Notes separately under Tools and apps → Export data → CSV. Include system IDs and linked-record IDs. The documented English ID labels include Person - ID, Organization - ID and Deal - ID. Orbit suggests the English column names, with or without the record type before them, and takes the work address and phone when a person has several; check every other column yourself. A website column may hold a full address: Orbit takes the domain from it. A page on a site many companies share, such as Facebook, brings no domain, and the review says so. Map the deal's status, currency, created date and closed date, or a won deal comes in open. Export notes separately with their note ID, content, occurrence time and linked records. Include people without deals.

Map the primary email's Marketing status to permission and custom do-not-contact fields to do-not-contact. Preserve unsubscribes and bounces separately. A People export can miss stops for people no longer listed.

Official references: [export data](https://support.pipedrive.com/en/article/exporting-data-from-pipedrive), [system IDs](https://support.pipedrive.com/en/article/updating-pipedrive-data-with-a-spreadsheet), [marketing contacts](https://support.pipedrive.com/en/article/campaigns-marketing-contacts).

## While the old tool still sends

**Avoid overlapping sends.** Preview a screened log and review coverage, dates, stops and missing rows before loading. Preserve any prior evidence before replacing a log. Stop sequences in the old tool itself. Closing a seller’s access can leave scheduled mail running.

In **Settings › Mail › Before you switch on**, [check existing readings](../../MIGRATION-RECOVERY.md#check-earlier-send-logs) with the owner. Old files can miss stops. Missing counts mean unknown. A saved send can be the only link to a former address. Check drafts, approvals, scheduled mail and in-flight outcomes in every sender. A first-email hold can expire and does not cover replies or all follow-ups.

## Suppression, review and undo

**Check stops before and after applying or undoing an import.** Use only a current, approved review. Undo needs a separate decision. Undo can leave edited records behind. The update cannot recover a stop missed or lifted earlier.

Compare existing evidence of refusals, bounces and erasures, including each source and time. [Check the actual contact and each address](../AGENT-DOOR.md#carry-stops-between-the-companys-tools). Preserve each original privately at its source. Report missing **Do not contact** marks to the owner. Do not retry or clear a stop to resolve a mismatch. Keep ambiguous replies held even if `can_answer` is true. Leave existing holds in force even if a file says `subscribed`. A provider’s own suppression may never have reached Orbit.

After an erasure, some reviews and originals can disappear while copies in longer text or related records survive. Keep affected material isolated for the [history check](../../MIGRATION-RECOVERY.md#check-workflow-history). Records and local installation archives omit private import files, reviews, job authority and live undo data. Neither archive is a way to reverse the move.

The HubSpot export labels were checked against the official record export, contact, company, deal, [activity properties](https://knowledge.hubspot.com/properties/hubspots-default-activity-properties) and notes documentation on 11 November 2026. The Pipedrive recipe was checked on 12 October 2026. Validation uses synthetic vendor-shaped CSVs, including the separately prepared notes/suppression recipes. No real vendor account or real customer export was supplied; real-export roundtrip remains unverified.
