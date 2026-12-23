# Coming from HubSpot: one invented company, one month

Not for merge. The company reached money in the bank: two of five offers won, € 7,018.00 billed and paid, € 4,114.00 still to bill. Nothing was doubled. One request made a few hours before the move got no answer, one person with only a phone number was left behind (named to the owner), and 20 old mails that had bounced read as "sent" (mended for the next company). One company shows ways it can go, not a rate.

In this folder: TABLE.md (what should be true, written first), COUNT.md (the last count), helper-said/ (messages to the owner, some shortened), SENT-AND-RECEIVED.md (every letter).

## Facts for a page "Coming from HubSpot"

Move steps

1. Export companies, contacts and deals with all properties and all associations.
2. Make a private app key with read rights, so notes, calls, meetings, tasks and emails can be read.
3. Move into a practice copy and compare the counts and sums.
4. The owner decides: who gets access, who takes over from people who left, which doubled companies to merge, what a refused newsletter means.
5. Agree a moment. Switch off workflows and scheduled mail in HubSpot, then export once more.
6. The owner approves the plan; the agent applies it.
7. Publish the forms, change them on the website, send the test mail.
8. Keep HubSpot for a month and read its old forms every day until they are off the site.

Does not come along: workflows and automatic mail; files attached to notes; earlier form answers; who opened what; a calendar (meetings still to come become tasks); a second company on a person or deal; who of the team wrote an old note or mail (kept as a number only).

Only the owner can: approve team access and the plan; publish each form (three presses); approve mail (each one); switch things off in HubSpot; save the attached files; open a hosting account if the team or the forms need Orbit online.

Time: applying about 7,700 records took 18 minutes, on a busy computer, once in each of two moves. A practice move took 13. Reading everything from the old service took 3 seconds from the stand-in; the real service limits requests and will be slower. The owner's own time was not measured: an estimate is under an hour for the exports, answers, three forms and the test mail.

Way back

1. Stop Orbit and run `rer export`.
2. Run `scripts/leave-orbit.ts`: plain CSV files, one for each kind of record.
3. Compare the printed line counts with Orbit.
4. Add the customers' letters from the mailbox, and files still in the old service.
5. Load the files in the other service. Take `may_be_mailed` and `newsletter` along first.
6. Make the forms and the sender there, then switch the website over.

## Where HubSpot is better

- Mail to and from the team's own mailboxes logs itself. Here customers' answers stayed in the mailbox, because no mailbox was connected.
- It works online, for the whole team and on a phone, from the first minute. A local Orbit is one computer, and it stops when that computer stops.
- Workflows can write to customers; attachments; a calendar with booking links; a forecast in euros; separate yes or no for each kind of mail.
- Screens in Dutch and many other languages.

Honest advice: stay, if the company lives on automatic mail series, needs newsletter and personal mail permissions apart, sells with attachments and booking links, or has nobody who can keep one installation running. Moving fits a small team that sells by personal letters and has an agent to do the office work.

## The stops, worst first

| What happened | Place | Mended | What an owner still stumbles over |
| --- | --- | --- | --- |
| Two pipelines with the same stage names: the move refused the whole export | `scripts/hubspot-export.ts` | 2a4d8d97 | nothing |
| 3,440 emails had to be cut in four reviews, each with all records again | `scripts/hubspot-export.ts`, imports | 2b7542e1 | nothing |
| Applying needed hours at the pace seen: stopped after 20 minutes at step 2,101 of the first of four batches | `src/core/features/imports/repository.ts` | 87f7424b, a61c316b | about 18 minutes; memory use of the local runtime reached 1.3 to 2.7 GB, the limits of a hosted Orbit were not tried |
| A price typed "€ 9.900" was saved as € 9.90 | `src/core/features/operator/ui/formatters.ts` | a0d7e38f | nothing |
| No place for a payment: the agent kept money in free fields | `src/core/features/refunds/ledger.ts`, `src/core/features/agent-door/refunds.ts` | b3cb8f13 | Orbit keeps payments, not bills, so "still to pay" needs the company's own bill list |
| No way out to another service | new `scripts/leave-orbit.ts` | 1bef6f07, a3fd6c70 | a command, no button; a hosted Orbit's download is not read |
| The owner approved a letter shown as code, not as a letter | `src/core/features/agent-door/prospect-contact.ts` | 97943ef6 | some technical lines remain on the page |
| A euro deal's amount was named in dollars in its explanation | `src/core/features/risks/evidence.ts` | 9734ff39 | nothing |
| 20 bounced mails read as "sent" | `scripts/hubspot-export.ts` | f4d53ef9 | an earlier import keeps the old text |

