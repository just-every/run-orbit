# Move a Pipedrive export into Orbit

**Before preview or load**, exclude anyone erased at source, including former and alternate addresses, new IDs and linked records. Pause any intake you cannot screen. With no prior erasures you can load lists. Preserve every stop.

[Check stops before sending](../MIGRATION-RECOVERY.md#check-stops-and-erased-people) once after updating from 0.4.68 or earlier against originals, including import undo, earlier send logs, all addresses and every sender. Even without erasures, after a temporary then permanent return on one message, verify the actual contact and every sender. In 0.4.72, `stopped: true` can be wrong. Keep affected or uncertain people paused. Never retry, switch channels, recreate someone, reset stops or assume consent.

## Plan and review the move

Set up the workspace and back it up. Prepare the screened files and manifest below. For an authorized online move follow the [owner’s key steps](agent-key.md). If **Mail me a link** appears on `/agents/keys`, stop there. It fails before sending.

```sh
pnpm exec tsx scripts/move-pipedrive.ts plan --origin URL --key-file FILE --manifest MANIFEST --receipt-file RECEIPT
```

Use private paths and a new receipt file. Review counts, exclusions, ownership and stops with the owner. Only after approval, use `apply` in place of `plan` with the same reviewed files and receipt. If the outcome is unclear, preserve the checkpoint and investigate. Never replay a move or restore an older copy.

## Check an earlier move

After a merge or erasure, [check Workflows and each deal’s Activity](../MIGRATION-RECOVERY.md#check-workflow-history) with one updated writer on the isolated current store. A read can change history. Keep old writers stopped and agents, timers, **Process due runs**, approvals, imports and retries paused. Check duplicate deals and missing work separately with the owner.

Reports from 0.4.68 or 0.4.69 can count one receipt twice. On 0.4.70, a receipt or refund could count on the wrong deal. [Verify each receipt, return and older grouped review with the issuer](../MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). Leave campaign credit open.

If you have a receipt, keep it private. Compare `counts`, the value of open, won and lost deals, `plannedWork`, `staysBehind` and `warnings` with the owner.

## File formats

[The Pipedrive command](../scripts/move-pipedrive.ts) expects CSVs with record IDs and linked IDs. Deal columns include Pipeline, Stage, Status, Value, Currency, Owner, Deal created, Won time and Lost time. Activity columns include Type, Subject, Due date, Due time, Duration, Done, Marked as done time and Assigned to user. People need every email column and Marketing status.

```json
{
  "account": "Example Pipedrive",
  "currency": "EUR",
  "files": {"organizations": "organizations.csv", "people": "people.csv", "deals": "deals.csv", "activities": "activities.csv", "notes": "notes.csv", "leads": "leads.csv"},
  "stages": {"Sales: Quote sent": {"pipeline": "Sales", "stage": "Quote sent"}},
  "owners": {"Sam Seller": "sam@example.com", "Former Colleague": null},
  "stopColumns": ["Person - Do not call"],
  "visits": ["Meeting", "Site visit"]
}
```

The command reads local CSV files for organizations, people, deals, activities, notes and leads. Finished work becomes history and planned visits become tasks. Large hosted moves can exceed the free Workers plan’s daily write limit.

## Choices the export cannot make

| `plan` says | Add to the manifest |
| --- | --- |
| Say in “stages” … | One line for each `Pipeline: Stage`. Two pipelines may use the same stage name. |
| Say in “owners” … | The Orbit user who takes over that person’s records, deals and planned work, or `null` for nobody. Ask the owner about people who have left. |
| `sharedWebsites`, `sharedAddresses` | Orbit knows a company by its website and a person by their email. `"mergeCopies": {"organizations": {"COPY_ID": "KEPT_ID"}, "people": {}}` puts everything of the copy on the kept record. Where both have a value the kept one wins, and `warnings` says what the copy had. Otherwise the second one comes without the website or address. |
| A deal has no value | `"dealsWithoutValue": "zero"` brings it at 0, listed by name, with “No value” in a custom field. Without the line it stays behind. |
| A deal is in another currency | `"rates": {"GBP": "1.1875"}` says what 1 of that currency is worth in Orbit’s. The deal comes at that value and keeps the original amount and the rate. Ask the owner which rates to use; Orbit never looks one up. Without a rate, `"otherCurrencies": "as-text"` brings it at 0 with the real amount in the custom field **Value in Pipedrive**, and Orbit totals leave it out. Without either line it stays behind. |
| Leads | `"leads": {"pipeline": "Sales", "stage": "New"}` brings them as open deals, with the notes written on them. They come at 0; a lead’s amount stands in the custom field **Value in Pipedrive**. |
| A column nobody needs | `"leaveOut": ["Column name"]`. Every other filled column becomes a custom field. |

`stopColumns` are the company’s own promises, such as a “Do not call” box: any filled value stops the person, except `false`, `no`, `0` and `none`. **Do not contact** blocks customer mail and calls from Orbit. A colleague can still see a planned call, so check those tasks separately. Keep every unsubscribe, bounce and **No consent** hold. Check the primary address and each additional address separately. Combining copies can hide conflicting permissions.

The command saves extra addresses as text in **Other email addresses in Pipedrive**. That text does not link a later stop to the contact. The main address can still look contactable. A stop counted as `taken` can match nobody. [Check every address](../docs/AGENT-DOOR.md#carry-stops-between-the-companys-tools) in each sender and the relay. Keep uncertain addresses blocked.

`visits` names the activity types that are meetings with a customer. Calls and visits with a length become calls and meetings in the history. Everything else done becomes a note that starts with its type.

## What does not come along

- An activity or note on no person, organization or deal. `staysBehind` lists each one with its day and its owner.
- Emails synced into Pipedrive, files, products, automations, web forms, calendar links and reports. The export has none of them. Keep Pipedrive readable for as long as you may need them.
- A time for an activity that had none. Its task stands at 09:00 and says so.

## The moment of the switch

**During cutover**, keep sending, automations, forms and pulls paused in both tools. Compare existing tasks with each seller’s calendar. A planned call can still appear for someone who asked to be left alone.

## What the owner sees afterwards

- **NOW** is empty at first. When running, Orbit’s timer puts the open deals there whose expected close date has passed, and later those nobody has touched for a while.
- **Tasks** shows your own. Choose **Everyone** under **Filter** for the others.
- A won or lost deal keeps its planned work in **Tasks** until somebody ticks it off.
- The forecast page needs US dollars. Reports add up deals in the workspace’s own currency.
- “Unconfirmed” beside a person or company means that nobody has confirmed yet that they belong to this deal. It changes nothing about mail. Pressing it confirms.
- Lists show dates the way the browser’s language does. In a browser set to US English, 02/01/2027 is 1 February.
- A person Pipedrive marks **No consent**, or not at all, is **Do not contact**, and their page says the file did not say that they agreed.

## A newer export

Screen each export. Orbit refuses a manifest with an `after` line. Leave that manifest paused. Do not change the manifest, account or IDs to get past a refusal.

On an existing receipt, compare `differentInOrbit`, `goneFromTheFiles`, `staysBehind` and `stoppedInOrbit` with independent records. Missing rows leave records in place. A deal can keep an old value after Pipedrive drops it. A converted lead can also appear as a separate deal. Check both IDs and the original order before counting the sale.

## Going back

Review Undo separately with the owner. Never replay the move or restore an old copy. Undo writes nothing back to Pipedrive and can leave edited records and their links behind. Repeated large moves have also caused erasure to fail. Keep receipts private and [review existing records](../docs/imports/MOVING.md#check-an-earlier-move) with the owner.
