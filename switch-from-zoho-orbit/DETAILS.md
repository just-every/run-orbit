# From Zoho CRM to Orbit: one invented company, one month

Not for merge. This is the record of a trial, kept beside the cures it led to. People, firms, letters and amounts are invented.

Olival Kitchenware, a small exporter in Porto, left Zoho CRM for Orbit 0.4.61 on 29 January 2027 and ran February on it. A fresh helper agent did the work from the public pages. One person played the owner, the staff and the customers. The mail service, the bank and the clock were stand-ins at the edge of the network; Orbit itself was not changed for the trial.

**Outcome.** The company got to money in the bank: EUR 35,127.10 net for four deals won. In the move one junk lead stayed behind, as agreed with the owner. Nothing was doubled. No letter, answer, invoice or payment was lost. `TABLE-AND-COUNT.md` has the figures.

## What could be read, and what was assumed

Zoho's own help pages were refused by the network of the trial machine. Only excerpts in search results could be read.

- **Seen in excerpts:** an export holds up to 200,000 records; its link works for 7 days; the notes export holds 3,000 and names only the parent's ID; the data backup leaves out tasks, calls, meetings and emails; attachments come separately; the free edition pays for a backup; only an administrator can export; each record has its own exchange rate; the names of the standard stages; a record ID column.
- **Assumed:** the exact headers, the `zcrm_` in front of IDs, the `.id` columns, how dates and check boxes are written, the direction of the exchange rate, and the shape of the task and email files.

Nobody loaded files into a real Zoho account, in either direction.

## The move, as it is now

1. An administrator exports accounts, contacts, leads, deals, notes and tasks from Zoho with their record IDs. Emails need a file made from Zoho's API.
2. The agent installs Orbit and sets name, time zone, currency and stages. The owner adds each seller in Settings › Team.
3. The agent writes one manifest that says what each column means (`tools/csv-move.md`).
4. `plan` prints the counts, what stays behind and why, who may not be emailed, and the rates.
5. The owner answers: who takes over former sellers' deals, which doubles to join, which rates to use, who agreed to be emailed.
6. `apply` brings everything in. If it stops, it goes on where it was.
7. The agent compares open deals, closed deals and people who said no with the old files.
8. The owner keeps Zoho readable until the figures agree, then cancels.

**Minutes.** A fresh agent took about 5 minutes from reading the page to a compared move, twice, with the files already exported; bringing in the records took 6 to 8 seconds of that. The first helper, before the cures, also rehearsed the move and wrote its own scripts for it; its minutes were not measured apart from the conversation. The owner's minutes were not measured: there were five questions to answer, the sellers to name, and one press for each letter.

**Only the owner can:** export from Zoho as administrator, add sellers, answer the questions in step 5, set up the mail sender, press the button on each letter, and cancel the old service.

**What does not come along:** the text of emails, attachments, templates, quotes, products, invoices, workflows, reports, expected revenue, and note titles.

## The way back

Six steps, in `tools/leave-orbit.md`: choose a day; mark first who may not be emailed; bring in what changed, matched by the old record IDs; enter tasks, emails and notes; point replies back to the mailbox; compare, then stop Orbit.

It was tried on 28 February, up to the files. What the company had made in Orbit by then: 5 deals decided, 16 letters and answers, 3 open tasks, and one person who had asked for no more email since the move. All of it was in the files. Not in them: the text of the 7 older emails, attachments, invoices. The first helper had to write 238 lines and read Orbit's database to do it. It is one command now.

## What stopped it, worst first

| Stop | Place | State | What an owner may still meet |
| --- | --- | --- | --- |
| A deals file in several currencies was refused | `src/core/features/imports/deal-currency.ts` | Mended: `8f4625d5`, `fce37c2d` | One currency for all totals; the owner chooses the rates |
| Won and lost deals lost their closing day, so past years looked like this month | `src/core/features/imports/planner.ts` | Mended: `84701f53` | |
| Sellers were dropped from deals and tasks | `src/core/features/imports/owners.ts` | Mended: `2472a979` | Sellers are matched by name only |
| No way for an agent to move from any CRM but HubSpot and Pipedrive | `scripts/move-csv.ts`, `tools/csv-move.md` | Mended: `997b879f`, `2cbeccac`, `a860ba6f` | Somebody must still write the manifest |
| No way out in files another program reads | `scripts/leave-csv.ts`, `tools/leave-orbit.md` | Mended: `b01a57e8`, `f907a6dd` | Not loaded into a real Zoho |
| People held back from email did not say why, so an opt-out looked like a missing answer | `src/core/shared/mail-stop.ts` | Mended: `85586b89` | Imports made before this keep "Not recorded." |
| Undo left deals behind that only Orbit's timer had moved | `src/core/features/imports/timer-moves.ts` | Mended: `8e63872c` | |
| Finished tasks came back open; times moved by the time zone | `src/core/features/imports/activity.ts` | Mended: `3b60b0f4` | |
| Won and lost stages of a CSV could not be told to the import | `src/core/features/imports/deal-stages.ts` | Mended: `ae0e3cbd` | |
| Web addresses instead of domains were refused | `src/core/features/imports/website.ts` | Mended: `e63877f3` | A path behind the domain is dropped |
| A lead who was already a contact came twice or was refused | `src/core/features/imports/planner.ts` | Mended: `920ff022` | |
| Only the first line of an imported note was shown | `src/core/features/operator/ui/record/timeline-entries.tsx` | Mended: `2d09c594` | |
| The revenue report did not say how other currencies count | `src/core/features/analytics/sales-definition.ts` | Mended: `37078e01` | |
| The plan showed the owner the stated rates and not those the deals count at, and left people without an address out of those held back | `src/core/features/imports/plan-totals.ts` | Mended: `4dc3106b` | |
| A person's description was dropped | `src/core/features/imports/contracts.ts` | Mended: `c84d8023` | |
| Small wording: an email's missing time was called a note's; two pages disagreed on where the answers file belongs | `src/core/features/imports/planner.ts`, `README.md` | Mended: `e9cff609`, `3aa35652` | |

