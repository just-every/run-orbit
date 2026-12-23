# From a sheet and a mail label to Orbit: one company's month

Not for merge. Everything here is invented: the company, its customers, the letters and the money. Addresses are at example.com. The Google side, the mail provider, the bills and the bank were stand-ins. This is one company. It shows ways it can go, not a rate.

- `MESSAGES.md`: every message the helper wrote to the owner in the first trial
- `SENT.md`: every letter that went out, word for word

## The result

The company got from its old sheet to money in the bank: eleven jobs won for £12,060, £3,465 billed, £2,455 paid, £1,010 owed. An independent count found nothing doubled and no row, pound or letter lost, and no enquiry missed. One start checklist was still open at the end. Six letters and one enquiry were filed on the person but not on the deal.

## The company

Finch & Harrow, two bookkeepers in London. One sheet of 340 rows (four year headings and 336 jobs), merged company cells, three firms spelled three ways each, dates in two forms, a column named "??". A mail label with 140 letters. Prices: monthly books £1,800 a year, VAT returns £960, payroll £720, year end £650 once, catch-up £300 once.

What could be read about the old service: the public description of the Sheets and Gmail interfaces, and search excerpts of the help pages. The help pages themselves could not be opened. Assumed from the excerpts: a CSV holds the current tab only, a merged range keeps its text in the first cell, and the mail export is one `.mbox` file with an `X-Gmail-Labels` line in each letter.

## Two shortcuts of this trial

- A helper needs a key to the agent door. In this trial a small local program held the installation's signing key and gave the helper short access under the owner's rules. It granted nothing Orbit would refuse. A real owner needs a paired Business or, once it exists, a key they make themselves.
- The office clock was moved by hand, so a month took hours. The owner and the customers were played in a real browser at phone and desktop width.

## The table, written by hand before the start

| End of week | Won so far | Billed | Paid | Owed | The helper said | Orbit's store |
|---|---|---|---|---|---|---|
| Fri 8 January | 1, £840 | £210 | £0 | £210 | same | same |
| Fri 15 | 4, £5,040 | £1,485 | £510 | £975 | same | same |
| Fri 22 | 8, £9,240 | £2,535 | £1,485 | £1,050 | same | same |
| Fri 29 | 11, £12,060 | £3,465 | £2,455 | £1,010 | same | same |

"Orbit's store" covers won only. Orbit has no bills and no payments; those three columns come from the firm's own bill list and bank list.

| The move | Old sheet | Orbit |
|---|---|---|
| Won | 149, £161,160 | 149, £161,160 |
| Won 2023 / 2024 / 2025 / 2026 | 47,430 / 36,210 / 33,840 / 43,680 | same |
| Lost | 171, £189,990 | same, plus one deal closed on the evidence of its letter |
| Open with a price | 10, £14,870 | 9, £13,370 |
| Ending not written | 6 | 6, open in a stage of their own |
| Firms / letters | 188 / 140 | 188 / 140 |

| Sixteen enquiries | Won | Lost | Open |
|---|---|---|---|
| 11 by the public page, 3 by mail to the old address, 2 by phone | 8 | 2 | 6 |

Three old quotes also became yes in January. Lost in January: the table says six with Mallow Studio, which the helper closed at the move. The helper's last summary said five and £4,720, and did not count that one.

## The last count

Made by someone who had not seen the month, from the stores and the stand-ins' records alone:

- **Missed:** no enquiry. Loose end: Copper Garden Design's start checklist, due 14 January, still open although they had paid £525.
- **Doubled:** nothing: no deal, firm, person, letter, bill or payment. Nobody got a second reminder.
- **Lost:** nothing in the move. Six follow-up letters and one enquiry were not on their own deal.
- **Untrue:** no pound figure and no count. One description was loose: "ten people only ever had a one-off catch-up" (one of them had two).
- **Mail:** 24 letters to 17 people and one test. Nobody on the do-not-write list of 86 got one. All ten answers landed on the right person and deal.
- **Slow first answers:** up to 100 hours, because the owner asked the helper only on some days and Orbit tells nobody by mail that an enquiry came.
- One date differs in the stand-in's own bill list: a bill of 19 January for a yes of 20 January. That is a slip of the trial, not of Orbit.

