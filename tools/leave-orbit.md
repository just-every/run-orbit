# Take everything out of Orbit into plain files

> [!WARNING]
> **[Orbit 0.4.70 and 0.4.71](../RELEASE.md) — Do not load or reload customer lists. Keep sending off. Preserve every stop.** Skip lead lists, unsubscribe files, send logs, previews, corrected data, automatic pulls and rehearsals with customer data, even if the app offers them. A new source ID can bring back an erased person whose address is still blocked.

Do not make a key for a move. [Stop existing move keys](agent-key.md#the-owners-steps) and keep **Records coming in** off on Agents where available. Leave existing loads and checkpoints alone. Preserve original refusals and bounces privately at their source. Report gaps to the owner without retries or stop exchanges. Do not resume, undo, replay or restore an older copy.

## Check an earlier move

After a merge or erasure, [check Workflows and each deal’s Activity](../MIGRATION-RECOVERY.md#check-workflow-history) with one updated writer on the isolated current store. A read can change history. Keep old writers stopped and agents, timers, **Process due runs**, approvals, imports and retries paused. Check duplicate deals and missing work separately with the owner.

Reports from 0.4.68 or 0.4.69 can count one receipt twice. On 0.4.70, a receipt or refund could count on the wrong deal. [Verify each receipt, return and older grouped review with the issuer](../MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). Leave campaign credit open.

The files below describe an existing export. A Records archive leaves out import files. Neither it nor a spreadsheet proves every stop reached another tool.

**Only after a release lifts the hold** can the owner consider a transfer. The conversion command reads a private Orbit archive and writes plain files.

```sh
rer export --output exports/leaving.rer
pnpm exec tsx scripts/leave-csv.ts --archive exports/leaving.rer --output exports/leaving
```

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

`counts.json` has the totals to hold against Orbit: lines in each file, deals by outcome with their money, letters sent, received and never sent, and how many addresses are stopped. Its `notInTheFiles` names every kind of row the files leave behind, with its number. `manifest.json` describes the files for the [CSV move command](csv-move.md). Do not import them.

Text that a spreadsheet would run as a formula has a `'` in front. `company_ids`, `contact_ids` and `deal_ids` hold Orbit’s IDs, separated by `;`. Times are those of your company’s time zone, with the difference from UTC behind them: `2027-03-31T00:00:00+01:00` is 31 March. Deals are in the workspace currency; a deal imported in another currency has its original amount in its own field. Payments are in the currency they were made in.

## Go back in seven steps

**Do not reverse a move now, even for one deal.** Keep sending off in both tools. These checks are for files you already hold.

1. Keep the current store and all receipts intact.
2. Check `counts.json` against independent evidence with the owner.
3. Preserve every entry in `stops.csv`. Treat an unknown reason as a hold. Neither `may_email` nor `newsletter` clears a stop.
4. Check both original records after a merge. `old_id` can name only one.
5. Check notes and calls for later refusals. An extra address saved as text in a note or custom field does not link a stop to the contact. A stop counted as `taken` can match nobody. [Check every address](../docs/AGENT-DOOR.md#carry-stops-between-the-companys-tools) in each sender and the relay. Keep uncertain addresses blocked.
6. Account for pending tasks, replies and in-flight mail in both tools.
7. Reconcile open, won and lost deals by ID. The files cannot restore approvals or settings.

## What is not in the files

Letters still waiting for approval, handoffs, attachments, reports, dashboards, form designs, workflows, notifications, settings and the connection tests other tools sent. Orbit keeps no accounts, so bills stay in the company’s books. Orbit stores a stop without the address it is for. The command finds the address when the export holds it anywhere, such as in an answer the person sent; `stopsWithoutKnownAddress` in `counts.json` says how many it could not name. An export downloaded from Settings leaves out the files of an import, so an address that only an import’s stop list named can be found in a `rer export` and not in that one. If the number is not 0, keep independent stop evidence private and the affected addresses blocked.
