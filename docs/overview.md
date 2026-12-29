# Orbit

> **Orbit 0.4.78.** On a new installation without prior erasures, you can [load lists](imports/MOVING.md). Preserve every stop. The business decides when to send for each recipient under its permissions, policy and required approvals.
>
> **Before preview or load**, exclude anyone erased at source, including earlier and alternate addresses, linked rows and new IDs. Pause forms, pulls and other intake you cannot screen.
>
> **Before sending**, [check stops once against originals](../MIGRATION-RECOVERY.md#check-stops-and-erased-people) after an update from 0.4.68 or earlier. Include import undo, earlier send logs, former and alternate addresses, every sender and relay. Even without erasures, after a temporary then permanent return on the same message, check the contact’s actual **Do not contact** status and every sender. Earlier reports could say `stopped: true` without a stop. Check every address without replaying reports. Keep affected or uncertain recipients paused. Never retry, switch channels, recreate people, reset stops or assume consent.
>
> Updating an installation? [Isolate it before starting](../MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest). [Preserve decisions with 0116](../MIGRATION-RECOVERY.md#preserve-mail-decisions) before cleanup. Keep automatic contact off wherever refusal history is uncertain.

Orbit is a CRM that keeps every deal moving. When a customer replies, Orbit puts that deal in your NOW queue and tells you why, so you always know who to follow up with next. It is free and open source under the MIT licence, and you run it yourself.

## What you work with

- **NOW** is your list of deals that need you, highest score first. Each one shows why it is there: a customer reply, a delivery problem, or a score that just moved up a band.
- **Brief** shows what changed in your customer records since you last looked, account by account, and **Tasks** holds your calls, meetings and follow-ups by when they are due.
- **Each deal's page** opens on its next action: why it is in NOW, the newest customer activity behind it, and Write follow-up. Under it, one Activity list holds its drafts, sent messages, replies, notes, calls, meetings and stage moves, newest first. Its details sit beside the work: stage, value, owner, expected close, company, the people on the deal with their roles, and its products, next step and commitments.
- **Customer records** hold your contacts, companies and deals, with your own fields. Records lists opportunities, contacts and companies, each at its own address (`/app/opportunities`, `/app/contacts`, `/app/companies`) with its search, filters and view in the address, and every record has one page of its own (`/app/contacts/<id>` and so on), so a link to it always opens it. You can bring records in from CSV files, review the mappings and check a dry run before applying the import.
- **Your contact form** is a simple landing page you write and publish from Orbit. Each enquiry becomes a contact with the enquiry on its timeline.
- **Collaborators** sign in with their own email address. You choose what each one can see and change.
- **Reports** count what is in your records, and **Notifications** tell you when a deal needs you or a message could not be delivered.

Set-up lives under **Settings**: Workspace, Team, Pipeline, Capture, Mail, Forms, Integrations and Data, each a page of its own.

## Everything saves as you go

A record's values and your workspace settings save as you change them. A value saves when you leave its field or press Enter, and a choice saves as you make it; a quiet ✓ Saved shows beside its label. If Orbit cannot be reached, or refuses a value, the field keeps what you typed with one line saying why and a Retry. Leaving the page waits for any save still on its way, and a save that failed keeps you on the page with a note at the top, so an edit is never lost without a word; the change also stays in this browser until Orbit has it. A change with effects outside its field asks once, right under it: moving a deal to a stage that cancels scheduled follow-ups, closing or deleting a record, stopping mail to a contact, switching the workspace currency, changing the owner email or sign-in rules, letting a website embed your forms, or removing a pipeline stage that holds deals. If a teammate changed the same value meanwhile, the field shows their value and offers Use mine.

## What Orbit connects to

Settings › Integrations connects Slack (team notifications), Calendly and Cal.com (bookings), Mailchimp (marketing audiences), Twilio (calls) and Zoom (meeting preparation and attendance). Orbit does not connect to Dial, Aircall, HappyToHelp, Help Scout, Zendesk, DocuSign, Nectar, Stripe, QuickBooks Online, Xero or Buoy: keep using them directly, and log a meeting or call from them by hand on the deal.

### Zoom meeting preparation

The installation owner opens Settings › Integrations › Zoom and connects their Zoom Server-to-Server OAuth account ID, client ID, client secret and webhook secret token. Credentials are checked with Zoom, sealed only in this installation, never shown again and excluded from exports. A refused connection is unresolved setup; after a restore Zoom stays paused until connected again.

In the Zoom app, grant `meeting:read:meeting:admin` and `meeting:read:list_past_participants:admin` (or the corresponding account-level read scopes). Subscribe to `meeting.ended` and `meeting.deleted`, using the endpoint shown in Settings. Orbit verifies Zoom’s timestamp and exact-body signature, answers endpoint validation, and refuses forged, stale and replayed deliveries. Rotating or disconnecting credentials stops old deliveries.

A full operator finds the intended deal, enters the exact numeric ID of a scheduled, non-recurring meeting, and reads its real details. Review the topic, start, duration, host, Zoom URL, attendees and chosen deal, then confirm. If details change, review them again. Attaching creates one Zoom activity and a meeting preparation link; it sends no invitation and changes no outreach state. Participants match only one contact with the exact email or retained alias. Multiple exact matches stay visibly ambiguous.

The meeting plan shows the actual Zoom link, attendees and recording state. Save the agenda and preparation there. A signed completion updates the same activity once and reads only Zoom’s past attendance metadata. Its record-backed recap cites the saved plan, attendance and signed completion; it never invents discussion or decisions. A follow-up is an internal next action only after your explicit review in the plan. A cancellation stops that meeting’s preparation and open plan follow-ups, leaving other meetings and handoffs alone.

Recording permission is shown separately from attendance. A disabled recording, ungranted permission and missing transcript are stated plainly. Orbit fetches no recording or transcript content and makes no transcript-based recap. Unavailable attendance stays unresolved. Erasure removes attendee identity and its retained evidence, and old deliveries cannot recreate it. Export and restore retain the meeting history without its connection secrets. Zoom runs the meeting; meeting creation and rescheduling remain in Zoom. Live developer-account qualification and the complete cross-product buyer walk remain unproved.

## How a score works

A score is what customers did, added up. The homepage illustrates this with a booked meeting (`meeting.booked`) adding 36 and a submitted form (`form.submitted`) adding 10. Those are example contributions, not the starting weights in your installation. The default scoring policy starts a new booked meeting at 45, a reply at 40, a form at 25 and a chat at 20. Smaller things like a page view add a little. Bookings from Cal.com or Calendly count once you connect them; meetings from your calendar wait for your OK. A deal is scored again when something changes on it. Each time, older activity counts for less, and activity more than 30 days old counts for nothing, so a signal's contribution can be lower than its starting weight. An unsubscribe or a bounced email takes points away. Your own notes never change a score.

Scores run from 0 to 100. A score of 70 or more is high and 40 or more is medium. Open any deal to see what each piece of activity added.

## You approve every email you send

Orbit sends nothing you write until you approve it. A connected agent can send only what your company's rules allow. You review the exact message, the recipient and the subject, then approve it. If anything changes after you looked, such as a new reply from the customer, Orbit asks you to look again.

When a customer replies, Orbit cancels any follow-up you scheduled for that person. Messages you send outside the recipient's working hours wait for your confirmation of their local time.

Each sent message states what Orbit knows about it in its line on the deal. *Accepted by the mail provider* means your mail provider took the message; it does not confirm delivery or that anyone read it. *Delivered* appears only when your provider reports deliveries back to Orbit. Opens and clicks are inferred by the provider, can come from privacy proxies or scanners, and never count as a reply.

## Run it on your computer

These steps describe the current `main` branch. The older `v0.1.0` tag predates Capture and the current local sign-in flow; follow the README included with that tag if you use it.

You install nothing first. The same one line as [run-orbit.com/run](https://run-orbit.com/run) gets Orbit and starts it:

```sh
curl -fsSL https://runeditrun.com/install.sh | sh -s -- dev just-every/run-orbit
```

Git is required; rer brings Node and pnpm. Already have Node 22 or later? `npx -y @runeditrun/rer dev just-every/run-orbit` does the same. If a later terminal says `rer: command not found`, run `~/.local/bin/rer cli path` and then the one line it prints.

To start it again later, run the same line from the same folder, or `cd run-orbit && rer dev`.

`rer` brings Orbit's pinned Node 22.20.0 and pnpm 10.12.4 into its own cache, so you install neither yourself. The line clones `main`; `dev` installs dependencies, prepares the local trial owner (`owner@run-orbit.test`) on the first launch and starts Orbit. Open the private `RER_OPEN` link it prints on this computer: you are already signed in. Local sign-in needs no email: `RER_OPEN` signs you in. Customer mail you approve is real: once you add your own SendGrid settings in Settings › Mail › Sender, it goes to the customer's inbox even from your computer. Your first sign-in asks for your business name, time zone, currency and pipeline stages, and then you are in. Change the trial email in Settings › Team › Owner email, or use your real owner mailbox from the start: run `npx -y @runeditrun/rer install just-every/run-orbit`, then `rer setup --owner-email EMAIL` from the checkout, before `rer dev`.


Stop it with `rer dev --stop`. Your data stays on your computer between runs. Stop `dev` and `preview` before CLI export, import, reset, build or verification.

## Hosted sign-in and removal

After deployment, open `/signin` at your hosted origin, enter your active operator email, follow the emailed link and press **Confirm**. Hosted mail requires a verified `MAIL_FROM` and `SENDGRID_API_KEY`. Change the owner email in Settings › Team › Owner email while signed in. A restore retains current full operators and the active hosted owner, imports new archived operators as ordinary operators and revokes sessions, so sign in again afterwards.

To remove the hosted installation, first save a private backup, then run `rer deploy --remove --yes --env-file .dev.vars.deploy` from the deploying checkout, adding the same `--environment NAME` if you chose one. Keep its `.rer/deploy/<environment>.json` receipt so RER can identify the resources it created and verify their removal. Removal deletes hosted data.

## Where to go next

1. [Run it locally](../RUN-LOCALLY.md) covers every local command, including reset, export and import.
2. [Operations](../OPERATIONS.md) shows how to deploy Orbit for your team and keep a backup.
3. [Signals and customer mail](../SIGNALS-AND-OUTREACH.md) connects your email and other tools, so replies and activity reach your deals.
4. [Updating and recovery](../MIGRATION-RECOVERY.md) takes a working Orbit from the version you have to the newest in one step, says what changes for you, and shows the way back.
