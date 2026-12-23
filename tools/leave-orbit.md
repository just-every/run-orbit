# Take everything out of Orbit into plain files

For a company that goes back to its old CRM, moves on, or wants its records in a spreadsheet. An Orbit export (`.rer`, or the file from **Settings › Data › Export and restore**) restores another Orbit. This command turns such an export into CSV files that other programs read. It only reads, so it is safe to try at any time.

```sh
rer export --output exports/leaving.rer
pnpm exec tsx scripts/leave-csv.ts --archive exports/leaving.rer --output exports/leaving
```

`rer export` reads an installation on this computer. For a running Orbit an owner makes the export: under **Settings › Data › Export and restore** press **Prepare export**, open the link in the email Orbit sends, press it again and download the file. Give that file to `--archive`. An agent cannot make it through its own door, so ask the owner for it first. [Operations](../OPERATIONS.md#moving-data) has the way from a terminal.

The folder must be new. It holds names, addresses and letters of customers, and also the notes and tasks a colleague marked private (`private` = `yes`). Keep it with the owner, and take those lines out before you pass the files on.

| File | One line for each |
| --- | --- |
| `stops.csv` | Address Orbit does not write to, also one that belongs to no contact. `why` says how Orbit knows, `since` when a stop was first recorded. Where Orbit knows it, `asked_at` and `told` say when and where the person said it. |
| `companies.csv`, `contacts.csv`, `deals.csv` | Record, with your own fields as `Field: …` columns and the seller’s email. `old_id`, `old_owner`, `old_stage` and `description` are as the CRM you came from had them. A deal without a price has an empty `amount`, never 0. `newsletter` is `agreed` or `refused`, as last recorded, and empty when nobody asked. |
| `stages.csv` | Stage of each pipeline, in order |
| `tasks.csv` | Task, open and finished. A task that was finished before the import has no `finished_at`. |
| `notes.csv`, `calls.csv`, `meetings.csv` | Note, call or meeting somebody wrote down |
| `emails.csv` | Email sent from Orbit or received by it, with its text. `state` says what is known: `accepted` means the mail service took it, `delivered` or `bounced` what it reported later, and anything else that Orbit has no proof it left. `not matched` is an answer Orbit could not place on a deal. Emails that came with an import have the text they came with, which may be none, and no `address`: `contact_ids` says whose they are. |
| `form-answers.csv` | Enquiry sent through one of your forms, with one column for each question |
| `payments.csv` | Payment or refund another tool reported or an agent wrote down. If both happened for the same payment, it stands here twice: compare `reference`. |
| `events.csv` | Booking, form answer, payment and anything else that arrived from outside, as it was received |
| `history.csv` | Change of stage, outcome, seller, permission or field |
| `sellers.csv` | Person with a sign-in |

`counts.json` has the totals to hold against Orbit: lines in each file, deals by outcome with their money, letters sent, received and never sent, and how many addresses are stopped. Its `notInTheFiles` names every kind of row the files leave behind, with its number. `manifest.json` lets the [CSV move command](csv-move.md) read the same folder into an Orbit again.

Text that a spreadsheet would run as a formula has a `'` in front. `company_ids`, `contact_ids` and `deal_ids` hold Orbit’s IDs, separated by `;`. Times are those of your company’s time zone, with the difference from UTC behind them: `2027-03-31T00:00:00+01:00` is 31 March. Deals are in the workspace currency; a deal imported in another currency has its original amount in its own field. Payments are in the currency they were made in.

## Go back in seven steps

1. Choose a day. From then on nobody works in Orbit. Turn off the public forms and the follow-ups that are waiting, and point the website’s form somewhere else: a form that still leads to Orbit goes on collecting enquiries nobody reads.
2. Make the export and the files after that. Show the owner the totals in `counts.json` beside the ones in Orbit.
3. In the other CRM, first mark who may not be emailed: everyone in `stops.csv`. Somebody may have asked Orbit for no more email, and it does not know that. `why` tells an opt-out from a person whose file never said whether they agreed. Mark that second group as unknown if the other CRM can, and as opted out if it cannot. Treat `Not recorded.` as an opt-out. `may_email` = `yes` in `contacts.csv` says that Orbit may write to the person. It does not say that they asked for advertising; `newsletter` does. Read `notes.csv` and `calls.csv` since the move too: somebody whose file said nothing may have asked for no email on the phone. If two entries for one person were joined in the move, `old_id` names only one of them, so mark the other as well.
4. Bring in the companies, contacts and deals that changed. Match them by `old_id`. Try one deal first.
5. Enter the open tasks and the emails and notes since the move.
6. Point the replies of your sending address back to your mailbox. Until then answers still arrive in Orbit.
7. Compare the open, won and lost deals with these files. Then stop Orbit and keep its export: these files cannot bring back approvals or settings.

## What is not in the files

Letters still waiting for approval, handoffs, attachments, reports, dashboards, form designs, workflows, notifications, settings and the connection tests other tools sent. Orbit keeps no accounts, so bills stay in the company’s books. Orbit stores a stop without the address it is for. The command finds the address when the export holds it anywhere, such as in an answer the person sent; `stopsWithoutKnownAddress` in `counts.json` says how many it could not name. An export downloaded from Settings leaves out the files of an import, so an address that only an import’s stop list named can be found in a `rer export` and not in that one. If the number is not 0, keep the old stop list and bring it along.