## Found and not mended

| What | Where | Smallest cure |
| --- | --- | --- |
| Orbit has no record of what is billed and paid. The helper kept it in fields of its own on each deal | No table for it; only `orbit.refunds.record` and `orbit.proposals.record` | A payment event beside the refund event, on the same path. Needs a decision about what Orbit is |
| Forecasts need a US-dollar workspace | `src/core/features/forecast/repository.ts:46` | Forecast in the workspace currency |
| A deal without a price counts as 0 in totals | `value_cents` in the opportunity record | Show how many deals in a total have no price |
| A person with an invalid email address is refused whole | `src/core/features/imports/planner.ts` | Bring the person without the address, and say so |
| Bringing in an earlier file again after a second import stops with `NATIVE_EDIT_CONFLICT`. Nothing is lost | `src/modules/import-kit/d1/apply.ts:120`, shared code | Name the row and offer to go on without it |
| Imported open deals show as "stale" on NOW from the first day | `src/core/features/imports/planner.ts` | Count from the day of the move |
| A seller's notice about an import stays after the import is taken back, and names people and firms that are gone. An existing test, `tests/support/import-owners.ts`, expects this, so it was left alone | `src/core/features/imports/owner-notices.ts` | Decide whether undo should withdraw it; if so, delete the notices of that import when the undo ends |
| Junk left out on purpose is named in the plan and nowhere in the app | Import review | List it on the finished import |
| Someone with imported mail cannot be written to by the agent's own first letter; it goes as a draft for the owner | `orbit.prospects.contact` | Say so in the tool's answer, with the draft tool's name |
| The agent of one seller cannot answer on another seller's deal; the waiting list says only `can_answer: false` | `orbit.waiting.list` | Add the reason |
| An unsafe-cache error of the start command does not mention that the files belong to another user | `rer`, shared code | Name the owner of the files |
| `plan` repeats one line for each column that stays behind | `scripts/move-csv.ts` | One line with the names |
| No page gives an agent a command for pipeline stages or sellers; the helpers used the web interface's own calls | `tools/csv-move.md` | Document both calls |
| "In progress" on a task becomes "open"; the finishing time of an old task is lost | `src/core/features/imports/activity.ts` | Keep both in the record's import details |
| The day a record was made in the old system is lost; it shows the day of the move | `src/core/features/imports/planner.ts` | Map a "created" column, as the HubSpot import does for deals |
| The history file for going back holds one line for each seller the import set | `scripts/leave-files.ts` | Leave out lines whose source is an import |
| A note's title is not kept | Note mapping | Put it in front of the text |

## What was told to the owner that was not true

- The records were labelled "Zoho CRM (HubSpot export)". They never were in HubSpot. The helper said so and explained why.
- The all-time total counts one GBP 2,400 deal as EUR 2,400. The helper said so on the first day.
- A date without support in the files for going back: "Marta wants to wait (1 February)".

The weekly figures for sold, billed, paid and owed were right every time.

From 12 to 15 February the helper could not work in Orbit, and told the owner so. The cause was the trial's own stand-in for the paired Business account, not Orbit.

## What an agent can do now that it could not

Bring any CRM in from its CSV files, with sellers, closing days, stages, currencies, tasks and past emails; show the owner beforehand who will be held back from email and at which rates; take the import back with one command; take the whole company out again into files another program reads.

**Undo.** Each cure is a commit of its own. Later ones build on earlier ones in the same import files, so revert the newest first; reverting one from the middle was not tried. None needs a database migration. An import can be taken back with `undo`; records somebody changed since stay, with the reason.

## The helper's own way in

Orbit's agent door needs a permission signed by a paired Business account. The trial had none, so a small local stand-in signed it, for this computer only. The first import used the installation owner's local session, as the pages say.

## The repeats

Two more fresh helpers, who had seen neither the first one's work nor these notes, moved the same files on mended versions. All that could come came, and nothing was doubled.

| Helper | Version | Move, install to compare | Way out to files | Undo |
| --- | --- | --- | --- | --- |
| Second | `997b879f` | about 5.5 minutes | not tried | not tried |
| Third | `b01a57e8` | 5 minutes | half a minute | 11 seconds, 3 deals left behind |
| Third, again | `a860ba6f` | 13 minutes, 10 of them its own needless install | half a minute | 10 seconds, no record left behind |

The last round found four more small faults: a seller's notice outlived the undo, the plan named the wrong rates and too few people held back, and a person's description was dropped. The last three are mended in `4dc3106b` and `c84d8023`; the notice is not. Tests show the cures; no helper has repeated the move on them.

## Not tried

A real Zoho account, a real mail service, a hosted Orbit, more than 100 records, attachments, a second user on another computer, meetings and calls from Zoho, and a year's end. One company shows ways it can go, not a rate.
