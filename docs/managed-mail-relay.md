# Orbit managed mail through a company domain

Native return handoff · sl-orbit-returns-1 · base `c92844149d4f8aec0232dacf6a620d0651135619` · Mon Dec 21 10:41:54 UTC 2026 (`date -u`)

**Keep answers and unattended work suspended.** A verified callback can report an exact delivery match. Neither an HTTP 200 nor a managed acceptance proves delivery or a human response. The managed send does not save a return mailbox. A direct SendGrid send also lacks an immutable copy of its original Reply-To. Their Parse replies therefore remain unattributed even when the sender, visible destination and RFC ID look right.

## Receiver contract

The authenticated POST response retains `accepted: true` for transport compatibility. Read **every** zero-based result in input order, one for Parse and none for an empty batch. No contact, message, header, event ID, address, hash, reason or content is returned.

```json
{"accepted":true,"results":[{"index":0,"outcome":"pending"},{"index":1,"outcome":"applied"}]}
```

| Outcome | What the installation writer can record |
| --- | --- |
| `pending` | Evidence without a settled join, such as a managed key alone, a provider ID without a receipt, or a bound reply before acceptance. Disposition unknown. |
| `unlinked` | No usable identity, unsupported product, ambiguous thread or missing route evidence. Disposition unknown. |
| `conflict` | Inconsistent identity, multiple originals or changed evidence under an occupied event ID. Retain the original. |
| `applied` | Evidence committed once for one original. This can be a deferred event, a historical fact or typed automatic mail. It makes no independent claim about delivery, suppression or human authorship. |
| `duplicate-of-applied` | Identical applied receipt. No new effects. |

Retain the input position, stable event identity, fingerprint of the submitted item, original occurrence, local receipt clock and outcome together in the authorized private record. Never infer settlement from last-event time. A structural validation failure rejects the request. A persistence failure returns 503 and earlier items may already have committed. Keep the disposition unknown without positive evidence. No callback schedules another submission.

Delivery hashes cover the existing schema-parsed JSON item including extra fields. Preserve the field order and values. Parse hashes cover all form values, including repeated values and file digests, independent of generated boundaries. The same ID across direct and relay shares a receipt. Parse reserves the `reply:` namespace and hashes the incoming Message-ID. Blank and reserved delivery event IDs are invalid. Applied receipts retain the existing digest format. Held receipts use `pending:`, `unlinked:` or `conflict:` before the digest in the same immutable ledger. Repeating a hold leaves it held, even after a later send settles. Changed evidence records a conflict without overwriting the receipt. A legacy Parse receipt without a surviving matching linked signal cannot certify prior application. No reconciliation bridge or automatic promotion is present.

## Managed request and receipt

The test binds `MAIL_PROVIDER=rer`, `MAIL_FROM` on `sender.test`, `MAIL_RELAY_URL`, synthetic `MAIL_API_KEY` and HTTPS `AUTH_ORIGIN`. A new send requiring a link can be refused without that origin.

[Approval and submit](../src/core/features/workbench/routes.ts) use the exact saved revision and recipient-time preview. [Orbit](../src/core/platform/managed-outbound-mail.ts) supplies the configured sender and delivery identity locally. The [shared serializer](../src/base/modules/mail/src/adapters/rer/index.mjs) POSTs JSON to the configured HTTPS relay with bearer authentication. The relay must resolve the installation and authorized company sender from that authentication. The body supplies neither identity, From, Reply-To, delivery ID nor a caller-selected Message-ID.

| Exchange | Inert example or field type |
| --- | --- |
| First send, saved opt-out off | `to` = `first@outside.test`, `subject` = `First`, `text` = `Reviewed text`, `messageKey` = string formed from `orbit:` and lowercase SHA-256 hex of the local idempotency key (normally draft ID plus colon and revision) |
| Accepted receipt | HTTP 202 with `{"messageId":"<Case.1+sale@sender.test>"}`. Stored as both provider and thread ID. Acceptance alone proves no delivery. |
| Next approval on the same deal and contact | Separate message key. Both `references` and `inReplyTo` equal `<Case.1+sale@sender.test>` including case and brackets. |
| Saved opt-out on | Also `listUnsubscribe` (one angle-wrapped HTTPS capability string), `listUnsubscribePost` (boolean true). Append `\n\nUnsubscribe: ` and the same link to text. Preserve both list headers and footer. Off omits all three. |

GET displays a confirmation without changing state. POST the form field `List-Unsubscribe=One-Click` to the original installation capability without an operator session. The built check sees the scheduled follow-up cancelled with no further submission. [Outbound boundaries](../tests/core/outbound-boundaries.test.ts) also covers settings changed after approval, foreign origins, repeated POST, held and already claimed work, stale dispatch and another recipient still sending. This stop cannot recall mail already submitted.