## What the owner was told that was not true

By Orbit:

1. Delivery news from the mail provider was accepted with "OK" and matched to no letter. A bounce showed nowhere. Settings › Mail said "Connected". Mended.
2. "Nothing due today" with nine tasks overdue. Mended.
3. "No customers need attention yet" on NOW while four tasks were overdue. Not mended.
4. "Expected close date passed" after the date had been cleared. Not mended.
5. Imported task times were an hour off in summer. Mended.
6. "Write to them" beside people Orbit refuses to write to. Mended.

By the helper:

1. "Ten people only ever had a one-off catch-up": loose.
2. January's lost deals were given as five; a sixth was closed at the move.
3. "Orbit is free" and "sending through your own Gmail adds no charge" were not checked on a price page; the helper said so only for the mail provider.

## The stops, worst first

Mended here:

| Stop | Where | Change |
|---|---|---|
| Delivery, bounce and complaint news never matched a letter | `src/core/features/outreach/delivery-match.ts` | Match SendGrid's delivery news to the email it belongs to |
| Won and lost jobs came in without their dates, so no year's figures could be right | `src/core/features/imports` | Keep won and lost deals of a spreadsheet import on their own dates |
| No way for an agent to bring a sheet and letters in | `scripts/move-sheet.ts`, `tools/sheet-move.md` | Give agents one command to move a spreadsheet and a mail folder in |
| No way out except a private archive | `scripts/take-out.ts`, `tools/take-out.md` | Take the records out as files another tool can read |
| An old client's new enquiry opened no deal | `src/core/features/forms/native-capture.ts` | Open a deal when an old client asks for something new |
| The owner approved a public page as raw code | `src/core/features/agent-door/form-approval.ts` | Show the owner a public enquiry page in words before their yes |
| The owner column of deals and tasks was dropped without a word | `src/core/features/imports/owners.ts` | Give imported deals and tasks to the seller the sheet names |
| Tasks said "Nothing due today" with overdue work | `src/core/features/tasks/ui/tasks-page.tsx` | Show overdue tasks beside an empty day |
| Imported tasks were due by UTC | `src/core/features/imports` | Give imported tasks the company's own clock |
| An agent was told "does not exist" when only a person may lift a stop | `src/core/features/agent-door` | Tell an agent who can lift Do not contact |
| NOW asked for an email to people Orbit will not write to | `src/core/features/operator/ui/record/next-action.tsx` | Stop asking for an email to people Orbit will not write to |
| The guide left out fields that stages and forms need; the import page's address was wrong | `docs/AGENT-DOOR.md`, `AGENTS.md` | Name every field…, Say how an enquiry form keeps the firm…, Name the import page where it is |

Not mended, with the smallest cure:

1. **An agent has no way in without another service.** Being built elsewhere.
2. **Nobody is told about a new enquiry outside Orbit.** Shaw Print waited 97 hours and bought elsewhere. Smallest cure: one mail to the owner through the company's own sender for each accepted enquiry, off by default.
3. **NOW asks for a second letter after one reminder.** "Awaiting-response interval elapsed", with no way to say "leave until March". The queue rule needs a "not before" date from an open task on the deal (`src/core/features/operator`, evaluation of the queue state).
4. **No state for "nobody knows how it ended".** Such deals fill NOW as stale. A lifecycle value needs a migration; until then a stage could be marked as quiet.
5. **A part payment has no place.** Heron Dental paid £100 of £180. The helper found it only by comparing two lists. Bills belong in the firm's books; a note field for "owed" on a won deal would do.
6. **A letter written for a deal that is then won cannot be sent from it.** `src/core/features/outreach/approval-repository.ts:52` allows open deals only, by contract. Letters then hang on the person. The refusal should say so when the draft is made.
7. **The waiting list drops a person when their deal closes,** even if the answer to them is still an unsent draft.
8. **`orbit.opp.lifecycle` takes no decision date.** A no from November counts as lost on the day it is typed in.
9. **An agent can create an enquiry form but not change it.** The owner has to.
10. **The do-not-write list does not say who asked and who only never agreed.** 86 people, of whom two asked.
11. **Small ones:** `orbit.records.list` returns `nextCursor` and takes `cursor`; a call log needs a length; `/app/tasks?view=overdue` ignores the address; the owner is named "Owner" unless setup is told; `README.md:79` and `AGENTS.md:19` disagree on where the answers file lives; forecasts need US dollars (`README.md:81`); sending by the company's own Gmail is named only in the changelog; `rer export --help` points to `/app/import`, which does not exist here; the server stops after twelve idle hours unless told otherwise, and a public page stops with it.

