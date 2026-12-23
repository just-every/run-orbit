# Move any CRM into Orbit from its CSV files

For an agent moving a company from Zoho CRM, a spreadsheet or any other CRM that exports CSV. HubSpot has [its own command](hubspot-move.md). This command sends the exported files as they are to the import review in Settings › Data, together with a manifest that says what each column means. It works with the installation owner’s session. Nothing is written before `apply`, and it sends no messages.

1. Finish Orbit’s setup: business name, time zone, currency and pipeline stages. Set the time zone the old CRM wrote its times in. Ask the owner to add each seller in **Settings › Team**. Back up Orbit.
2. Export companies, contacts, deals, notes and tasks with their record IDs. Leave the files as they are. History that comes only from an API, such as emails, needs a CSV of its own with one row per email.
3. Write the manifest. Run `plan`: it prints the counts and each reason once, and the receipt file lists every row. Change the manifest and plan again with a new receipt path until only what the owner accepts stays behind.
4. Show the owner the counts, what does not come, the rates and who may be emailed. After their yes, run `apply` with the same manifest and receipt. If it stops, run `apply` again: it goes on from its saved checkpoint and repeats nothing.
5. Compare the open deals, the closed deals and the people marked **Do not contact** with the old CRM. The import can be undone in **Settings › Data**.

```sh
pnpm exec tsx scripts/move-csv.ts plan \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/review-1.json
pnpm exec tsx scripts/move-csv.ts apply \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/review-1.json
```

On an installation that is not local, use `--session-file` with the owner’s current session cookie in a private file (mode 0600). Keep the receipt private.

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
    {"kind": "deal", "path": "Deals.csv",
     "mapping": {"title": "Deal Name", "company_ids": "Account Name.id", "contact_ids": "Contact Name.id", "close_date": "Closing Date"},
     "customFields": ["Next Step", "Reason For Loss"]},
    {"kind": "note", "path": "Notes.csv",
     "mapping": {"text": "Note Content", "occurred_at": "Created Time"}, "parent": "Parent ID.id"},
    {"kind": "task", "path": "Tasks.csv",
     "mapping": {"title": "Subject", "due_at": "Due Date", "text": "Description", "contact_ids": "Contact Name.id"}, "parent": "Related To.id"}
  ],
  "stages": {
    "Qualification": {"pipeline": "Sales", "stage": "Qualified"},
    "Closed Won": {"pipeline": "Sales", "stage": "Won", "outcome": "won"},
    "Closed Lost": {"pipeline": "Sales", "stage": "Lost", "outcome": "lost"}
  },
  "owners": {"Ana Reis": "ana@example.com", "Former Seller": null},
  "rates": {"GBP": "1.1875"},
  "same": {"company": {"COPY_ID": "KEPT_ID"}}
}
```

| Line | Meaning |
| --- | --- |
| `account` | A name for the old CRM. Use the same name each time you import from it, so that Orbit recognises its records. |
| `files` | At most one file for each kind: `company`, `contact`, `deal`, `note`, `call`, `meeting`, `email`, `task`, `suppression`. Each holds up to 1,000 rows and 2 MB. |
| `mapping` | Orbit’s field, then your column. Headers Orbit recognises need no line; `null` leaves one out. A wrong field or column name is refused with the names that exist. |
| `customFields` | Other columns to keep as fields on companies, contacts and deals. The plan lists every filled column that stays behind. |
| `parent` | A column that names one record of any type, as notes and tasks often have. The command finds which file holds it. |
| `stages` | Each stage of the old CRM and the Orbit stage it goes to. Say `won` or `lost` as its `outcome` when its deals are closed. |
| `owners` | Each seller as the files write them, and their Orbit email. `null` leaves their records unassigned. The files’ own name stays in the history. |
| `rates` | What one unit of another currency is worth in Orbit’s currency. Orbit never looks one up. Ask the owner which rates to use, and say in every total that it was made with them. |
| `same` | Companies or contacts entered twice: the copy, then the one to keep. Everything that hangs on the copy goes to the kept one. The copy’s own fields are not merged. |
| `contactability` | `confirmed_contactable` only when the owner confirms that these people agreed to be emailed. Without it, everyone without a permission column is held as **Do not contact**. An opt-out always wins. |

**Leads** and contacts are both people in Orbit. Import leads as `contact` with a second manifest that has the same `account`, and map their company column to `company_name`.

## What stays behind

Attachments, email templates, workflows, reports, products, quotes and invoices do not come. Orbit does not send invoices or record payments, so keep the tool that does. A deal without an amount comes, counts as 0 in every total, and is listed in the plan so that someone can price it. A row that depends on a rejected row stays behind with it, and the plan says which one to settle first. Keep the old CRM readable until the owner has compared the numbers.
