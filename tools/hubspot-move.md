# Move a HubSpot export into Orbit

Use the company’s Orbit installation owner session and a stable HubSpot account label. This command uses Orbit’s saved CRM review and the separate Settings › Team action. Confirm team access and record import separately. The agent reads local files and calls Orbit only.

1. Finish Orbit setup with the business name, time zone, currency and pipeline stages. Match the workspace time zone to the time zone used for dates in the export. Create a private Orbit restore point before loading an existing installation. Use a scratch installation to review first.
2. In HubSpot export Companies, Contacts and Deals as English UTF-8 CSVs, with Record ID, all associations and the properties listed below. Export the Active user view separately from the inactive or pending views. Save any activity API list responses as individual JSON files, including the last page. Leave the original files in place.
3. Make an Orbit manifest using the [synthetic example](../tests/fixtures/hubspot-meridian/manifest.json). Map each deal stage to an existing Orbit pipeline and stage. In `members.operatorIds` list only users approved by the owner for full Orbit operator access. In `members.owners` map each owner value found in the CSV or activity JSON to a HubSpot User ID, or use `null` to leave it unassigned. Kept historical authors need no account.
4. Run `plan` without `--confirm-team` to check inputs, counts, reasons and missing roles. Once the owner approves the listed roles, run `plan --confirm-team` with a new private receipt path. The settings action creates active operators without delivering an invitation or requiring activation. Existing active full operators are reused by mailbox. Review the saved CRM plan in Settings › Data › Move in or use the JSON receipt. Apply only after accepting its exclusions.
5. Run `apply` against the same manifest and saved receipt. If Orbit stops mid-apply, retry the same review after inspecting the checkpoint in Orbit. The command checks for forward progress and uses a fixed time limit. Re-run with the same manifest and receipt path for a read-only replay of a completed review. Use a fresh receipt path when the input changes or an older receipt lacks the Orbit origin. A receipt is bound to the installation origin before sign-in. The native importer reports changed source identities and protects native edits.

```sh
pnpm exec tsx scripts/move-hubspot.ts plan --confirm-team \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/hubspot-review.json
pnpm exec tsx scripts/move-hubspot.ts apply \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/hubspot-review.json
```

On a non-local installation use `--session-file` with the current native owner session cookie held in an owner-owned mode-0600 file. The development key is accepted only on loopback. Keep the receipt private. Each command prints the review ID, counts and reasons, with source IDs and locations for exclusions. The apply receipt reports final contact permission after Orbit’s own mail stops take effect.

## Field mapping

| Source export | Destination |
| --- | --- |
| Companies, Contacts, Deals with Record ID | Native records keyed by account and source ID. Excel can round large numeric IDs, so use the unedited CSV. |
| Company name and domain, contact name, email, phone and job title | Native company and contact fields. Additional selected scalar columns become custom fields. Source descriptions remain readable in import provenance. |
| Associated Company IDs and Associated Contact IDs | Native association IDs. Orbit’s CSV import needs one company per contact or deal. Supply referenced records in the same review. |
| Deal stage, Deal Status, Amount, Close date, Currency | Include Amount, Currency and Deal Status. A missing value, fractional cent or currency mismatch is reported. Apply checks the reviewed currency again. Export separate pipelines if they share a stage label. ISO dates and local date-times use the workspace clock. Offset timestamps keep their instant. Closed deals carry Close date as their actual close and Create date when supplied. |
| Contact owner, Company owner, Deal owner, activity owner | Company, contact, deal and task owners map to existing active operators by explicit source owner values when supplied. Historical authors stay with the activity source. |
| Active users CSV | Approved users become active full operators. The native owner remains the owner. HubSpot teams, permission sets, login history and granular roles have no equivalent in this door. Supply inactive and pending users separately so they are reported and receive no access. |
| Contact email subscription | Export a HubSpot segment filtered to contacts who opted into the selected email type, with Record ID and primary Email. Orbit checks both before carrying one-to-one contactability. Include **Unsubscribed from all email**, **Email hard bounce reason**, and **Email address quarantined** in the complete contacts CSV. Orbit also reads the selected type’s **Opted out of email: …** column when present. Specify its exported label if it differs. A linked contact must still have the opted-in primary mailbox. Any of those stops wins. Orbit has one contactability state and cannot reproduce independent HubSpot subscription types. |
| CRM v3 activity list JSON | Save the `results` pages for notes, calls, meetings, tasks and email. Request the body, occurrence or due time, ownership, activity-specific properties, attachment IDs, and associations for contacts, companies and deals. Notes, calls and meetings stay as timeline history. Task status, priority, owner and due time are carried as native tasks within Orbit’s task model. Call and meeting durations use whole minutes. Separate source creation and modification times stay in the exported JSON. |
| Archived activity, attachment IDs and historical email | These are itemized with source IDs and reasons. The importer does not reactivate archived records, synthesize attachment bytes or create messages from historical email. |
| Optional suppression CSV | Supply an Email column from an authorized suppression export. The native importer publishes suppression before customer records and refuses a malformed suppression file. |

The reviewed Orbit door supports eight CSVs, up to 1,000 rows and 2 MB each, with 100,000 characters per cell. Unmapped record or activity properties are listed in the receipt. It makes no claim about records missing from the supplied exports, including other HubSpot objects, workflows, automation or any pages the source did not export.

Sources: [HubSpot record exports](https://knowledge.hubspot.com/import-and-export/export-records), [user exports](https://knowledge.hubspot.com/user-management/export-users), [deal properties](https://knowledge.hubspot.com/properties/hubspots-default-deal-properties), [email subscription filtering](https://knowledge.hubspot.com/records/manage-your-subscription-preferences-and-types), [activity export choices](https://knowledge.hubspot.com/account-management/export-your-content-and-data), [CRM notes list response](https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/get-notes).