`a61c316b` belongs to `87f7424b`: the larger steps broke the import of very large rows, which an existing test caught. Take both together.

## Written down, not mended

| What | Place | Smallest cure |
| --- | --- | --- |
| Forecast works in dollars only | `src/core/features/forecast/repository.ts:46` | take the workspace currency; the contract says USD, so that changes first |
| "Who waits for us" does not know imported mail: the helper read 900 histories one by one, 9 to 15 minutes | the agent door's waiting list | one read that lists people whose last mail was received, imported mail included |
| An agent can mail only on deals its own person owns; for a colleague's deal it leaves a draft | agent door, prospects | say it in the refusal and offer the draft |
| A form that opens no deal leaves the agent unable to answer the enquiry | forms, `createOpportunity=false`; agent door refuses the answer | let the answer cite the enquiry without a deal, or warn when saving the form |
| Moving a deal's stage holds a mail already scheduled for it | scheduled mail checks | ignore stage and value unless the letter uses them |
| The list "now" fills with about 70 quiet imported deals | queue timer | start the clock of an imported deal at the import |
| One yes or no for all mail | contact permission | needs a new field, so a migration |
| A bill cannot travel as an attachment | outgoing mail | needs storage, so a migration |
| Imported history names no colleague | importer keeps the owner's number | show the mapped name |
| A request from an old form does not come along | `scripts/move-hubspot.ts` | list unanswered form requests of the last 30 days in the receipt |
| The first-run setup call answers "complete" and changes nothing when setup is already done | `POST /api/v1/setup` | answer that it was already done |
| Under a root user the pinned Node is refused after unpacking | `@runeditrun/rer/cli/node-runtime-cache.mjs:18-35` | shared tool, not changed here |

A key that an owner makes for their own agent is missing on a local Orbit; it is being built elsewhere. See helper-said/00-how-the-trial-ran.md for the step used instead.

## Told to the owner and not true

- 15 January: "Only Bas" waits. Wouter Dekker's promised January offer was also open.
- 22 January: the old automatic mails "were still on". The owner had switched them off; taken back on 26 January.
- 19 January, to a customer: the letter to Lieke Hofman asked whether people should book online, which Lieke had already written in the form.
- 8 January onwards: old emails that had bounced were shown as sent. Nobody asked about them.

True, but not followed up: the helper's notes knew the form request of 8 January. Whether it was among the names in the evening message could not be shown.

## What an agent can now do that it could not

Bring over two pipelines and a long history in one review; record a payment on a deal, once, with its bank reference and bill; hand the company its records in plain files.

## Undo

Each cure is one commit. The payment cure adds a tool and no database change; payments already recorded stay in the history if it is taken back. An import can be undone from its review in Orbit.

## The old service: what was read and what was assumed

The service's own help and developer pages could not be opened from here; search results of these were used: [export records](https://knowledge.hubspot.com/import-and-export/export-records), [export tasks](https://knowledge.hubspot.com/tasks/export-tasks), [export segments](https://knowledge.hubspot.com/segments/export-your-lists), [export contact data](https://knowledge.hubspot.com/import-and-export/export-contact-data), [Starter price page](https://www.hubspot.com/pricing/crm/starter), [community answer on activities](https://community.hubspot.com/t/how-can-i-export-activities-and-tasks-in-hubspot-to-a-csv-file/91708).

Assumed: plain stage names in the deal export for both pipelines; the header "Primary Associated Company ID"; the shapes, paging and limits of the reading API.

## Not tried

A hosted Orbit; a real HubSpot account; real mail, card or bank; a connected mailbox; a second person working at the same time; loading the way-out files into another service; the test `tests/agent-door/move-in.mjs`, which was started and did not finish; the full test suite.
