# Move any CRM into Orbit from its CSV files

**Before preview or load**, exclude anyone erased at source, including former and alternate addresses, new IDs and linked records. Pause any intake you cannot screen. With no prior erasures you can load lists. Preserve every stop.

[Check stops before sending](../MIGRATION-RECOVERY.md#check-stops-and-erased-people) once after updating from 0.4.68 or earlier against originals, including import undo, earlier send logs, all addresses and every sender. Even without erasures, after a temporary then permanent return on one message, verify the actual contact and every sender. In 0.4.72, `stopped: true` can be wrong. Keep affected or uncertain people paused. Never retry, switch channels, recreate someone, reset stops or assume consent.

## Plan and review the move

Set up the workspace and back it up. Prepare the screened files and manifest below. For an authorized online move follow the [owner’s key steps](agent-key.md). If **Mail me a link** appears on `/agents/keys`, stop there. It fails before sending.

```sh
pnpm exec tsx scripts/move-csv.ts plan --origin URL --key-file FILE --manifest MANIFEST --receipt-file RECEIPT
```

Use private paths and a new receipt file. Review counts, exclusions, ownership and stops with the owner. Only after approval, use `apply` in place of `plan` with the same reviewed files and receipt. If the outcome is unclear, preserve the checkpoint and investigate. Never replay a move or restore an older copy.

## Check an earlier move

After a merge or erasure, [check Workflows and each deal’s Activity](../MIGRATION-RECOVERY.md#check-workflow-history) with one updated writer on the isolated current store. A read can change history. Keep old writers stopped and agents, timers, **Process due runs**, approvals, imports and retries paused. Check duplicate deals and missing work separately with the owner.

Reports from 0.4.68 or 0.4.69 can count one receipt twice. On 0.4.70, a receipt or refund could count on the wrong deal. [Verify each receipt, return and older grouped review with the issuer](../MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). Leave campaign credit open.

The CSV command covers Zoho CRM, [sheets and shared mail](sheet-move.md) and other CSV exports. [HubSpot](hubspot-move.md) and [Pipedrive](pipedrive-move.md) have separate guides.

Keep any receipt private. Compare `deals` by outcome and currency rate, `inCharge` by seller and **Do not contact** against the old CRM. A null seller means nobody owns that record.

## The manifest

[The CSV command](../scripts/move-csv.ts) reads paths relative to the manifest. This example uses Zoho CRM headers. They vary with the account and language.

Email history needs one row per email with `id,title,text,occurred_at,direction,contact_ids`. The title is the subject and direction is `sent` or `received`. IDs must match across files. Zoho’s API omits the `zcrm_` prefix used in CSVs.

```json
{
  "account": "Zoho CRM",
  "files": [
    {"kind": "company", "path": "Accounts.csv",
     "mapping": {"name": "Account Name", "domain": "Website", "owner": "Account Owner"},
     "customFields": ["Billing Country", "VAT Number"]},
    {"kind": "contact", "path": "Contacts.csv",
     "mapping": {"company_ids": "Account Name.id", "job_title": "Title", "dnc": "Email Opt Out"}},
    {"kind": "contact", "path": "Leads.csv",
     "mapping": {"company_name": "Company", "job_title": "Title", "dnc": "Email Opt Out", "owner": "Lead Owner"},
     "customFields": ["Lead Status"]},
    {"kind": "deal", "path": "Deals.csv",
     "mapping": {"title": "Deal Name", "company_ids": "Account Name.id", "contact_ids": "Contact Name.id", "close_date": "Closing Date", "currency_rate": "1 / Exchange Rate"},
     "customFields": ["Next Step", "Reason For Loss"], "dates": "day-first"},
    {"kind": "note", "path": "Notes.csv",
     "mapping": {"text": "Note Content", "occurred_at": "Created Time"}, "parent": "Parent ID.id"},
    {"kind": "task", "path": "Tasks.csv",
     "mapping": {"title": "Subject", "due_at": "Due Date", "text": "Description", "contact_ids": "Contact Name.id"}, "parent": "Related To.id"}
  ],
  "stages": {
    "Qualification": {"pipeline": "Sales pipeline", "stage": "Qualified"},
    "Closed Won": {"pipeline": "Sales pipeline", "stage": "Proposal", "outcome": "won"},
    "Closed Lost": {"pipeline": "Sales pipeline", "stage": "Proposal", "outcome": "lost"}
  },
  "owners": {"Ana Reis": "ana@example.com", "Former Seller": null},
  "rates": {"GBP": "1.1875"},
  "same": {"company": {"COPY_ID": "KEPT_ID"}, "contact": {"LEAD_ID": "CONTACT_ID"}}
}
```

| Line | Meaning |
| --- | --- |
| `account` | A name for the old CRM. Use the same name each time you import from it, so that Orbit recognises its records. |
| `files` | The kinds are `company`, `contact`, `deal`, `note`, `call`, `meeting`, `email`, `task` and `suppression`. Leads are contacts: Orbit has one kind of person. A lead’s company that is not in the company file is added, without a seller. Two files of one kind are joined, and a list longer than 1,000 rows or 2 MB is split again by the command, all in one review of up to 20 files. |
| `mapping` | Orbit’s field, then your column. Headers Orbit recognises need no line; `null` leaves one out. A wrong field or column name is refused with the names that exist. |
| `customFields` | Other columns to keep as fields on companies, contacts and deals. Write `{"Column": "Name in Orbit"}` instead of a list to rename them. The plan lists every filled column that stays behind. |
| `parent` | A column that names one record of any type, as notes and tasks often have. The command finds which file holds it. |
| `dates` | How this file writes dates such as `05/01/2027`: `day-first` or `month-first`. Old tools use the settings of the person who exports, so look at each file. A file without such dates needs no line. |
| `stages` | Each stage of the old CRM and the Orbit stage it goes to. Say `won` or `lost` as its `outcome` when its deals are closed. |
| `pipeline` | On the deal file: the column that names the pipeline, when two pipelines have a stage of the same name. `stages` then says `"Care plans / Proposal"`. |
| `owners` | Each seller as the files write them, and their Orbit email. `null` leaves their records unassigned. The files’ own name stays in the history. |
| `rates` | What one unit of another currency is worth in Orbit’s currency, for deals without a rate of their own. Where the old CRM kept a rate on each deal, map it to `currency_rate`, so that an old deal keeps the value it was sold at. Zoho’s exchange rate is the other way round (`1 EUR = 0.8421 GBP`): write the column as `1 / Exchange Rate`, and here 1 ÷ 0.8421 = `1.187507`. The plan names each deal whose own rate is 1, because that is often a rate nobody entered. Orbit never looks a rate up. Ask the owner which rates to use, and say in every total that it was made with them. |
| `same` | Companies or people entered twice: the copy, then the one to keep. This also joins a lead to the contact that person became. Everything that hangs on the copy goes to the kept one. The copy’s own fields are not merged. |
| `contactability` | `confirmed_contactable` only when the owner confirms that these people agreed to be emailed. Without it, everyone without a permission column is held as **Do not contact**. An opt-out always wins. |

An extra address saved as text in a note or custom field does not link a stop to the contact. A stop counted as `taken` can match nobody. [Check every address](../docs/AGENT-DOOR.md#carry-stops-between-the-companys-tools) in each sender and the relay. Keep uncertain addresses blocked.

## If the old tool still sends

Avoid overlapping sends. Stop sequences in the old tool and [check existing send logs](../docs/imports/MOVING.md#while-the-old-tool-still-sends). Preserve the original log and compare any new one before loading.

## Load a newer export

Screen corrections again before planning. Leave the source IDs and `account` alone. A different account can duplicate the whole move.

On an existing receipt, `differentInOrbit` lists differences, `goneFromTheFiles` lists missing rows and `otherImport` warns of IDs already used under another name. A missing row does not remove a record. Check `stoppedInOrbit` against independent stop evidence with the owner. A missing opt-out never gives permission.

## What stays behind

Attachments, email templates, workflows, reports, products, quotes and invoices do not come. Orbit does not send invoices or keep accounts, so keep the tool that does. A deal without an amount comes, counts as 0 in every total, and is listed in the plan so that someone can price it. A person whose email address is not a valid one stays behind until it is corrected or emptied in the file. A note’s title has no place of its own; the plan lists it as left behind. A cancelled task stays behind, because nobody has to do it. A row that depends on a rejected row stays behind with it, and the plan says which one to settle first. Keep the old CRM readable at least until the owner has compared the numbers.
