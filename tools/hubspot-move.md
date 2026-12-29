# Move a HubSpot export into Orbit

**Before preview or load**, exclude anyone erased at source, including former and alternate addresses, new IDs and linked records. Pause any intake you cannot screen. With no prior erasures you can load lists. Preserve every stop.

[Check stops before sending](../MIGRATION-RECOVERY.md#check-stops-and-erased-people) once after updating from 0.4.68 or earlier against originals, including import undo, earlier send logs, all addresses and every sender. Even without erasures, after a temporary then permanent return on one message, verify the actual contact and every sender. In 0.4.72, `stopped: true` can be wrong. Keep affected or uncertain people paused. Never retry, switch channels, recreate someone, reset stops or assume consent.

## Plan and review the move

Set up the workspace and back it up. Prepare the screened files and manifest below. For an authorized online move follow the [owner’s key steps](agent-key.md). If **Mail me a link** appears on `/agents/keys`, stop there. It fails before sending.

```sh
pnpm exec tsx scripts/move-hubspot.ts plan --origin URL --key-file FILE --manifest MANIFEST --receipt-file RECEIPT
```

Use private paths and a new receipt file. Review counts, exclusions, ownership and stops with the owner. Only after approval, use `apply` in place of `plan` with the same reviewed files and receipt. If the outcome is unclear, preserve the checkpoint and investigate. Never replay a move or restore an older copy.

## Check an earlier move

After a merge or erasure, [check Workflows and each deal’s Activity](../MIGRATION-RECOVERY.md#check-workflow-history) with one updated writer on the isolated current store. A read can change history. Keep old writers stopped and agents, timers, **Process due runs**, approvals, imports and retries paused. Check duplicate deals and missing work separately with the owner.

Reports from 0.4.68 or 0.4.69 can count one receipt twice. On 0.4.70, a receipt or refund could count on the wrong deal. [Verify each receipt, return and older grouped review with the issuer](../MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). Leave campaign credit open.

A move key cannot add colleagues. The owner can add them in Settings › Team. Keep `plan --confirm-team` separate from import approval. Confirming a team can give people full access without an invitation. If a move already started, keep its receipt private. Check the listed roles, exclusions, `inCharge`, deals by outcome and **Do not contact** with the owner.

## Choices the export cannot make

The [example manifest](../tests/fixtures/hubspot-meridian/manifest.json) uses invented data. The [HubSpot command](../scripts/move-hubspot.ts) expects English UTF-8 CSVs with all properties and associations. A stable account label and the original record IDs identify the source. Dates use the workspace time zone. The owner decides team access separately from any import review.

| `plan` says | Add to the manifest |
| --- | --- |
| No Currency column. HubSpot writes one only for an account with several currencies. | `"currency": "EUR"`, the account’s own currency |
| `sharedDomains` lists companies with one website domain. Orbit keeps one company for each domain. | `"mergeCompanies": {"COPY_ID": "KEPT_ID"}`. People, deals and activities of the copy go to the kept company, which also takes the values it lacks. |
| A contact or deal has several companies | Nothing when the export has the “Primary Associated Company” column. Otherwise `"primaryCompany": {"contact": {"CONTACT_ID": "COMPANY_ID"}, "deal": {}}`. |
| A deal has no amount | `"dealsWithoutAmount": "zero"` carries it at 0 and lists it, so someone can price it. Without this line the deal stays behind. |
| More than 100 filled columns for one record type | `"leaveOut": {"contact": ["Column", "…"]}` |

**People who must be left alone.** Look through the contact properties for the company’s own promises, such as a “Do not contact” box, and name those columns in `subscriptions.stopColumns`. Add an “Opted out of email: …” column there if refusing that kind of mail should stop all mail. Any filled value stops the person, except `false`, `no`, `0` and `none`. The contact’s **HubSpot email stop** field says which column stopped them, or that no opt-in was recorded.

An extra address saved as text in a note or custom field does not link a stop to the contact. A stop counted as `taken` can match nobody. [Check every address](../docs/AGENT-DOOR.md#carry-stops-between-the-companys-tools) in each sender and the relay. Keep uncertain addresses blocked.

## The moment of the switch

**During cutover**, keep HubSpot sequences, scheduled emails and workflows that contact customers paused. Check the sellers’ own mailboxes too. Check screening before publishing a replacement form.

If you already moved, compare the private receipt with HubSpot. In `atTheSwitch`, check `midSequence` and the last logged email, `unanswered` and `unansweredForms` from the last 30 days, and every `leaveAlone` reason. A count of logged emails cannot tell you the exact step in a sequence. Verify outstanding tasks separately.

## Load a newer export

Screen each export before planning. On an earlier receipt, `differentInOrbit` lists changed rows, `goneFromTheFiles` lists missing ones and `otherImport` warns of IDs under another account. A new account name can duplicate records. Check `stoppedInOrbit` independently. Keep every stop even if it disappeared from HubSpot.

## Field mapping

| Source export | Destination |
| --- | --- |
| Companies, Contacts, Deals with Record ID | Native records keyed by account and source ID. Excel can round large numeric IDs, so keep IDs as exported in the screened CSV. |
| Company name and domain, contact name, email, phone and job title | Native company and contact fields. Additional selected scalar columns become custom fields. Source descriptions remain readable in import provenance. |
| Associated Company IDs and Associated Contact IDs | Native association IDs. Orbit keeps one company for each contact or deal: the primary one, with the others listed in the receipt. Supply referenced records in the same review. |
| Deal stage, outcome, Amount, Close date, Currency | The outcome comes from **Is Closed Won** and **Is closed lost**, which HubSpot exports; a Deal Status column is used when the file has one. Include Amount, and the currency as a column or in the manifest. A missing value, fractional cent or currency mismatch is reported. Apply checks the reviewed currency again. If two pipelines share a stage label, name both in the manifest with their pipeline, such as `"Websites / Proposal sent"` and `"Care plans / Proposal sent"`. ISO dates and local date-times use the workspace clock. Offset timestamps keep their instant. Closed deals carry Close date as their actual close and Create date when supplied. |
| Contact owner, Company owner, Deal owner, activity owner | Company, contact, deal and task owners map to existing active operators by explicit source owner values when supplied. Historical authors stay with the activity source. |
| Active users CSV | Approved users become active full operators. The native owner remains the owner. HubSpot teams, permission sets, login history and granular roles have no equivalent in this door. Supply inactive and pending users separately so they are reported and receive no access. |
| Contact email subscription | Export a HubSpot segment filtered to contacts who opted into the selected email type, with Record ID and primary Email. Orbit checks both before carrying one-to-one contactability. Include **Unsubscribed from all email**, **Email hard bounce reason**, and **Email address quarantined** in the complete contacts CSV. Orbit also reads the selected type’s **Opted out of email: …** column when present. Specify its exported label if it differs. A linked contact must still have the opted-in primary mailbox. Any of those stops wins. Orbit has one contactability state and cannot reproduce independent HubSpot subscription types. |
| CRM v3 activity list JSON | Save the `results` pages for notes, calls, meetings, tasks and email. Request the body, occurrence or due time, ownership, activity-specific properties, attachment IDs, and associations for contacts, companies and deals. Notes, calls and meetings stay as timeline history, with HTML turned into plain text. A meeting still to come becomes a task due when it starts; nothing is put in a calendar and nobody is invited. Task status, priority, owner and due time are carried as native tasks within Orbit’s task model. Call and meeting durations use whole minutes. Separate source creation and modification times stay in the exported JSON. |
| Email activity | Each logged email becomes history on its contact, company and deal, marked sent or received, and shown as not sent by Orbit. It is never sent again. Emails HubSpot has scheduled or failed to send are listed and left behind. |
| Archived activity and attachment IDs | These are itemized with source IDs and reasons. The importer does not reactivate archived records or synthesize attachment bytes. |
| Optional suppression CSV | Supply an Email column from an authorized suppression export. The native importer publishes suppression before customer records and refuses a malformed suppression file. |

One review takes up to 20 files of up to 1,000 rows and 2 MB each, with 100,000 characters per cell. The command splits a longer list by itself and keeps it in the same review, subject to those limits. Time and memory grow faster than the list. Measured on one busy computer with a local Orbit: 400 emails took half a minute and 0.75 GB, 2,000 took five minutes and 2.2 GB, 5,000 took 25 minutes and 3.6 GB. Keep 4 GB free for 5,000 emails. An undo of the 400 took half a minute; an undo of the 2,000 was stopped after 18 minutes, unfinished and without an error. Do not try Undo or rehearse with customer history. A hosted Orbit has less memory and was not measured. Unmapped record or activity properties are listed in the receipt. It makes no claim about records missing from the supplied exports, including other HubSpot objects, workflows, automation or any pages the source did not export.

Sources: [HubSpot record exports](https://knowledge.hubspot.com/import-and-export/export-records), [user exports](https://knowledge.hubspot.com/user-management/export-users), [deal properties](https://knowledge.hubspot.com/properties/hubspots-default-deal-properties), [email subscription filtering](https://knowledge.hubspot.com/records/manage-your-subscription-preferences-and-types), [activity export choices](https://knowledge.hubspot.com/account-management/export-your-content-and-data), [CRM notes list response](https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/get-notes).