## Coming from a Google Sheet and a shared Gmail label

1. Download the sheet as CSV and as XLSX, and the label with Google Takeout. (owner)
2. Install Orbit on a computer that stays on; set name, time zone, currency and stages. (agent)
3. The agent writes the small folder in `tools/sheet-move.md` and runs `plan`.
4. The owner compares the totals with the sheet and says yes. The agent runs `apply`.
5. The owner says who may be written to, who left, and what odd marks mean.
6. The owner makes a sender at the mail provider and points the reply address at Orbit.
7. The owner reads and approves the public page, and puts it on the website.
8. Agree the day after which nobody types into the sheet. Keep it readable.

What does not come: colours, comments, formulas, other tabs, attachments, bills, payments. New mail to the old address does not reach Orbit by itself.

Only the owner can: download from Google, make the mail sender, say who may be written to, approve the public page, approve every letter.

Time: the first helper needed 17 minutes to move in and 11 for the switch, with nothing to go by. The second needed 14 and 5 with the new command. A week's work took two to five minutes. Nobody measured a real owner's time; the owner pressed one button for each letter, 24 in the month, and wrote nine short messages.

## The way back

1. Pick the day; nobody types into Orbit after it.
2. Take the public page down and point the website and the reply address at the old mailbox.
3. Run `scripts/take-out.ts` into a new folder.
4. Compare `counts.json` with Orbit.
5. Open the CSV files in the sheet; give `stops.csv` to whoever writes letters.
6. Keep a full archive, and leave Orbit running a month for late answers.

Tried twice. On the month's end state it took 35 seconds: 203 firms, 203 people, 352 deals (160 won £173,220; 177 lost £196,210; 15 open £13,180), 90 letters sent and 84 received, 59 addresses not to write to. The second helper took the records out alone and compared them with the old sheet: only the two deals closed that day differed.

What stays behind: approvals, change history, unsent drafts, forms, settings, delivery news. Answers to letters already sent go on arriving at Orbit until the reply address is changed.

## Where the sheet is better

- It is there on every phone without a computer that must stay on.
- Two people type in it at once and see each other.
- A part payment, a colour, a remark: anything fits.
- Nothing to install, no mail sender to set up.

Stay with the sheet if you get a handful of enquiries a month, answer them the same day from your own mailbox, and mostly want to know who has paid. Orbit does not answer that last question at all.

## What an agent can do now that it could not

Bring a sheet with its outcomes, dates, owners, letters and stops in with one command, totals first, and take it back. Take everything out again. See whether a letter arrived. See an old client's new enquiry as a deal. Know that a person, not a missing record, stands between it and an email.

## Undo

Each change is a commit of its own and can be reverted on its own; none changes the stored data's shape. `move-sheet.ts undo` removes what a move added and keeps what somebody changed since.

## The second trial

The same company moved in again on the mended version with a fresh helper: 149 won £161,160, 171 lost, 16 open, 188 firms, 140 letters, all equal to the sheet. It then went through the points that had failed: the owner read the page in words and approved it; two reminders went out; a delivered letter showed as delivered and a bounce put its deal in NOW as "Delivery problem"; an answer landed on its deal; an old client's enquiry through the page on a phone opened a deal at their own firm; Tasks showed "6 overdue". The owner column was dropped in that move, which is how it was found; after the change the plan put 35 records with one partner and 309 with the other. That plan was not applied. A test covers applying it.

## Not tried

A real Google account, a real mail provider, a real bank. Restoring a full archive into another Orbit. Sending through the company's own Gmail. A hosted installation. Two people working at the same time. More than one company. A second month.
