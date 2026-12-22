# Faro Clima, the day it leaves HubSpot

An invented firm of six in Madrid that cleans hotel air systems on a yearly contract. Nothing here is real; addresses use `example.test`. `company.mjs` is the script of the company and writes the same files every time:

```sh
node tests/fixtures/hubspot-faro/company.mjs /private/dir 2027-01-11
```

The date is the Monday after the move. `tests/agent-door/move-in.mjs` moves the company into Orbit and works that week.

## What it writes

| File | HubSpot page it rests on |
| --- | --- |
| `hubspot-crm-exports-all-{companies,contacts,deals}.csv`: every property, Record ID first, then by name, associations last | [Export records](https://knowledge.hubspot.com/import-and-export/export-records); property names from [contacts](https://knowledge.hubspot.com/properties/hubspots-default-contact-properties), [companies](https://knowledge.hubspot.com/properties/hubspot-crm-default-company-properties) and [deals](https://knowledge.hubspot.com/properties/hubspots-default-deal-properties), kept in `property-labels.json` |
| `segment-podemos-escribir.csv`: people the firm may write to one to one | [Subscription types and segments](https://knowledge.hubspot.com/records/manage-your-subscription-preferences-and-types) |
| `notes-*.json`, `calls-*.json`, `meetings-*.json`, `tasks-*.json`, `emails-*.json`: 100 records a page | [Activity API lists](https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/notes/get-notes) and [activity properties](https://knowledge.hubspot.com/properties/hubspots-default-activity-properties) |
| `sequence-enrollments.json` | [Sequences API](https://developers.hubspot.com/docs/api-reference/latest/automation/sequences/guide) |
| `users-active.csv`, `users-inactive.csv` | [Export users](https://knowledge.hubspot.com/user-management/export-users) |
| `form-solicitar-visita-submissions.csv` | [Export form submissions](https://knowledge.hubspot.com/forms/export-form-submissions) |
| `settings.json`: time zone, currency, stages, owners, sequence and form | Written down by hand from the settings pages |

Read on 22 December 2026. HubSpot’s deal page says “Deal Status” is for reports only and that “Currency” exists only in an account with several currencies, so neither is in the deals file. The page on exports does not give the exact association headers; “Associated Company IDs” follows its description, and “Primary Associated Company ID” is unconfirmed. Local times without an offset follow HubSpot’s community answers.

## What is true of the company

- 400 contacts, 150 companies, 95 deals: 35 open worth €171,688.50, 40 won, 20 lost, in six Spanish stages.
- Forty people are halfway through a five-step sequence. HubSpot exports who is enrolled and when, never the step. The emails already sent are the only record of it.
- 37 people must be left alone: unsubscribed from everything, opted out of one kind of email, bounced, quarantined, or promised by phone (`Prometido no contactar`, the firm’s own property).
- 30 tasks, most due this week, two visits booked for Tuesday and Thursday, and two customers waiting for an answer.
- The mess: four hotels entered twice, a hotel with no name, contacts linked to two companies, one person under two addresses, people with a phone and no email, a number with neither name nor email, three open deals nobody has priced, a deal at zero, expected closes long past, a seller who left, a task on no record, and notes in HTML.

## Habits its people rely on

Nuria opens the open deals by stage every morning. The sellers work their task list from the top and trust the sequence to write for them until someone answers. Gosia checks the day’s visits. Ben reads the notes before he drives to a hotel. A form on the website makes a contact and tells Nuria.
