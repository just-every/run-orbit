# Move any CRM into Orbit from its CSV files

For an agent moving a company from Zoho CRM or any other CRM that exports CSV. HubSpot has [its own command](hubspot-move.md). For a sheet kept by hand or a shared mail folder, start with [its guide](sheet-move.md): it uses this command too, and so do the files that [take everything out of Orbit](leave-orbit.md) writes. This command sends the exported files as they are to the import review in Settings › Data, together with a manifest that says what each column means. It works with a key of the agent’s own. Nothing is written before `apply`, and it sends no messages.

1. Finish Orbit’s setup: business name, time zone, currency and pipeline stages. Set the time zone the old CRM wrote its times in. Ask the owner to add each seller in **Settings › Team**. Back up Orbit.
   Orbit counts in one currency, and its forecast page needs US dollars. Each deal of the old CRM goes to a stage you have in Orbit; a won or lost deal keeps its stage and is closed by its `outcome`, so no closing stage is needed.
2. Export companies, contacts, leads, deals, notes and tasks with their record IDs. Keep these files as they are, and work on a copy: where the plan asks for a correction, such as a broken email address, make it there. History that comes only from an API, such as emails, needs a CSV of its own with one row per email and the columns `id,title,text,occurred_at,direction,contact_ids`: `title` is the subject, `direction` is `sent` or `received`. IDs must be written as in the other files; Zoho’s API leaves out the `zcrm_` that its CSV files have.
3. Write the manifest. Run `plan`: it prints the counts, the deals and their money for each outcome (`deals`), the companies that only a lead or contact names, how many people are held as **Do not contact**, each rate used with its number of deals, who is put in charge for each name in the files (`inCharge`; null is nobody), and each reason once. The receipt file lists every row. Change the manifest and plan again with a new receipt path until only what the owner accepts stays behind.
4. Show the owner the counts, the money, what does not come, the rates and who may be emailed. After their yes, run `apply` with the same manifest and receipt. If it stops, run `apply` again: it goes on from its saved checkpoint and repeats nothing.
5. Compare the open deals, the closed deals and the people marked **Do not contact** with the old CRM. To take the import back, run `undo` with the same receipt after the owner’s yes, or use **Settings › Data**. Orbit keeps what somebody changed since, and what hangs on it; `undo` prints each of those with its reason. Deals that only Orbit’s own timer moved to **Now** go too. To start again from nothing on a rehearsal copy, use `rer reset`.

```sh
pnpm exec tsx scripts/move-csv.ts plan \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/review-1.json
pnpm exec tsx scripts/move-csv.ts apply \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/review-1.json
pnpm exec tsx scripts/move-csv.ts undo \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --receipt-file /private/path/review-1.json
```

For an Orbit that is online, give its address as `--origin` and `--key-file /private/path/orbit-key` in place of `--dev-key-file`. [Let an agent bring your records in](agent-key.md) says how the owner makes that key, what it allows, and how it ends. Where the company’s rules ask for a yes, the command stops and says where the owner gives it; then run the same command again. Keep the receipt private.

## The manifest

File paths are relative to the manifest. This one fits the headers of a Zoho CRM export. Check them against your own files: they follow the language and the fields of the account.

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

## If the old tool still sends

A mail sequence in the old tool can go on after the move. Before the first email from Orbit, load what it sent and say until which day it sends: [While the old tool still sends](../docs/imports/MOVING.md#while-the-old-tool-still-sends).

## Load a newer export

People often keep typing in the old CRM for a while. Export again, keep the same `account`, and run `plan` and `apply` with a new receipt path. New rows come in, and rows that did not change stay as they are: the plan counts them as carried and notes that they are already in Orbit, and `apply` writes only what is new.

- **A row that changed, or whose record somebody changed in Orbit, is never taken over.** The plan lists it under `differentInOrbit` with its name, the field, what Orbit holds and what the file says, and counts it as `different`, not as `carried`. The other rows still come. Go through the list with the owner, and where the file is right, change the record in Orbit with `orbit.records.update`. A deal that was won or lost in the meantime is then closed with `orbit.opp.lifecycle`, its closing day as `closed_on` and the reason, which the old CRM may not hold: ask for it.
- **A new opt-out always counts.** It stops the person by the address in the file and by the record their row brought, even when the address was corrected on one side. `stoppedInOrbit` names who is marked **Do not contact** by this import. An opt-out that is gone from the file lifts nothing.
- **A row that is gone from the export** is counted under `goneFromTheFiles`, and its record stays in Orbit.
- **Another `account` name brings everything a second time.** The plan warns under `otherImport` when the record IDs were already imported under another name.

`undo` with the second receipt takes back only what the second import added. **The stops it brought stay**: everybody in `stoppedInOrbit` is still **Do not contact**, because a no does not end when a file is taken back.

## What stays behind

Attachments, email templates, workflows, reports, products, quotes and invoices do not come. Orbit does not send invoices or keep accounts, so keep the tool that does. A deal without an amount comes, counts as 0 in every total, and is listed in the plan so that someone can price it. A person whose email address is not a valid one stays behind until it is corrected or emptied in the file. A note’s title has no place of its own; the plan lists it as left behind. A cancelled task stays behind, because nobody has to do it. A row that depends on a rejected row stays behind with it, and the plan says which one to settle first. Keep the old CRM readable at least until the owner has compared the numbers. If it stays in use beside Orbit, agree which people each of the two writes to, so that nobody is written to by both, and [carry every stop](../docs/AGENT-DOOR.md#carry-stops-between-the-companys-tools) from each to the other.