A 202 missing a valid ID leaves `delivery-unknown` without a provider receipt. A subsequent signed delivered event carrying only the message key cannot settle it. Hold for reconciliation without resending. Managed 408, transport uncertainty and 5xx are also uncertain by code. The exercise distinguishes 422 (failed) from 429 (scheduled with retry time). Neither is a recipient stop.

## What can return today

### Delivery events

POST `/api/v1/mail/events/relay` with a distinct destination `RER_MAIL_RELAY_SECRET` (at least 32 characters). Sign fresh Unix seconds, a dot and exact body bytes with HMAC-SHA256. Send `x-rer-mail-timestamp` and `x-rer-mail-signature` (v1 prefix, equals sign and lowercase hex). Wrong identity or ten-minute-old signature gives 401. The five-minute window applies to authentication. Keep the original event clock on delayed reports.

The direct `/api/v1/mail/events/sendgrid` route requires its own `SENDGRID_WEBHOOK_PUBLIC_KEY`. Both accept SendGrid-shaped arrays (at most 1,000 items and 1 MiB). See [provider routes](../src/core/features/outreach/provider-routes.ts).

```json
[{"sg_event_id":"bounce-1","event":"bounce","type":"bounce","timestamp":1800000000,"email":"second@outside.test","rer_product":"orbit","sg_message_id":"<mail3@sender.test>"}]
```

[Delivery matching](../src/core/features/outreach/delivery-match.ts) checks the union of ordinary and record mail before testing the recipient. Use `rer_product: orbit`. The legacy exception permits an absent product only with an uppercase ULID delivery key. Supply the exact local idempotency key in `rer_delivery_id` or the exact stored provider ID in `sg_message_id`. A bare or suffixed variation of an RFC receipt does not match. Preserve brackets and case. An exact delivery key may accompany the first provider ID when the original has none, as on direct SendGrid acceptance. An existing different provider ID or an ID pointing at another row always conflicts.

The event email must equal the saved recipient under Orbit's trim and lowercase rule. No alias, plus-tag removal or tie-breaking by recipient. An optional `smtp-id` must equal the stored thread ID. A supplied managed `messageKey` must equal the digest derived from the matched local delivery key. Neither field alone establishes a join. No tenant identity is inferred from these fields. Isolate ingress authority per installation.

A matched report keeps provider occurrence and local recording times separately on the timeline under `sendgrid`. Late or equal-time terminal reports cannot replace an existing newer or equal-time terminal fact. Accepted or delivered work can advance to delivered, bounced or failed as before. A deferred report leaves follow-up alone. A bounce of type `blocked` does not suppress. Permanent bounce (type `bounce`), unsubscribe, group unsubscribe and spam report independently stop the verified recipient, even if an older report cannot change delivery state. A conflicting callback cannot clear a stop. An unattributed report makes no contact change.

### Threaded replies

POST `/api/v1/mail/events/reply` requires SendGrid Inbound Parse identity (`SENDGRID_PARSE_PUBLIC_KEY`). Like direct events, sign timestamp immediately followed by exact raw bytes using P-256/SHA-256, with `X-Twilio-Email-Event-Webhook-Timestamp` and `X-Twilio-Email-Event-Webhook-Signature` (base64 DER). The same multipart body signed only with relay HMAC gets 401.

Send multipart (256 KiB cap) with one `from`, subject, text and headers including one new Message-ID and one valid Date. Any raw From must agree. [Parse attribution](../src/core/features/outreach/parse-return.ts) also requires all of the following.

- One signed Parse `envelope` field with exactly the JSON fields `from` (one address agreeing with the sender) and `to` (one-element address array). Any form To and raw To must each be single and agree. Visible headers and sender-provided authentication claims never supply the route.
- One distinct bracketed parent across References and In-Reply-To, matching exactly one original in both stores combined. Repeating that ID is fine. Mixed or unknown additional parents stay unlinked, including on the same deal.
- A saved `mailbox_address` matching the destination, a current contact email and original recipient matching the sender, an accepted, delivered or bounced original, and a single native acceptance at or before the mail Date. Whole-second dates can precede a fractional-second acceptance and will then be held.

The connected mailbox path stores the reviewed sending mailbox used as From without a Reply-To override. The synthetic controls exercise that retained address contract. Do not substitute current configuration, a domain, a subject, a From header or a relay receipt for a missing binding. Signed envelope evidence describes the provider's reported route and sender. It cannot establish control of a real mailbox or authenticate a person. Keep automated indicators intact. Automatic replies remain nonhuman signals, including when unlinked. Other held replies remain in native review without automatic human credit, cancellation or permission changes. Existing explicit operator review is separate.

### Separate sources

[Capture](../src/core/features/capture/intake.ts) can read native mail files, connected mail or configured tagged forwarding (Worker email handler, or Parse-signed `/api/v1/mail/capture` with raw `email` and exact tagged `envelope.to`). Delivery reports need original Message-ID and recipient. Permanent and transient reports differ in suppression. Capture can stop work even for a known sender held for review.

