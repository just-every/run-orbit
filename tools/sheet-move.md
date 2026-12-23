# Move a sheet and a mail folder into Orbit

For a company that sells from a spreadsheet, a shared mail folder, or both, with no CRM export. An agent on the owner’s computer reads the old files, writes a small folder of CSV files, plans, shows the owner the totals, and applies. It uses the installation owner’s session and calls Orbit only. The old sheet and mailbox are never touched.

1. Finish Orbit setup with the business name, time zone, currency and pipeline stages.
2. Copy the old files: the sheet as CSV and as XLSX (**File › Download**), and the mail folder or label as `.mbox`. A CSV holds one tab, and only the first cell of a merged range has its text.
3. Write the folder below. Ask the owner what a mark or an odd column means. Do not guess it.
4. Run `plan`. Hold its totals against the old sheet: how many rows, how many won and for how much, how many lost, how many open. Settle what stays behind, and plan again.
5. Show the owner the totals, what stays behind, and who will never be written to. Run `apply` after their yes. It takes a few minutes; if it stops, run the same `apply` again.

```sh
pnpm exec tsx scripts/move-sheet.ts plan \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --folder /private/path/move --receipt-file /private/path/move-receipt.json
```

Run it with `apply` and then, if the company goes back, with `undo` and the same options. `undo` removes what the move added; a record somebody changed in Orbit since then stays and is listed. On a hosted installation use `--session-file` with the owner’s session cookie in an owner-only file instead of the development key.

## The folder

`move.json` names the source, says which Orbit stage each stage word becomes, and whose work it is:

```json
{"source":"Our sales sheet","stages":{"Quoted":{"pipeline":"Sales","stage":"Quoted"}},"owners":{"Dele":"dele@example.com","Kim":null}}
```

Use the same `source` for a later run: it updates the first one. Only `contacts.csv` has to be there. An ID is any text that stays the same, such as the row number in the sheet.

| File | Columns |
| --- | --- |
| `companies.csv` | `id`, `name`, `domain`, `owner` |
| `contacts.csv` | `id`, `name`, `email`, `phone`, `job_title`, `company_ids`, `owner`, `permission`, `dnc` |
| `deals.csv` | `id`, `title`, `company_ids`, `contact_ids`, `stage`, `status`, `amount`, `close_date`, `created`, `owner` |
| `emails.csv` | `id`, `title` (the subject), `text`, `occurred_at`, `direction` (`sent` or `received`), `contact_ids`, `company_ids`, `deal_ids` |
| `notes.csv` | `id`, `text`, `occurred_at`, `contact_ids`, `company_ids`, `deal_ids` |
| `tasks.csv` | `id`, `title`, `text`, `due_at`, `contact_ids`, `company_ids`, `deal_ids`, `owner` |
| `stops.csv` | `email` of everyone who asked not to be written to |

`owner` is a name or mark from `owners` in `move.json`. That person must already be on the Orbit team; `null` leaves the work without an owner.

Times are the company’s own clock unless they carry an offset. Give a task a time of day.

Any other column of companies, contacts and deals becomes a custom field with its own name.

## What a hand-kept sheet hides

- **One company, several spellings.** Give all of them one row in `companies.csv`. The same website domain or address shows it. Keep the other spellings in a column of their own.
- **Merged cells.** An empty company or contact cell under a filled one usually belongs to the row above. The XLSX says which cells are merged.
- **Dates.** Write `YYYY-MM-DD`. Find a day above 12 in the same column before you decide which number is the day.
- **Outcome.** `status` is `open`, `won` or `lost`. For a won or lost deal, `close_date` is the day it was decided. A row whose ending nobody knows is not lost: ask, or bring it as open and tell the owner how many there are.
- **Amounts.** One plain number for each deal, all counted the same way: turn “95 a month” into the year’s amount if the others are for a year, and tell the owner. Leave an unknown amount empty.
- **People without an email address.** They come in with an ID and a phone number. Orbit cannot write to them.
- **People who asked to be left alone.** Look for them in the notes and in the mail as well as in the sheet, and put them in `stops.csv`. This stop wins over everything else.
- **Who may be written to.** Everyone comes in as Do not contact unless the `permission` cell says `subscribed`. Fill it only for people the owner says agreed to hear from the company. An open quote is not that by itself; ask the owner.

## What does not come

Colours, comments, formulas, other tabs, attachments and the sheet’s edit history stay in the old files. Bills and payments stay in the company’s books. Someone with imported mail is not a new contact, so Orbit does not send them a first email; [who may be written to](../docs/AGENT-DOOR.md#who-may-be-written-to) has the rest. Keep the old sheet readable for a month, and agree with the owner on the day after which nobody types into it. If the company goes back later, [take the records out](take-out.md) as files.
