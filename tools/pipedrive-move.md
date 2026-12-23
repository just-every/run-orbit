# Move a Pipedrive export into Orbit

This command takes the files Pipedrive exports, however many rows they have, and brings them in through Orbit’s own reviewed import: organizations, people, deals with their outcome and dates, leads, notes, work already done as history, and **work still planned as tasks for the same person at the same hour**. It reads local files and talks to Orbit only. It never signs in to Pipedrive.

An agent can prepare everything. Two things belong to the owner: adding colleagues in **Settings › Team**, and saying yes to the plan before `apply`.

1. Finish Orbit setup with the business name, the time zone Pipedrive shows its times in, and the currency most deals are in. Make a private restore point first if the installation already holds records. Rehearse on a scratch installation. A hosted Orbit needs Cloudflare’s paid Workers plan for a move of this kind: the free plan allows 100,000 written database rows a day, and 1,200 people with their history take more.
2. Add everyone who sells or visits in **Settings › Team**, and the same pipelines and stages as in Pipedrive under **Settings › Pipelines**. Setup asks for the stages of one pipeline and calls it “Sales pipeline”: give it its own name there, and add the others.
3. In Pipedrive open **Tools and apps › Export data** and export organizations, people, deals, activities, notes and leads, one at a time, as CSV. Add the **ID** column of each record, and of the person, organization, deal and lead it belongs to. For deals include Pipeline, Stage, Status, Value, Currency, Owner, Deal created, Won time and Lost time. For activities include Type, Subject, Due date, Due time, Duration, Done, Marked as done time and Assigned to user. For people include every email column and Marketing status. Leave the files as they are.
4. Write a manifest beside the files. Run `plan` until nothing in it surprises anybody: it changes nothing in Orbit.
5. Show the owner one page: `counts`, the money in `open`, `won` and `lost`, `plannedWork`, everything in `staysBehind`, and the `warnings`. Compare the numbers with Pipedrive’s own lists.
6. After the owner’s yes, run `apply` with the same manifest and receipt. If it stops, run the same command again: it goes on where it was and repeats nothing.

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

```sh
pnpm exec tsx scripts/move-pipedrive.ts plan \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/pipedrive-plan.json
pnpm exec tsx scripts/move-pipedrive.ts apply \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/pipedrive-plan.json
```

For an Orbit that is online, give its address as `--origin` and `--key-file /private/path/orbit-key` in place of `--dev-key-file`. [Let an agent bring your records in](agent-key.md) says how the owner makes that key, what it allows, and how it ends. Where the company’s rules ask for a yes, the command stops and says where the owner gives it; then run the same command again. The rehearsal installation has a sign-in of its own. The development key works only on this computer. The receipt names customers, so keep it private.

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

`stopColumns` are the company’s own promises, such as a “Do not call” box: any filled value stops the person, except `false`, `no`, `0` and `none`. **Do not contact** stops everything Orbit sends and the calls made from it. It does not stop a colleague who takes the phone; the box stays readable on the person’s page, and planned calls to them come in as they are. People Pipedrive marks **Unsubscribed** or **Bounced** are stopped without it, on every address they have. Only **Subscribed** carries permission to write; nothing else does. When one copy of a person says **Subscribed** and the other **No consent**, the one you keep decides, so keep the one with **No consent** unless the owner knows better.

`visits` names the activity types that are meetings with a customer. Calls and visits with a length become calls and meetings in the history. Everything else done becomes a note that starts with its type.

## What does not come along

- An activity or note on no person, organization or deal. `staysBehind` lists each one with its day and its owner, so put it on a record in Pipedrive before you export, or in a calendar.
- Emails synced into Pipedrive, files, products, automations, web forms, calendar links and reports. The export has none of them. Keep Pipedrive readable for as long as you may need them.
- A time for an activity that had none. Its task stands at 09:00 and says so.

## The moment of the switch

Agree on one hour. Before it, rehearse. At it, switch off Pipedrive’s automations and web forms, export, `plan`, and `apply`. From then on everybody works in Orbit, and only looks things up in Pipedrive. If the company keeps Pipedrive in use beside Orbit, switch off only what writes to the people Orbit writes to. Pipedrive writes to the others, nobody is written to by both, and [every stop is carried](../docs/AGENT-DOOR.md#carry-stops-between-the-companys-tools) from each to the other. Ask each seller to compare their next two weeks in both in the first days.

## What the owner sees afterwards

- **NOW** is empty at first. Within about an hour Orbit’s own timer puts the open deals there whose expected close date has passed, and later those nobody has touched for a while.
- **Tasks** shows your own. Choose **Everyone** under **Filter** for the others.
- A won or lost deal keeps its planned work in **Tasks** until somebody ticks it off.
- The forecast page needs US dollars. Reports add up deals in the workspace’s own currency.
- “Unconfirmed” beside a person or company means that nobody has confirmed yet that they belong to this deal. It changes nothing about mail. Pressing it confirms.
- Lists show dates the way the browser’s language does. In a browser set to US English, 02/01/2027 is 1 February.
- A person Pipedrive marks **No consent**, or not at all, is **Do not contact**, and their page says the file did not say that they agreed.

## A newer export

If people went on working in Pipedrive after the move, export everything again into a folder of its own. Leave the first files, manifest and receipt where they are. Copy the manifest, keep `account` as it is, name the new files, and add the earlier move:

```json
"after": {"manifest": "../first/manifest.json", "receipt": "/private/path/pipedrive-plan.json"}
```

Run `plan` and `apply` with a receipt file of its own. Only what is new comes: people, deals, notes and work Orbit does not have, and the address of everybody who said no since. A record that is in Orbit stays as the people who work there have it. `changedSince` names each one that Pipedrive changed, with what it was and what it is, such as `status: open → won`. Somebody goes through that list in Orbit by hand; a deal closed there gets that day as its closing day. To go back, `undo` the newer move first. **That lifts the stops it brought**: before anybody mails again, set each person in `changedSince` who said no to **Do not contact** by hand. They and their company also stay in Orbit when the first move is undone, because their record changed since.

## Going back

`undo` with the same receipt takes the whole move out again, the last part first. The owner can do the same part by part under **Settings › Data**. Records somebody has worked on since stay and are listed, with the people and companies on them. Try it in the rehearsal, before anybody works in Orbit.

- The stops of the move go with it. Nobody should mail from that Orbit until the move is in again.
- Orbit keeps the imported files and its log of the import. To remove those as well, delete the rehearsal installation.
- Bring a whole move into the real Orbit once. After a move of several hundred deals has gone in, out and in again in the same installation, Orbit stops with an error when somebody asks to be deleted for good. If a move has to be repeated from the start, use a fresh installation.

**Back to Pipedrive after people have worked in Orbit.** Leave the move in. Pipedrive still holds everything from before, and `undo` writes nothing back to it. Follow [Take everything out of Orbit into plain files](leave-orbit.md): it gives the six steps, with the people who said no first.
