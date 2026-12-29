# Signals and customer mail

> A fresh installation with no prior erasures can load lists. Before preview or load, exclude erased people, earlier addresses, new IDs and linked history at source. Pause forms, pulls and other intake you cannot screen.
>
> After updating from 0.4.68 or earlier, [check stops once against originals](MIGRATION-RECOVERY.md#check-stops-and-erased-people) before sending, including import undo, earlier send logs, former and alternate addresses and every sender. Even without erasures, after a temporary then permanent return on the same message, check the actual contact and every sender and relay. In 0.4.72, `stopped: true` can be wrong. Keep affected or uncertain recipients paused. Never retry, switch channels, recreate someone, reset stops or assume consent. Leave ambiguous replies to the owner.

Source settings live at `/app/sources`. `rer setup` generates the source encryption key in private local settings; `rer deploy` generates it only when the target has no key and inherits an existing key. Neither command prints it. Source signing secrets are encrypted with AES-GCM; the source list never returns them. Connecting a source generates its signing secret and shows it once with Copy. Reloading and source lists never reveal it. Advanced contains signing-secret rotation, which takes effect immediately; update your connected tools before delivering more events.

POST an event to `/api/v1/signals/<source-id>`. Set `X-Orbit-Timestamp` to the current Unix time in seconds. `X-Orbit-Signature` is the hexadecimal HMAC-SHA256 of `<timestamp>.<exact request body>` using that source's secret. The timestamp must be within five minutes of the deployment clock. The body limit is 262144 bytes.

An event carries `eventId`, `type`, `subject`, and ISO `occurredAt`. It can include `record: {type: "contact"|"company"|"opportunity", id}`, `email`, `domain`, `identityBasis`, `permanentBounce`, and `data`. Explicit IDs take precedence over exact normalized keys and retired aliases. Unknown matches remain in unlinked review. Page views, chats and downloads require the identity basis the source already holds; operator review cannot bypass that requirement. Standard types are declared in `ingestion/contracts.ts`; source-specific types use `<source-id>:<type>`.

Meetings from a booking tool use `meeting.booked`, `meeting.rescheduled`, `meeting.completed`, `meeting.no_show` and `meeting.cancelled` (`meeting.canceled` is read the same). `occurredAt` may carry its own offset, such as `2026-12-22T10:00:00+02:00`; Orbit keeps the same moment in UTC. To take back an earlier attendance mark, send the right event with `corrects` set to the `eventId` of the `meeting.completed` or `meeting.no_show` it replaces. The earlier signal stays on the timeline as withdrawn, its score goes, and the deal is evaluated again. A mark that this source never sent, or that is already withdrawn, answers 409. A refused event names the `field` to fix, and an unknown type lists the accepted ones.

Delivery events go to `/api/v1/mail/events/sendgrid`. Configure the SendGrid signed Event Webhook and put its public key in `SENDGRID_WEBHOOK_PUBLIC_KEY`; Settings › Mail › Delivery reports gives the steps and shows whether signed events are arriving. Replies go to `/api/v1/mail/events/reply`; configure a signed SendGrid Inbound Parse security policy and put its public key in `SENDGRID_PARSE_PUBLIC_KEY`. Verification uses ECDSA P-256 over the untouched timestamp and raw body, including multipart bytes. The event timestamp has a five-minute tolerance. An unknown delivery identity can reserve a held receipt without changing a message or contact. Inspect the [redacted callback outcomes](docs/managed-mail-relay.md#receiver-contract) separately.

Set `MAIL_REPLY_TO` to the inbox where customer replies should arrive. An ordinary inbox works, but those replies do not automatically reach Orbit. For automatic capture, first configure the private address through Capture and use that address here, or configure signed Inbound Parse as described above. Set `SENDGRID_UNSUBSCRIBE_GROUP_ID` to the dedicated SendGrid unsubscribe group's number. Settings › Mail › Sender explains where to get all four settings, provides copy buttons and includes a reviewed test email to your own operator address. SendGrid ASM inserts the provider-handled unsubscribe headers and footer. Global subscription tracking is explicitly disabled; click/open tracking remains disabled. Every customer message carries Message-ID, References when applicable, List-Unsubscribe, and List-Unsubscribe-Post headers. Signed Parse requires [one accepted original and the retained route](docs/managed-mail-relay.md#threaded-replies). Held human mail remains in `/api/v1/sources/replies` for operator review. Leave uncertain replies unanswered for the owner.

The SendGrid API key needs Mail Send and Email Activity read access. Reconciliation queries the custom delivery argument through `/v3/messages`; a missing permission remains a visible provider lookup error. It never resends an unresolved submission. The deployment timer runs each minute to dispatch approved schedules, process due queues, and query unresolved submissions at five-minute intervals for up to 24 hours.

Manual sends outside the recipient's 08:00–18:00 weekday window require the exact local-time confirmation from the approval preview. Schedules move to the next permitted minute and recheck current draft, recipient, association, contactability, operator, and sending limits before dispatch. For a limit-blocked approval, check the reviewed message, reason and time. Do not repeat the send. A new customer reply cannot be overwritten by an older accepted receipt.

Provider references: [signed Event Webhooks](https://www.twilio.com/docs/sendgrid/for-developers/tracking-events/getting-started-event-webhook-security-features), [signed Inbound Parse](https://www.twilio.com/docs/sendgrid/for-developers/parsing-email/securing-your-parse-webhooks), [Email Activity query syntax](https://www.twilio.com/docs/sendgrid/for-developers/sending-email/getting-started-email-activity-api).

An optional shared SendGrid relay posts to `/api/v1/mail/events/relay`. Configure `RER_MAIL_RELAY_SECRET` with the destination secret. The canonical Base receiver checks `x-rer-mail-timestamp` and `x-rer-mail-signature` (`v1=<hex HMAC-SHA256>`) over `<timestamp>.<exact JSON body>` with a five-minute tolerance. Customer sends carry `rer_product=orbit`; other products' events are ignored. The relay can retry partial failures because destination event IDs are deduplicated. Native SendGrid and signed Parse endpoints remain independently supported.

## Website enquiries from another tool

Any website tool can send Orbit an enquiry from its own form. Orbit adds the person as a contact, opens a deal, keeps what they wrote, and lets an agent or a person send one direct answer. The tool can then ask what became of it. Orbit needs no particular tool, and a tool must keep its own copy so it works without Orbit.

**The owner's step.** The installation owner opens Settings › Capture › Website and app events, connects a source, chooses **Website enquiries from its own form**, picks the seller who gets new enquiries, and copies the address and signing secret into the website tool. An existing source can be marked under Advanced. A source that is not marked keeps recording events for existing records only: an unknown address stays unlinked and permits no email. Marking a source does not change what it sent earlier.

### Send an enquiry

`POST https://<orbit>/api/v1/signals/<source-id>` with `Content-Type: application/json`, UTF-8, at most 262144 bytes.

| Field | Required | Meaning |
| --- | --- | --- |
| `eventId` | yes | The enquiry's own id, the same on every retry: 1 to 128 characters |
| `type` | yes | `form.submitted` |
| `occurredAt` | yes | When the person sent it, in UTC with `Z`. Up to five minutes ahead of Orbit's clock is accepted and recorded as the moment it arrived. Orbit compares it with later stops and opt-outs |
| `email` | for a deal | The person's address, as typed. Without one, or with one Orbit cannot send to, the enquiry is `held` and never refused: Review shows the address as sent, a person finds who it is from and answers outside Orbit |
| `subject` | no | One short line, up to 300 characters. Without it Orbit shows "Website enquiry" |
| `data` | no | Everything below, as one object |
| `data.name`, `data.phone` | no | As typed, up to 300 and 100 characters |
| `data.message` | no | What they asked, up to 20000 characters |
| `data.page` | no | The page they sent it from, as an address or a path |
| `data.revision` | no | The version of that page, as a text or a number |
| `data.source`, `data.medium`, `data.campaign` | no | How they reached the page, each a text up to 500 characters. Leave them out when the visitor declined tracking |
| `data.consent` | for an answer | `{"text", "at"}`: the exact words the person saw and agreed to, and when, in UTC with `Z` |

`eventId`, `type` and `occurredAt` are all an enquiry needs. Leave out any other value you do not know instead of guessing it. Any field not listed is refused by name, so a misspelt one is not lost silently. Files a visitor uploads stay in your tool; there is no field for them.

Orbit sends to ordinary addresses, `+` and `'` included. It does not send to one with accented letters, with other signs such as `&` or `/` before the `@`, or with an `xn--` ending.

Send `consent` only when the person agreed. Submitting a form that shows the words is agreement; an unticked box is not, so leave its line out. Put each agreement on its own line of `text`:

- `Reply to this enquiry, not marketing: ` followed by the words shown. It permits one answer to this enquiry by email.
- `Email marketing: ` followed by the words shown. It permits marketing email, unless the person withdrew earlier. Alone it permits no answer.

Each line must start exactly this way, with the words on the same line. For example: `Reply to this enquiry, not marketing: Please reply to me by email about this enquiry.` Any other wording permits neither, and the enquiry waits for a person. The older exact text "Please reply to me by email about this enquiry." still permits one answer. Orbit keeps the words as sent. Without `consent`, or with only one of its two parts, Orbit keeps the enquiry and the deal, marks a new contact Do not contact, and permits no email.

### Sign it

Set two headers:

- `X-Orbit-Timestamp`: the current Unix time in seconds, within five minutes of Orbit's clock.
- `X-Orbit-Signature`: lowercase hexadecimal HMAC-SHA256 of `<timestamp>.<exact body bytes>`, keyed with the signing secret as text (do not decode its hexadecimal).

This example is complete, so you can check your own code against it. The secret is `0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`, the timestamp is `1798000000`, and the body is this one line with no newline at the end:

```json
{"eventId":"7d0c2a52-6b1e-4c0b-9a53-2f5b8f1f4c11","type":"form.submitted","subject":"Enquiry from the courses page","occurredAt":"2026-12-23T04:26:38.000Z","email":"reader@example.com","data":{"name":"Sam Reader","message":"Do you run evening courses?","page":"https://www.example.com/courses","revision":"12","source":"newsletter","medium":"email","campaign":"autumn","consent":{"text":"Please reply to me by email about this enquiry.","at":"2026-12-23T04:26:38.000Z"}}}
```

The signature is `ed4502a319690410a91b6cfe7699ec6ab3bfebee538e1e7e39d643a9b4579a40`. In Node:

```js
import {createHmac} from 'node:crypto';

const timestamp = String(Math.floor(Date.now() / 1000));
const signature = createHmac('sha256', secret).update(timestamp + '.' + body).digest('hex');
await fetch(address, {method: 'POST', body, headers: {
  'Content-Type': 'application/json', 'X-Orbit-Timestamp': timestamp, 'X-Orbit-Signature': signature,
}});
```

### Read the answer and retry

Store the exact body with the enquiry and send the same bytes on every retry, with a fresh timestamp and signature. Orbit treats it as the same enquiry, however often it arrives.

| Status | Meaning | What to do |
| --- | --- | --- |
| 201 `{"id","linked":true}` | Recorded with a contact and a deal | Stop |
| 201 `{"id","linked":false,"held"}` | Recorded, and waiting for a person in Review for the reason in `held` | Stop |
| 201 `{"id","replayed":true}` | Orbit already had it; nothing new was made | Stop |
| 201 `{"id":null,"linked":false,"erased":true}` | The person was erased in Orbit after they sent this, so nothing was kept | Stop |
| 201 `{"id","linked":false}` without `held` | The source is not marked as sending website enquiries | Tell the owner. Sending it again does not turn it into an enquiry |
| 400 | A field is wrong; `error` names it, for example `data.consent.at` | Do not repeat it unchanged. After a fix the same id may be used |
| 400 `Invalid event schema.` | The source is not marked as sending website enquiries, and the body lacks a `subject` | Tell the owner. The same bytes are accepted once it is marked |
| 401 | Signature or timestamp is wrong | Check the secret and the clock, then sign again |
| 403 | The source is off, removed or unknown | Keep the enquiry and tell the owner |
| 409 | This id already carries different content; the first one stands | Stop |
| 413 | The body is too large | Do not repeat it unchanged |
| 429, 503, other 5xx, or no response | Nothing is confirmed | Retry the same bytes: after `Retry-After` when given, otherwise after 1, 5 and 30 minutes, then hourly for at least a day |

Orbit matches an existing contact by exact address or a merged one, keeps that contact's owner and open deals, and opens a deal only when there is no open one. An enquiry without an address Orbit can send to, an address that fits more than one contact, or a deal Orbit's own rules refuse, is held in Review. A person who opted out or is suppressed stays so, and the enquiry is still shown.

### Read what became of it

`POST https://<orbit>/api/v1/signals/<source-id>/outcomes` with the same two headers, signed the same way over the exact body. Ask for up to 50 of your own `eventId`s at once. With the secret and timestamp above, this body signs to `1d101feb3af26c7dac494653184526c3adfaadb60963d63fa96e6385e1b755fe`:

```json
{"eventIds":["7d0c2a52-6b1e-4c0b-9a53-2f5b8f1f4c11","not-sent-1"]}
```

Orbit answers 200 with one outcome per id, in the order you asked:

```json
{"outcomes":[{"eventId":"7d0c2a52-6b1e-4c0b-9a53-2f5b8f1f4c11","state":"answered","at":"2026-12-23T04:27:09.402Z"},{"eventId":"not-sent-1","state":"unknown","at":null}]}
```

`state` is the furthest of these, and `at` is when it happened:

| State | Meaning |
| --- | --- |
| `received` | Orbit has it and nobody has answered yet. An answer that is waiting, failed or bounced is not an answer |
| `held` | It waits for a person in Review |
| `answered` | The mail provider accepted the answer, or a connected mailbox or a person recorded one. This does not say it was delivered or read |
| `booked` | The person has a meeting |
| `won`, `lost` | Every deal linked to the enquiry closed with this result |
| `unknown` | This source has no enquiry with this id: it never arrived, was sent before the source was marked, or was erased. `at` is `null`. Orbit never says whether another source sent it |

The response holds no personal data. 400 names the wrong field, 401 and 403 mean what they do above. Ask every few minutes at most; all signed requests share 600 a minute, and requests without a valid signature take nothing from that.

### What an enquiry permits

One direct answer to what was asked, from the deal's owner or their agent, through [the first email](docs/AGENT-DOOR.md#answer-an-enquiry-from-another-website-tool). Company policy, approval, sending limits, Stop and opt-outs apply. An agent’s answer goes at any hour; the weekday sending hours hold only what the company starts. Any email with the person since the enquiry arrived closes it, and a later enquiry from them permits its own answer. It permits no second unanswered email, no phone callback and no marketing. Turning the source off, unmarking it or removing it withdraws that permission for all its enquiries.

## Calls, offers and payments from another tool

Any calendar, offer tool or payment tool can keep Orbit's deals up to date. When a call is booked, moved, cancelled, held or missed, when an offer is sent, opened, changed, signed, declined, withdrawn or expires, and when a payment arrives, the tool says so once. The deal shows it by itself with its source and its time, and the agent hears of it. Nobody copies it. Orbit needs no particular tool, and a tool must keep its own records so it works without Orbit.

**The owner's step.** Open Settings › Capture › Website and app events, connect a source, choose **Calls, offers and payments from another tool**, and copy the connection. Paste it once in the other tool. It is one text: the address, a `#`, and the signing secret. A tool that asks for an address and a secret takes the two parts. To end it, remove or disable the source in Orbit, or disconnect it in the other tool; either is enough. What was already said stays on the deals.

### Send a fact

`POST https://<orbit>/api/v1/signals/<source-id>`, signed as under [Sign it](#sign-it). One event is one request.

| Field | Required | Meaning |
| --- | --- | --- |
| `eventId` | yes | This event's own id, the same on every retry: 1 to 128 characters |
| `type` | yes | One of the types below |
| `occurredAt` | yes | When it happened in your tool, with `Z` or an offset, at most five minutes ahead of Orbit's clock. Orbit orders by it, so a move that arrives before its booking still ends as the moved call |
| `email` | to find the person | The person's address as your tool has it |
| `record` | no | `{"type":"opportunity","id":"…"}` when your tool was told which deal this belongs to |
| `data.name` | no | The person's name |
| `data.call` | for a call | `id` (the call's own id, the same through every move), `start` and `end` with an offset, `previousStart` on a move, `reason` for a cancellation, `timeZone`, `title`, `url` |
| `data.offer` | for an offer | `id` (the same through every revision), `revision`, `title`, `amountMinor`, `taxMinor`, `depositMinor`, `currency`, `reason`, `url` |
| `data.payment` | for a payment | `id`, `offerId` (the offer it pays), `kind` (`deposit` or `payment`), `amountMinor`, `taxMinor`, `currency`, `title`, `url` |
| `subject` | no | One line for a person to read. Without it Orbit writes one, with times in the company's own time zone |

Types: `meeting.booked`, `meeting.rescheduled`, `meeting.cancelled`, `meeting.completed` (held), `meeting.no_show` (missed); `proposal.sent`, `proposal.opened`, `proposal.changed` (a new revision nobody has been sent yet), `proposal.signed`, `proposal.declined`, `proposal.withdrawn`, `proposal.expired`; `payment.received`, `payment.refunded`.

- Amounts are whole numbers in the currency's smallest unit and need their `currency`. `amountMinor` is what the buyer pays, tax included; `taxMinor` is the tax within it. Leave out what you do not know. Orbit shows it as unknown and never as zero.
- One payment has one `id` in its source. A second payment has its own `id`, even on the same bill. Keep `kind` consistent. Orbit distinguishes a deposit and a payment when the issuer uses both kinds for one number. A linked return can use the receipt’s `id`. Returns at different times count separately. [Check corrections and assignments](#check-which-deal-a-receipt-paid).
- Name the `revision` with every offer event once an offer has more than one. An amount counts for the revision it was sent with.
- Send `proposal.opened` only when your tool knows it was the buyer, not a mail scanner or a colleague.
- `url` is where a teammate opens it. Never send a buyer's private signing link.
- Send the same body on every retry. Keep the order of your own events if you can; Orbit sorts out the rest.
- Before you keep a connection the owner pasted, send the signed body `{}`. Orbit answers 200 `{"connected":true}` and keeps nothing. 401 and 403 mean the connection is wrong, and 400 means this Orbit is too old to take these facts.

```json
{"eventId":"bk-81-2","type":"meeting.rescheduled","occurredAt":"2026-12-23T04:26:38.000Z","email":"reader@example.com","data":{"name":"Sam Reader","call":{"id":"bk-81","title":"First call","previousStart":"2027-01-04T09:00:00.000Z","start":"2027-01-05T13:00:00.000Z","end":"2027-01-05T13:30:00.000Z","timeZone":"Europe/Amsterdam"}}}
```

### Read the answer

| Answer | What it means | What to do |
| --- | --- | --- |
| 201 `{"id","linked":true}` | The fact is in Activity. A receipt still needs an explicit assignment for credit | Check the assignment separately |
| 201 `{"id","linked":false,"held":"…"}` | Orbit keeps it open and says why | Leave it held for review |
| 201 `{"id":null,"erased":true}` | The person was erased in Orbit after this happened, so nothing was kept | Go on |
| 201 with `"replayed":true` | It was already received | Go on |
| 400 | The body needs a repair; `field` names it | Do not retry this body |
| 401, 403 | The secret is wrong, or the source was disabled or removed | Stop and tell your owner to connect again |
| 409 | The same `eventId` came with another body. The first one stands | Go on |
| 413 | The body is over 262144 bytes | Do not retry this body |
| 429, 503, no answer | Orbit is busy or away | Retry the same body later, in order. Orbit accepts events of any age |

### Which deal it lands on

For Activity, Orbit takes the deal in `record`, then looks for the same call, offer or payment from that source, even on a closed deal. A payment can follow its offer. An exact address can place the event on the contact’s only open deal or their only deal when none is open. Otherwise the fact stays open with its reason. **An Activity match alone gives no deal credit.**

Leave disputed facts held. For a verified open fact, a join under Review or `orbit.sales.join` can place an open fact in Activity. A grouped link alone cannot assign a receipt. Everything else about the same call or offer comes along, and an address that was unknown is kept with that contact, so the next one finds its deal by itself. Orbit looks again each minute, so an open fact also lands by itself once the rules above name one deal.

A closed deal takes the fact and stays closed. A late fact is kept in its place in time and changes nothing newer. A fact never sends a letter, never moves money, and never wins, loses or reopens a deal.

### Check which deal a receipt paid

Reports from 0.4.68 and 0.4.69 can count one receipt on two deals. Also [recheck reports from 0.4.70](MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). That version could credit an inferred match or put a return on a different deal. Earlier reports stay unchanged. Give no campaign credit.

Under isolation, after the owner checks Workflows, read `orbit.sales.list` without filters. `came_in` counts receipts and returns by currency, including `unassigned` once. Check `amount_unknown` before relying on a subtotal. With `more: true`, deals or older events can be missing. Check the issuer’s originals and each deal by ID with `opportunity_id` and `orbit.records.read`. Use `since` to find changes only. An updated receipt can appear at its full amount again.

For an unassigned payment, compare `source_id`, payment `id`, currency, amount and each return with the issuer’s original record. Keep the offer ID as evidence. Even a signed offer, a matching price and the buyer’s only open deal cannot settle the receipt. Look for the same issuer’s explicit allocation of that payment ID to an opportunity ID in `record`. A reviewed join of the receipt itself can also name the deal. A linked refund follows the receipt’s assignment, including when it arrived first. Check the same issuer and payment ID. Another issuer can reuse the number. A deposit and payment can share a number, so check `kind` too. A return without a kind needs agreement across the possible receipts. Keep separate returns at different times distinct. Keep disputed facts open for review.

**Compare possible copies.** An agent’s report has `by: "agent"` and `source_id: null`. A source name cannot identify a connected issuer. Orbit compares the agent’s reference with the issuer’s payment ID, in the same direction and currency, across deals and against unassigned money. An amount matching a current or earlier price counts only through the issuer. An agent report cannot assign the issuer’s receipt. Connected issuer IDs always stay separate.

Check `possible_copies` from either deal for the excluded report, its deal, signal ID and issuer `matches`. Verify both originals with the owner. Two banks can use the same number and amount. Different references can leave the same money counted twice without a warning. Do not change a reference or enter another report.

**Read corrections in event order.** A later `payment.received` from the same issuer for the same payment ID can supply the deal or correct the amount. A new event has its own `eventId`. Reusing one with changed content is refused. An omitted amount keeps the earlier price unless the currency changes. If both a deposit and a payment use the same ID, an assignment without a kind or price cannot choose between them. Check `price_signal_id` for the price behind a possible copy even after a correction or a change of deal.

**Check partial returns.** Orbit groups issuer returns for one payment ID by the time they happened and distinguishes deposit from payment. Two returns at different times count separately. If several prices arrive for the same instant, only the latest counts and the balance stays unknown. Check each signal ID and amount in `balance_issues` under `reports`. The issuer may have corrected one return or made two.

An agent report matching a running total of known returns for one issuer, reference, kind and currency appears once in `possible_copies`. Compare all its `refund_total` matches. Orbit cannot identify arbitrary combinations, separate transfers or fees from a statement. Never replay a report.

Check older reviews with the owner too. Earlier versions could mark every receipt attached during an offer or return review as `Joined by a person`. Orbit still honors that saved link. Verify each allocation with the issuer before relying on the balance, especially when the history cannot show which item the person chose.

**Read the balance.** A deal’s `retained` is assigned receipts less assigned returns by currency. A missing amount leaves that balance null. A missing currency makes all balances on the affected deal uncertain. A refund still counts as a return if its receipt is missing, held or on another deal. Reviewing a refund alone cannot assign its receipt. Check `balance_issues`, `unassigned` and `todo` on each deal, then compare the unfiltered view. Never treat an absent balance as zero or ask for a deposit that may already be paid.

**Check for a payout.** If no price matches, Orbit checks incoming money on the agent’s deal. When the reference identifies just one issuer receipt there and it has an assignment and a known amount, only that receipt counts. The agent report stays in Activity and in `possible_copies` with `basis: "deal_reference"` on the match. Check both amounts in `todo` and both signal IDs in `balance_issues` under `possible_payout`. The affected balance stays null. Orbit infers no exchange rate or fee.

A separate bank payment can look like a payout. If several receipts use the reference on that deal, including a receipt in Activity awaiting assignment, differing amounts can still count together. Check `overlap` with the owner. The payout check does not combine refunds. A refund reference different from the receipt ID can also leave the balance unknown. Leave differences unresolved.

Suppose an agent recorded 42,537 US cents from “Till card payments” on one deal. Till reports the same receipt by address, then names a different deal without repeating the price. The business still shows 42,537 received. Only the deal Till named gets credit. A linked return of 10,634 leaves 31,903. A second return of 10,634 at a different time leaves 21,269, even if an agent also reported 21,268 returned. With only an address or an offer, the issuer movements count once for the business and neither deal gets credit.

If the source explicitly names two deals for one receipt, `came_in` counts it once overall and neither deal gets credit. Each deal’s `todo` flags the conflict. Ask the owner to compare both Activity histories with the original receipt and allocation in the payment tool. These events are already linked, so `orbit.sales.join` cannot settle the conflict. Leave the credit unresolved. Do not join, add another payment or refund, change a deal’s outcome or lift a stop.

### Share a stop

Keep each original refusal private at source. Respect it across channels. Share verified stops only under existing authority and check the actual contact and each sender independently.

`POST https://<orbit>/api/v1/signals/<source-id>/stops`, signed the same way. Do both of these:

- Tell Orbit when somebody asked your tool for no more email: `{"stopped":[{"email":"reader@example.com","at":"2026-12-23T04:26:38.000Z"}]}`, up to 50 at once. Screen any existing list before sharing.
- Ask before each letter your tool sends: `{"emails":["reader@example.com"]}`, up to 50 at once. Orbit answers with known stops, for example `{"recorded":0,"known":0,"lifted":0,"stopped":[{"email":"reader@example.com","since":"2026-12-23T04:27:02.118Z"}]}`. Do not write to them. A later booking does not authorize outreach. When Orbit does not answer, wait with letters the company starts.

An empty body `{}` is a connection check. Only stops travel. Permission given in one tool is never passed to another, and a stop that a person at the company has since lifted in Orbit does not come back when it is sent again with its old date. Somebody Orbit simply has no permission to email is not listed: only people who asked are. For an address nobody in Orbit has, Orbit keeps a keyed proof and not the address.

### When somebody is erased

Erasing a contact in Orbit removes these facts with them. Do not rely on matching to catch another ID or address. Screen the source before any further intake. Orbit does not erase anything in the other tool: erase the person there too. Erasing somebody in the other tool does not erase what it already sent here.

## Mail and calendar capture

`/app/capture` starts with one action, a private Orbit address: mail sent, BCC'd or forwarded to it (by Cloudflare Email Routing or signed SendGrid Inbound Parse) is captured with the same rules as a file, a forwarded message counts as coming from the sender it names, and a Gmail forwarding confirmation is shown with its code. A calendar's private iCal link is read about every 15 minutes. Google and Microsoft accounts connect through a guided, one-provider setup at `/app/capture/connect/google` or `/microsoft`. Reviewing proposed changes is its own page, `/app/capture/review`. Capture also takes `.eml` files, an mbox or `.ics` files from the owner's own mailbox and calendar exports. Only items with a participant who is a known contact (exact email) or at a known company (exact domain) are stored; the result says how many were not stored and why. A reply to an Orbit send attaches to its thread, a delivery report for an Orbit send records the bounce, and a reply or booked meeting stops that person's scheduled sends at once. Every other change is a proposal with its evidence that a person accepts, edits or declines. Capture never drafts or sends, and never makes a contact contactable. CONTRACT.md CAPTURE-001 to CAPTURE-007 define it.

## On-screen recipes

Save and compile a fixed form in Settings › Forms, then approve and publish the exact page. A [delegated Business agent](docs/AGENT-DOOR.md#publish-and-renew-an-enquiry-form) can publish or renew under company policy. Choose the new-contact limit and expiry independently or leave them open. Sources embeds that actual public form. An exact matching contact email records `form.submitted` against its linked opportunities. Public form pages allow embedding only from this installation and HTTPS website origins explicitly saved in Settings; private operator pages still refuse framing.

The booking recipe verifies Cal.com's bare hexadecimal `X-Cal-Signature-256` HMAC over the raw body, or Calendly's `Calendly-Webhook-Signature` (`t=...,v1=...`) over timestamp, a period, and the raw body. Calendly signatures have a 180-second tolerance. Cal.com has no signed timestamp header, so Orbit applies a five-minute freshness policy to the signed envelope's `createdAt`. Standard created/cancelled envelopes become booking/cancellation signals. Stable event identities include the Cal trigger, booking UID and invitee email, or the Calendly event and invitee URI. Repeat booking deliveries return 409 without another signal. Unknown invitees remain unlinked for operator review.

Zapier and Make send directly to this installation's `/api/v1/signals/<source-id>/automation` endpoint over HTTPS. The Sources page has separate numbered instructions, direct setup links, the exact URL, copyable authorization values and JSON bodies. Save the source secret in API by Zapier's Static Headers connection or Make HTTP v4's Credentials, using `Authorization: Bearer <source-secret>`. Keep it out of the URL, body and ordinary mapping fields. A hosted Orbit is required: the provider cannot reach an Orbit running only on your computer.

Start with the page's connection-test body, run the provider's test action, then check the latest delivery in Orbit. Success is HTTP 201 with an event ID; this marked test does not change customer scores. Next map the real submission ID, submission time and customer email using the page's field guide, and submit a real form. The contact's timeline should show Form submitted. Unknown customers remain in Unlinked review. Reuse the original submission ID and body on retries. Exact replays return the existing receipt; changed content under the same identity returns a conflict. The automation endpoint uses the same validation, source checks and replay rules as signed ingestion.

Send test event requires a native full-operator session and same-origin request. The server chooses a new event identity, signs with the source's encrypted secret and calls the normal signature-verifying ingestion route. The customer is selected explicitly, defaulting to the most recently added contact. Test signals stay visibly labelled in NOW and customer evidence. They do not grant mail approval.
