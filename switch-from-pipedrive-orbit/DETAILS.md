# A small company leaves Pipedrive for Orbit

One invented company, once. It shows ways this can go, not a rate.

Quietform Interiors: five people, office acoustics, 1,200 people, 430 organizations, 95 open deals with room size and budget as custom fields, activities planned for six weeks, two sellers. Its records were written first, in the shape of Pipedrive's CSV export, with the usual gaps: doubles, missing prices, two deals in pounds, work without a time, a colleague who left, people who must not be mailed. A helper that knew only the company, the files and the public repository did the work. The clock was moved from 23 December 2026 to 20 January 2027.

What was a stand-in: Pipedrive (files only, its address answered requests), the mail service, the bank (the owner's word) and the page that gives an assistant its access. Everything else was the real installation, run locally.

## What could be read, and what was assumed

Pipedrive's support and developer pages were not reachable. Read instead: the public npm package `pipedrive` 43.0.2 (types of the API) and search summaries of the help pages.

Assumed: the exact column headers ("Deal - Title"); one CSV for each record type; times in the CSV in the user's own zone and in the API in UTC; no emails or files in the export; ID columns that can be added. Prices are second-hand (2026: about $14 to $79 per seat a month, paid yearly; $24 to $99 paid monthly).

## The move, in steps

1. Install Orbit, name the business, set the time zone and the currency most deals are in.
2. Add everybody who sells or visits, and the same pipelines and stages.
3. In Pipedrive, export organizations, people, deals, activities, notes and leads one at a time, with the ID columns.
4. Write one short manifest: stages, who takes over whose work, which column means "do not mail".
5. `plan`: Orbit checks every row and changes nothing. The owner reads one page.
6. Rehearse on a second copy: `apply`, look, `undo`.
7. At the agreed hour stop typing in Pipedrive, export again, `plan`, `apply`.
8. Each seller compares the next two weeks in both. Keep Pipedrive to look things up.

| Minutes | First helper (first version) | First helper, real move | Second helper (this branch) |
|---|---|---|---|
| Install and start | not measured apart | already done | 1.5 |
| Prepare | 22 of work in all | 10 with checks | 2 |
| Import | about 50, for two parts | 3 | 1.5 |
| Undo | could not finish | not needed | 3 |
| All | 60 and not done | 13 | 9 |

The owner's own minutes were not measured. The owner answered six questions, pressed approve twice and removed one colleague.

## What does not come along

- Emails, files, products, automations, web forms, calendar links and reports. The export has none of them.
- Planned work that names no person, organization or deal: 3 of 73 here. They are listed by name, not lost silently.
- A second currency. The two pound deals came with £21,000 and £53,600 in a text field and count as 0.
- A price that is not there: comes as 0 with "No value" in a field.
- The differing details of a double that is joined. The plan now names them.
- Permission to mail: only people marked Subscribed may be mailed by Orbit (180 of 1,182 here).
- Reports, dashboards and goals themselves. The numbers do come: won and lost deals keep their day, so Orbit's own reports count the months before the move (checked for July to December 2026).

## What only the owner can do

Say yes to the plan. Decide who takes over a former colleague's work, which doubles are one, and what happens to other currencies. Add and remove colleagues. Connect the mail sender. Approve a mail when policy asks for it. Reopen a closed deal.

## The way back

1. Decide the day and stop typing in Orbit.
2. Export what people did since the move. `undo` writes nothing back to Pipedrive.
3. Run `undo` with the receipt of the move. It takes the parts out, the last one first (3 minutes here).
4. Read what it lists as staying: records somebody worked on since.
5. Go on in Pipedrive, and type in what is new since the move.
6. Delete the Orbit installation. The imported files and the import log stay in it until then.

**What the company would lose by going back on 20 January**, answered by the helper from the records: nothing that is not in the files, but it must be typed again: four won deals (€84,250) and two lost ones, a new price, two visits, one new customer, all payment notes and to-dos, one "no more mail", and the handover from two sellers to one. Orbit's first screen and the assistant's access end.

**The way out was tried once**, without stopping Orbit: 423 organizations, 1,183 people, 467 deals, 14 leads, 1,216 activities (67 still to do), 715 notes, the addresses nobody may mail, the two mails sent, the team, the stages and a list of everything changed since the move, as CSV files with the old service's column names. The helper compared 42,150 values with the old export and found nothing missing. Orbit's own Pipedrive reader read the files back with no refusals. They were not loaded into another service.

What is missing here: Orbit has no command and no guide for this. `rer export` writes one archive that only Orbit reads, and stops the service to do it. The helper wrote three scripts, and needed a safety copy of the store for what the assistant's access does not show: who wrote an imported note, the old service's number, and the owner of a person or organization. Smallest cure: an `export` mode beside `scripts/move-pipedrive.ts` that writes the same six files.

## The stops, worst first

| What happened | Where | Now |
|---|---|---|
| The general import takes 1,000 rows and has no kind for planned work. 1,200 people with their visits took an hour of parts by hand, and planned visits had no way in | `scripts/`, `src/core/features/imports` | Mended: 9e1d2b4d, one command for the whole export |
| A second file refused records an earlier file had brought | `src/core/features/imports` | Mended: 95c9038d |
| Deals and tasks came in on nobody | same | Mended: 835faba1, 7dde97d5 |
| Won and lost deals came in as open, or on the day of the import | same | Mended: 99ee9095 |
| Local times in the export were read as UTC, and the tasks showed UTC. Notes came with HTML tags | same | Mended: c5841b2e, 631d4c11 |
| Ten rows at a step, and every step reads the whole plan: 50 minutes for two parts | `imports/repository.ts` | Mended: ad9f7dc7, now 90 seconds for the whole company |
| A long import could not be undone, because undo asked the database once for each record | `imports/undo*.ts` | Mended: 7c47aae3 |
| An import with a saved plan between about 1.6 and 4 MB goes in and cannot come out: `IMPORT_D1_TRANSPORT_LIMIT` | `src/modules/import-kit/d1/plans.ts:120` and `read-fence.ts:61` | Worked round for this move in eb27b42f (smaller parts). **The shared code still has it**: a HubSpot or plain CSV import of that size is affected. Smallest cure: pack at 950,000 bytes instead of `PACKED_JSON_BYTES`; tried on a copy, undo then works |
| Undo kept 12 deals nobody had touched, with their people and companies, because the timer had marked them | `imports/undo-timer-marks.ts` | Mended: 826c5b61 |
| The first screen called 63 of 99 deals stale while their history was still coming in, and kept calling them stale after a visit | `outreach/timing-repository.ts`, `stale-end.ts` | Mended: faf35f7e, b84d9314 |
| The cure above let a handover count as contact: 41 quiet deals left the first screen when a seller left. The helper found it | same | Mended: 089a8ada, 1db91f26 |
| A deal closed on the day it was typed in, not on the day of the yes or no | `agent-door/deal-outcome.ts` | Mended: 61ac2d89, `closed_on` |
| Joining doubles dropped the copy's own address or phone number without a word | `scripts/pipedrive-tables.ts` | Mended: aa4802b5, it is now named in the plan |
| A planned visit on a deal did not say whom to visit | `scripts/pipedrive-activities.ts` | Mended: 4f9ccb9f |
| Going back took a script of your own | `scripts/pipedrive-undo.ts` | Mended: 43dfbea0 |
| Nothing said that the free Cloudflare plan is too small for this move, or pointed an agent at the Pipedrive guide | README, `agent-door/start.ts` | Mended: 7fdc817c, 56272bf4 |

## What a real owner would still stumble over

- **No payments in Orbit.** Only refunds have a record (`orbit.refunds.record`). What came in and what is owed lived in to-dos and their notes. The helper added it up right four times, by hand. Smallest cure: a payment record beside the refund record, with its own reference; it needs a migration.
- **The first screen is nearly everything.** After the cures it rightly shows 104 of 106 open deals and leads as quiet, because planned work does not count as something happening. Smallest cure: do not call a deal stale while a task on it is still to come (`outreach/timing-repository.ts`, the last condition of the first query). Left alone: it changes the meaning of the rule for everybody.
- **"Awaiting response" stays after the visit took place.** Only a reply clears it (`outreach/timing-repository.ts`).
- **"Do not call" stops mail, not calls.** Four planned calls and visits were with such people. The note is on the record only.
- **The owner is called "Owner".** The name can only be given in the first-run form (`setup/repository.ts:54`).
- **Leads count as open deals** in every total: 109 instead of 95. The helper subtracted them each time.
- **The connected Pipedrive import** (with a token) takes 1,000 rows, 2 MB and US dollars only. The export command has no such limits.
- **Forecasts are in US dollars only.**
- **After an undo, names stay behind** in the import's own files and in the notices to the sellers about records they were given.
- **Nothing in the public guides says what to do when a colleague leaves.** Removing somebody is the owner's own work in Settings › Team and hands everything over well.
- **The local sign-in page** lets anybody at the computer in under any name, and shows two test people beside the real ones.
- **A plain note needs a to-do or a call around it.** An assistant has no tool for it, and every to-do needs a day.
- `docs/imports/MOVING.md` and the guide in the app do not say the same about how many rows fit.

## Where Pipedrive is better

- A phone app, and planned visits in everybody's own calendar. In Orbit they stand in Tasks, which has a calendar view, but moved visits do not reach a phone.
- Prices in more than one currency, added up at the day's rate.
- Mail of the whole team beside the deal, both ways, without setting anything up.
- Somebody else runs it, makes the backups and answers the telephone.
- Forecasts in any currency and ready connections to bookkeeping.

Stay with Pipedrive if the day depends on a shared calendar on the phone, if you sell in several currencies, or if nobody, person or agent, will look after an installation. For a company like this one, with one currency, quotes in Word, its own bookkeeping and an agent that does the typing, the move works.

## What the owner was told that was not true

Every weekly total matched the table. Around the totals:

- 23 December: "Orbit's monthly reports do not count" the old won and lost deals. True of the version it had tried, no longer true of the one the company moved to, and never put right.
- 23 December: "wait until January", while a move the same day took 13 minutes. A careful guess, not an error.
- 30 December: the helper's count of deals that were wrongly called stale (14) was too low; 63 had been judged before their history arrived.
- 23 December: "12 people have no usable mail address". 64 have none, 52 of them simply empty.
- 30 December: "still to come €11,040" left out Meent's €9,250, a November order. The helper said the figure was for Brightline only and that Orbit keeps no payments, but an old note in Orbit named the second part.
- 13 January: "nothing new this week" in money, though Veldhuis had paid €12,800 on the Friday. The total was right.
- 6 January: quiet deals return "around 19 January"; corrected to the 20th on 11 January, and then mended.
- 19 and 20 January: Lindehof counted in the wrong week. The helper said so itself, both times.

## What an agent can now do that it could not

Bring a whole Pipedrive export in with one plan the owner can read. Put planned visits on the right person at the right hour. Bring won and lost deals as won and lost. Take all of it out again with one command. Close a deal on the day the customer decided.

## Undoing these changes

Each cure is a commit of its own, without a migration, and can be reverted alone, with these ties: 089a8ada and 1db91f26 need b84d9314; 43dfbea0 needs 9e1d2b4d; 826c5b61 stands alone; eb27b42f, aa4802b5 and 4f9ccb9f need 9e1d2b4d; 835faba1 and 7dde97d5 belong together. Records brought in before a revert stay as they are.

## Not tried

- A real Pipedrive account, its real export and its real API. The column names are the first thing to check.
- A hosted installation on Cloudflare. All times are from one local computer.
- Real delivery of mail, and replies from customers. No customer wrote back in this month.
- Real card or bank connections. Payments are the owner's word.
- Several people working in Orbit at the same moment.
- A company with tens of thousands of people.