[Signals](../src/core/features/ingestion/routes.ts) at `/api/v1/signals/:source` require an independently configured enabled source, `X-Orbit-Timestamp`, `X-Orbit-Signature`, stable `eventId` and ISO `occurredAt` for standard signed JSON. They can carry customer evidence and stops, without providing managed receipt settlement. None of these paths accepts managed send authority as inbound proof.

## Evidence still required before installation

Require private evidence binding the installation and isolated verifier to the approved sender, exact recipient, stable local submission, managed key, provider ID and final transmitted RFC ID. Obtain a durable original return destination and proof of the provider's actual routing and sender verification guarantees. Require examples of real callback identity formats, lost-acceptance reconciliation, duplicate and delayed ordering, isolation across installations, automatic classification and independent one-click and complaint stops. No real provider, DNS, delivery, external identity, installed trust or hosted isolation was exercised. This work grants no new authority.

## Retained-store undo

Suspend callback traffic and jobs. Preserve a private tested backup and the source revision. Revert this change and its source lock together to the base above while retaining both message stores, receipt and conflict rows, held evidence, capabilities, schedules, audit and suppression history. There is no migration. The old reader treats tagged receipts conservatively as different hashes and lacks these admission checks and response fields. Keep ingress isolated on backout. Do not clear stops, requeue work, replay held items, rotate capabilities or resend mail.

## Local proof

[Mail ingress](../tests/launch-runtime/mail-ingress.test.ts) runs [managed relay](../tests/launch-runtime/managed-relay.ts) inside the existing registered journey. The emitted Worker uses disposable D1 and loopback with a synthetic relay network edge. The controls distinguish unbound real serializer receipts from separate synthetic originals with saved return mailboxes. They check exact redacted response shapes, mixed batches, duplicate IDs across stores, bare IDs, sender and destination disagreement, conflicting threads, early, automatic and delayed evidence, identical and changed replays, suppression, schedules and one-click GET versus POST. A second store covers direct signatures, limits, bounce history and Chromium permission review.

The old wrong-address unsubscribe and contradictory provider ID now have explicit refusal assertions before the exact positive controls. The old header-only managed reply stays held. Valid mailbox-bound controls still require cancellation, contact isolation, stale drafts, notices and record obligations. A thread naming two recipients on one deal no longer receives human credit. Existing Capture authority is independent. Other integrations that only post headers, including older synthetic reviewer journeys, need original routing evidence before they can expect human attribution.

Run from the seed root with the Cloud reaper, Node 22.20.0 and pnpm 10.12.4. The planner and inventory count 198 cases plus two qualifications (200/200). No full suite or CI run.

```bash
export PATH="$HOME/.toolchain/node_modules/.bin:$PATH" COREPACK_HOME="$HOME/.corepack" npm_config_ignore_scripts=false
p(){ "$HOME/reap" corepack pnpm@10.12.4 "$@"; }
p install --frozen-lockfile
p exec playwright install chromium --only-shell
mkdir -p "$HOME/tmp"
export TMPDIR="$HOME/tmp" WRANGLER_SEND_METRICS=false
p run build
p run typecheck
node --import ./scripts/verify-plan.mjs scripts/verification-ci.mjs --plan
node scripts/verification-inventory.mjs
node src/base/contract-docs.mjs check
p run agent:surface
p run check:boundaries
export NODE_ENV=test WRANGLER_LOG=error WRANGLER_WRITE_LOGS=false NODE_COMPILE_CACHE="$HOME/node-cache"
p exec tsx --test --test-concurrency=1 tests/launch-runtime/{mail-ingress,mail-body-transport}.test.ts
# Additional exact-key and pre-acceptance controls in the same registered journey
p exec tsx --test tests/launch-runtime/mail-ingress.test.ts
p exec tsx --test --test-concurrency=1 tests/core/{launch-reply-authority,launch-reply-ambiguity,launch-reply-sender,sendgrid-outcomes,launch-provider-conflicts,outbound-boundaries,capture-intake}.test.ts
p exec tsx --test --test-concurrency=1 --test-name-pattern='OUT-017 record mail|OUT-007 OUT-009|OUT-002 OUT-005|SIGNAL-009 shared provider|OUT-002 OUT-007|NOTIFY-001 assigned owners' tests/core/{signals-outreach,outreach-limits,assistance}.test.ts
unset NODE_ENV WRANGLER_LOG WRANGLER_WRITE_LOGS NODE_COMPILE_CACHE
# Stage the reviewed paths before locking.
node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock
git add sources.lock.json
p run source:check
git diff --check
git diff --cached --check
```

**Local results · Mon Dec 21 10:54:24 UTC 2026.** All commands above exited 0. The two emitted Worker journeys passed 2/2. The additional mail-ingress run passed 1/1 with the exact managed key and pre-acceptance cases. The seven core files passed 11/11 and the filtered public journeys passed 7/7, including record-mail archive restore and erasure. These are synthetic local results only. The full suite, signed reviewer journeys, deployment, installation and external delivery were outside this check.
