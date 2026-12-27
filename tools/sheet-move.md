# Move a sheet and a mail folder into Orbit

> [!WARNING]
> **[Orbit 0.4.70 and 0.4.71](../RELEASE.md) — Do not load or reload customer lists. Keep sending off. Preserve every stop.** Skip lead lists, unsubscribe files, send logs, previews, corrected data, automatic pulls and rehearsals with customer data, even if the app offers them. A new source ID can bring back an erased person whose address is still blocked.

Do not make a key for a move. [Stop existing move keys](agent-key.md#the-owners-steps) and keep **Records coming in** off on Agents where available. Leave existing loads and checkpoints alone. Preserve original refusals and bounces privately at their source. Report gaps to the owner without retries or stop exchanges. Do not resume, undo, replay or restore an older copy.

## Check an earlier move

After a merge or erasure, [check Workflows and each deal’s Activity](../MIGRATION-RECOVERY.md#check-workflow-history) with one updated writer on the isolated current store. A read can change history. Keep old writers stopped and agents, timers, **Process due runs**, approvals, imports and retries paused. Check duplicate deals and missing work separately with the owner.

Reports from 0.4.68 or 0.4.69 can count one receipt twice. On 0.4.70, a receipt or refund could count on the wrong deal. [Verify each receipt, return and older grouped review with the issuer](../MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). Leave campaign credit open.

Leave the spreadsheet and mailbox in place. Do not export a folder for the [CSV command](csv-move.md), run `plan` or `apply`, or connect the mailbox. Check existing receipts privately with the owner for missing amounts, unassigned work and people marked **Do not contact**.

## The folder

**For a future move only, after the hold is lifted.** A CSV holds one sheet tab. The XLSX identifies merged cells. A shared mail folder can come from an `.mbox` file.

The [CSV manifest](csv-move.md#the-manifest) in `manifest.json` says which file holds what, which Orbit stage each stage word becomes, and whose work it is. With the column names below, only the day a deal began needs a mapping:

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

Each row needs a stable ID. A row number can change when a sheet is sorted.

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

**For future file preparation only.** Leave customer files alone now.

- **One company, several spellings.** Give all of them one row in `companies.csv`. The same website domain or address shows it. Keep the other spellings in a column of their own.
- **Merged cells.** An empty company or contact cell under a filled one usually belongs to the row above. The XLSX says which cells are merged.
- **Dates.** Write `YYYY-MM-DD`. Find a day above 12 in the same column before you decide which number is the day. Orbit refuses a date such as 03/04/2026, which reads two ways.
- **Outcome.** `status` is `open`, `won` or `lost`. For a won or lost deal, `close_date` is the day it was decided. A row whose ending nobody knows is not lost: ask, or bring it as open and tell the owner how many there are.
- **Amounts.** One plain number for each deal, all counted the same way: turn “95 a month” into the year’s amount if the others are for a year, and tell the owner. Leave an unknown amount empty.
- **People without an email address.** They come in with an ID and a phone number. Orbit cannot write to them.
- **People who asked to be left alone.** Look for them in the notes and in the mail as well as in the sheet, and put them in `stops.csv`. Keep the original evidence of each refusal.
- **Who may be written to.** Everyone comes in as Do not contact unless the `permission` cell says `subscribed`. Fill it only for people the owner says agreed to hear from the company. An open quote is not that by itself; ask the owner.

An extra address saved as text in a note or custom field does not link a stop to the contact. A stop counted as `taken` can match nobody. [Check every address](../docs/AGENT-DOOR.md#carry-stops-between-the-companys-tools) in each sender and the relay. Keep uncertain addresses blocked.

## When somebody typed into the old sheet since

**Do not load a newer sheet or mail folder.** Leave the original IDs and files alone. A changed row can refer to an erased person. Keep uncertain records out of use.

## What does not come

Colours, comments, formulas, other tabs, attachments and the sheet’s edit history stay in the old files. Bills stay in the company’s books. Imported mail can show earlier contact. A missing message gives no permission to send. Keep both senders off.
