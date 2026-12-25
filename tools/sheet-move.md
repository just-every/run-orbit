# Move a sheet and a mail folder into Orbit

For a company that sells from a spreadsheet, a shared mail folder, or both, with no CRM export. An agent on the owner’s computer reads the old files, writes a small folder of CSV files, and runs the [CSV move command](csv-move.md) on it: plan, show the owner the totals, apply. The old sheet and mailbox are never touched.

1. Finish Orbit setup with the business name, time zone, currency and pipeline stages.
2. Copy the old files: the sheet as CSV and as XLSX (**File › Download**), and the mail folder or label as `.mbox`. A CSV holds one tab, and only the first cell of a merged range has its text.
3. Write the folder below. Ask the owner what a mark or an odd column means. Do not guess it.
4. Run `plan`. Hold its `deals` against the old sheet: how many won and for how much, how many lost, how many open, and how many without an amount. Settle what stays behind, and plan again.
5. Show the owner the totals, what stays behind, who is put in charge (`inCharge`) and how many will not be written to. Run `apply` after their yes. If the company goes back, `undo` with the same receipt removes what the move added.

The commands and their options are in the [CSV move guide](csv-move.md).

## The folder

`manifest.json` says which file holds what, which Orbit stage each stage word becomes, and whose work it is. With the column names below, only the day a deal began needs a mapping:

```json
{
  "account": "Our sales sheet",
  "files": [
    {"kind": "suppression", "path": "stops.csv"},
    {"kind": "company", "path": "companies.csv", "customFields": ["Also written as"]},
    {"kind": "contact", "path": "contacts.csv"},
    {"kind": "deal", "path": "deals.csv", "mapping": {"created_at": "created_at"}, "customFields": ["Row in the sheet"]},
    {"kind": "email", "path": "emails.csv"},
    {"kind": "note", "path": "notes.csv"},
    {"kind": "task", "path": "tasks.csv"}
  ],
  "stages": {"Quoted": {"pipeline": "Sales pipeline", "stage": "Proposal"}},
  "owners": {"Dele": "dele@example.com", "Kim": null}
}
```

Name only the files you have. Use the same `account` for a later run: it updates the first one. An ID is any text that stays the same, such as the row number in the sheet.

| File | Columns |
| --- | --- |
| `companies.csv` | `id`, `name`, `domain`, `owner` |
| `contacts.csv` | `id`, `name`, `email`, `phone`, `job_title`, `company_ids`, `owner`, `permission`, `dnc` |
| `deals.csv` | `id`, `title`, `company_ids`, `contact_ids`, `stage`, `status`, `amount`, `currency`, `close_date`, `created_at`, `owner` |
| `emails.csv` | `id`, `title` (the subject), `text`, `occurred_at`, `direction` (`sent` or `received`), `contact_ids`, `company_ids`, `deal_ids` |
| `notes.csv` | `id`, `text`, `occurred_at`, `contact_ids`, `company_ids`, `deal_ids` |
| `tasks.csv` | `id`, `title`, `text`, `due_at`, `contact_ids`, `company_ids`, `deal_ids`, `owner` |
| `stops.csv` | `email` of everyone who asked not to be written to, and `reason` in a few words |

`owner` is a name or mark from `owners`. That person must already be on the Orbit team; `null` leaves the work without an owner. Times are the company’s own clock unless they carry an offset. Give a task a time of day. Name any other column you want to keep in `customFields`.

## What a hand-kept sheet hides

- **One company, several spellings.** Give all of them one row in `companies.csv`. The same website domain or address shows it. Keep the other spellings in a column of their own.
- **Merged cells.** An empty company or contact cell under a filled one usually belongs to the row above. The XLSX says which cells are merged.
- **Dates.** Write `YYYY-MM-DD`. Find a day above 12 in the same column before you decide which number is the day. Orbit refuses a date such as 03/04/2026, which reads two ways.
- **Outcome.** `status` is `open`, `won` or `lost`. For a won or lost deal, `close_date` is the day it was decided. A row whose ending nobody knows is not lost: ask, or bring it as open and tell the owner how many there are.
- **Amounts.** One plain number for each deal, all counted the same way: turn “95 a month” into the year’s amount if the others are for a year, and tell the owner. Leave an unknown amount empty.
- **People without an email address.** They come in with an ID and a phone number. Orbit cannot write to them.
- **People who asked to be left alone.** Look for them in the notes and in the mail as well as in the sheet, and put them in `stops.csv`. This stop wins over everything else.
- **Who may be written to.** Everyone comes in as Do not contact unless the `permission` cell says `subscribed`. Fill it only for people the owner says agreed to hear from the company. An open quote is not that by itself; ask the owner.

## When somebody typed into the old sheet since

Give every row the ID it had in the first folder, and new rows new ones. Then [load the newer export](csv-move.md#load-a-newer-export) under the same `account`: new rows come in, and a row that is different in Orbit is named and left as it is.

## What does not come

Colours, comments, formulas, other tabs, attachments and the sheet’s edit history stay in the old files. Bills stay in the company’s books. Someone with imported mail is not a new contact, so Orbit does not send them a first email; [who may be written to](../docs/AGENT-DOOR.md#who-may-be-written-to) has the rest. Keep the old sheet readable for at least a month, and agree with the owner on the day after which nobody types into it. If the sheet stays in use beside Orbit, agree instead which deals are kept in which, and that nobody gets letters from both Orbit and the old mailbox. If the company goes back later, [take the records out](leave-orbit.md) as files.
