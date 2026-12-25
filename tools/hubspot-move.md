# Move a HubSpot export into Orbit

Use the agent’s own key and a stable HubSpot account label. This command uses Orbit’s saved CRM review and the separate Settings › Team action. Confirm team access and record import separately. The agent reads local files and calls Orbit only.

An agent can do everything here except three things that belong to a person: pausing and switching off work inside HubSpot, approving who gets Orbit access (`plan --confirm-team`), and approving the reviewed plan (`apply`). Bring the owner one page for the last two: the counts, what did not come, and the choices you made in the manifest.

1. Finish Orbit setup with the business name, time zone, currency and pipeline stages. Match the workspace time zone to the time zone used for dates in the export. Create a private Orbit restore point before loading an existing installation. Use a scratch installation to review first.
2. In HubSpot export Companies, Contacts and Deals as English UTF-8 CSVs with **all properties on records** and all associations. Leave the files as they are: columns nobody filled in stay behind on their own. Export the Active user view separately from the inactive or pending views. Save any activity API list responses as individual JSON files, including the last page. Leave the original files in place.
3. Make an Orbit manifest using the [synthetic example](../tests/fixtures/hubspot-meridian/manifest.json). Map each deal stage to an existing Orbit pipeline and stage. In `members.operatorIds` list only users approved by the owner for full Orbit operator access. In `members.owners` map each owner value found in the CSV or activity JSON to a HubSpot User ID, or use `null` to leave it unassigned. Kept historical authors need no account.
4. Run `plan` without `--confirm-team` to check inputs, counts, reasons and missing roles. The command prints each reason once with a few record IDs; the receipt file lists every row. Settle what it reports with [the choices below](#choices-the-export-cannot-make), using a new receipt path each time. Once the owner approves the listed roles, run `plan --confirm-team` with a new private receipt path. The settings action creates active operators without delivering an invitation or requiring activation. Existing active full operators are reused by mailbox. Review the saved CRM plan in Settings › Data › Move in or use the JSON receipt. Apply only after accepting its exclusions.
5. Run `apply` against the same manifest and saved receipt. If Orbit stops mid-apply, retry the same review after inspecting the checkpoint in Orbit. The command checks that every step moves forward and gives each one two minutes. Re-run with the same manifest and receipt path for a read-only replay of a completed review. Use a fresh receipt path when the input changes or an older receipt lacks the Orbit origin. A receipt is bound to the installation origin before sign-in. The native importer reports changed source identities and protects native edits.

```sh
pnpm exec tsx scripts/move-hubspot.ts plan --confirm-team \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/hubspot-review.json
pnpm exec tsx scripts/move-hubspot.ts apply \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --manifest /path/to/manifest.json --receipt-file /private/path/hubspot-review.json
```

For an Orbit that is online, give its address as `--origin` and `--key-file /private/path/orbit-key` in place of `--dev-key-file`. A key adds nobody to Orbit: the owner adds the sellers in **Settings › Team** and you plan without `--confirm-team`. [Let an agent bring your records in](agent-key.md) says how the owner makes that key, what it allows, and how it ends. Where the company’s rules ask for a yes, the command stops and says where the owner gives it; then run the same command again. The development key is accepted only on loopback. Keep the receipt private. Each command prints the review ID, counts and reasons, with source IDs and locations for exclusions. The apply receipt reports final contact permission after Orbit’s own mail stops take effect.

A few hundred contacts with their history take a few minutes to apply; several thousand logged emails take about a quarter of an hour. If it stops partway, run the same `apply` again: it continues from the saved checkpoint and repeats nothing. `undo` with the same manifest and receipt takes the import back; what somebody changed since stays and is listed.

## Choices the export cannot make

Each of these is a line in the manifest. `plan` says when one is needed.

| `plan` says | Add to the manifest |
| --- | --- |
| No Currency column. HubSpot writes one only for an account with several currencies. | `"currency": "EUR"`, the account’s own currency |
| `sharedDomains` lists companies with one website domain. Orbit keeps one company for each domain. | `"mergeCompanies": {"COPY_ID": "KEPT_ID"}`. People, deals and activities of the copy go to the kept company, which also takes the values it lacks. |
| A contact or deal has several companies | Nothing when the export has the “Primary Associated Company” column. Otherwise `"primaryCompany": {"contact": {"CONTACT_ID": "COMPANY_ID"}, "deal": {}}`. |
| A deal has no amount | `"dealsWithoutAmount": "zero"` carries it at 0 and lists it, so someone can price it. Without this line the deal stays behind. |
| More than 100 filled columns for one record type | `"leaveOut": {"contact": ["Column", "…"]}` |

**People who must be left alone.** Look through the contact properties for the company’s own promises, such as a “Do not contact” box, and name those columns in `subscriptions.stopColumns`. Add an “Opted out of email: …” column there if refusing that kind of mail should stop all mail. Any filled value stops the person, except `false`, `no`, `0` and `none`. The contact’s **HubSpot email stop** field says which column stopped them, or that no opt-in was recorded.

## The moment of the switch

Agree one time with the owner, such as Friday at 18:00. From then on nothing goes out of HubSpot to the people Orbit writes to, and everything new from them comes into Orbit. If the company keeps HubSpot in use beside Orbit, do the steps below for those people only. HubSpot writes to the others, nobody is written to by both, and [every stop is carried](../docs/AGENT-DOOR.md#carry-stops-between-the-companys-tools) from each to the other.

1. **Before it.** Finish Orbit’s setup, publish the replacement form with `orbit.forms.publish`, and rehearse the move on a scratch installation. Someone who uses the new form before you apply is matched by email and not added twice.
2. **At it, in HubSpot, by a person.** Select the people in each sequence and **pause** them. Do not unenroll them yet: HubSpot’s “Currently in sequence” is how the export says who they are. Cancel scheduled emails. Turn off workflows that write to customers, and meeting links. Replace the form on the site, then switch the old form off.
3. **Then export.** Export after step 2, or whatever happens in between is in neither product. Compare the number of people in `atTheSwitch.midSequence` with the sequence page, then have the paused people unenrolled so that nobody can resume them.
4. **Apply**, and compare the counts, the deals and money of each outcome (`deals` in the receipt) and the people marked do-not-contact with HubSpot’s own numbers. `inCharge` says who has the records of each HubSpot owner; null is nobody.
5. **Hand over the open work.** The receipt’s `atTheSwitch` says who was halfway through a sequence and what each already received (`emailsSent`, `lastSentAt`, `lastSubject`; a bounced email does not count), which customers wrote in the last 30 days and got no answer (`unanswered`), and who filled in a HubSpot form in the last 30 days with no email to or from them since (`unansweredForms`, from the contact’s Recent Conversion and Recent Conversion Date; if somebody was telephoned instead, their logged call says so). `orbitContact` and `orbitDeals` are the records to open, or null when one did not come. **Skip everyone with a `leaveAlone` reason**: Orbit does not see what leaves a seller’s own mailbox. HubSpot’s export does not say which step a person is at, so this is counted from the logged emails. Save each next step with `orbit.tasks.create` for the seller who began it. Skip anyone who `replied`; the seller answers them instead.
6. **Afterwards.** Keep HubSpot readable for at least a month. Compare its form submissions once more after a week: anything newer than the switch was sent to the old form.

Orbit has no automatic follow-on for someone halfway through a HubSpot sequence. It refuses to treat them as new: `orbit.prospects.contact` answers that this is not a first email when imported history shows one (so include the email files), unless the person has sent a new enquiry since. A seller writes the next message from their own mailbox.

## Load a newer export

If people went on working in HubSpot after the move, export everything again, keep the same `account` in the manifest, and run `plan` and `apply` with a new receipt path. Orbit compares every row with what it holds now, so the earlier files are not needed.

- **New rows come in**, and a row that says the same changes nothing: `warnings` lists it as already in Orbit.
- **A row that changed, or whose record somebody changed in Orbit, is never taken over.** `differentInOrbit` names it with the field, what Orbit holds and what the file says, and `counts` has it as `different`. The other rows still come. Where the file is right, change the record in Orbit; a deal won or lost in the meantime is closed with `orbit.opp.lifecycle`, its closing day as `closed_on`.
- **A new opt-out always counts.** `stoppedInOrbit` names who is marked **Do not contact** by this import. An opt-out that is gone from the export lifts nothing.
- **A row that is gone from the export** is counted under `goneFromTheFiles`, and its record stays in Orbit.
- **Another `account` name brings everything a second time.** The plan warns under `otherImport`.

`undo` with the second receipt takes back only what the second import added. **The stops it brought stay**: everybody in `stoppedInOrbit` is still **Do not contact**, because a no does not end when a file is taken back.

## Field mapping

| Source export | Destination |
| --- | --- |
| Companies, Contacts, Deals with Record ID | Native records keyed by account and source ID. Excel can round large numeric IDs, so use the unedited CSV. |
| Company name and domain, contact name, email, phone and job title | Native company and contact fields. Additional selected scalar columns become custom fields. Source descriptions remain readable in import provenance. |
| Associated Company IDs and Associated Contact IDs | Native association IDs. Orbit keeps one company for each contact or deal: the primary one, with the others listed in the receipt. Supply referenced records in the same review. |
| Deal stage, outcome, Amount, Close date, Currency | The outcome comes from **Is Closed Won** and **Is closed lost**, which HubSpot exports; a Deal Status column is used when the file has one. Include Amount, and the currency as a column or in the manifest. A missing value, fractional cent or currency mismatch is reported. Apply checks the reviewed currency again. If two pipelines share a stage label, name both in the manifest with their pipeline, such as `"Websites / Proposal sent"` and `"Care plans / Proposal sent"`. ISO dates and local date-times use the workspace clock. Offset timestamps keep their instant. Closed deals carry Close date as their actual close and Create date when supplied. |
| Contact owner, Company owner, Deal owner, activity owner | Company, contact, deal and task owners map to existing active operators by explicit source owner values when supplied. Historical authors stay with the activity source. |
| Active users CSV | Approved users become active full operators. The native owner remains the owner. HubSpot teams, permission sets, login history and granular roles have no equivalent in this door. Supply inactive and pending users separately so they are reported and receive no access. |
| Contact email subscription | Export a HubSpot segment filtered to contacts who opted into the selected email type, with Record ID and primary Email. Orbit checks both before carrying one-to-one contactability. Include **Unsubscribed from all email**, **Email hard bounce reason**, and **Email address quarantined** in the complete contacts CSV. Orbit also reads the selected type’s **Opted out of email: …** column when present. Specify its exported label if it differs. A linked contact must still have the opted-in primary mailbox. Any of those stops wins. Orbit has one contactability state and cannot reproduce independent HubSpot subscription types. |
| CRM v3 activity list JSON | Save the `results` pages for notes, calls, meetings, tasks and email. Request the body, occurrence or due time, ownership, activity-specific properties, attachment IDs, and associations for contacts, companies and deals. Notes, calls and meetings stay as timeline history, with HTML turned into plain text. A meeting still to come becomes a task due when it starts; nothing is put in a calendar and nobody is invited. Task status, priority, owner and due time are carried as native tasks within Orbit’s task model. Call and meeting durations use whole minutes. Separate source creation and modification times stay in the exported JSON. |
| Email activity | Each logged email becomes history on its contact, company and deal, marked sent or received, and shown as not sent by Orbit. It is never sent again. Emails HubSpot has scheduled or failed to send are listed and left behind. |
| Archived activity and attachment IDs | These are itemized with source IDs and reasons. The importer does not reactivate archived records or synthesize attachment bytes. |
| Optional suppression CSV | Supply an Email column from an authorized suppression export. The native importer publishes suppression before customer records and refuses a malformed suppression file. |

One review takes up to 20 files of up to 1,000 rows and 2 MB each, with 100,000 characters per cell. The command splits a longer list by itself and keeps it in the same review, so give it the whole export. Time and memory grow faster than the list. Measured on one busy computer with a local Orbit: 400 emails took half a minute and 0.75 GB, 2,000 took five minutes and 2.2 GB, 5,000 took 25 minutes and 3.6 GB. Keep 4 GB free for 5,000 emails. An undo of the 400 took half a minute; an undo of the 2,000 was stopped after 18 minutes, unfinished and without an error. Try a long history on a copy first, with its undo. A hosted Orbit has less memory and was not measured. Unmapped record or activity properties are listed in the receipt. It makes no claim about records missing from the supplied exports, including other HubSpot objects, workflows, automation or any pages the source did not export.

Sources: [HubSpot record exports](https://knowledge.hubspot.com/import-and-export/export-records), [user exports](https://knowledge.hubspot.com/user-management/export-users), [deal properties](https://knowledge.hubspot.com/properties/hubspots-default-deal-properties), [email subscription filtering](https://knowledge.hubspot.com/records/manage-your-subscription-preferences-and-types), [activity export choices](https://knowledge.hubspot.com/account-management/export-your-content-and-data), [CRM notes list response](https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/get-notes).
