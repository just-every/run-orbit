# Orbit managed mail through a company domain

Business relay handoff · 0.4.55 · 5627bb3ad0e4f7c2a53fcf19d198edf4c1758c71 · Mon Dec 21 09:40:35 UTC 2026 (`date -u`)

**Preserve the exact RFC Message-ID.** A managed receipt can thread the next approved send and match a signed delivery event. Orbit cannot join an event by the managed request's `messageKey` alone. Without a valid receipt, the relay has no demonstrated return path from that field to Orbit's local delivery ID. Keep answers and unattended work suspended.

## Reproduce on this branch

Use an empty local checkout with Node 22.20.0, Corepack and no company configuration. Run in Bash from the root. On a host without child reaping, prefix each Corepack command with the host's child reaper. The test creates disposable local D1, seeds an operator session and three synthetic deals, closes the DB proxy, then starts the emitted Worker on loopback. Only the outbound HTTPS service is faked. No setup answers, provider account, browser or running dev server needed.

```bash
export npm_config_ignore_scripts=false WRANGLER_SEND_METRICS=false
corepack pnpm@10.12.4 install --frozen-lockfile
corepack pnpm@10.12.4 run build
corepack pnpm@10.12.4 run typecheck
export NODE_ENV=test WRANGLER_LOG=error WRANGLER_WRITE_LOGS=false
corepack pnpm@10.12.4 exec tsx --test tests/launch-runtime/managed-relay.test.ts
corepack pnpm@10.12.4 exec tsx --test --test-concurrency=1 tests/core/{outbound-boundaries,launch-reply-authority,launch-reply-sender,launch-reply-ambiguity,sendgrid-outcomes,capture-intake}.test.ts
node src/base/contract-docs.mjs check
corepack pnpm@10.12.4 run agent:surface
corepack pnpm@10.12.4 run source:check
git diff --check
```

**Builder results.** Install, build, typecheck, the new Worker journey (1/1 from empty D1), contract, surface, source and diff checks exited 0. The core command exited 1 cold. All seven fixtures hit the existing 60-second Wrangler setup timeout before assertions, including the opt-out case run alone.

The same core command with a builder-local `NODE_OPTIONS="--require=$HOME/prepare-d1.cjs"` prefix exited 0 (7/7). That setup copied only the empty migrated `v3/d1` into each new disposable fixture directory immediately before Wrangler checked migrations. It used all 93 migrations prepared once with `node node_modules/wrangler/wrangler-dist/cli.js d1 migrations apply DB --local --config wrangler.jsonc --persist-to "$TMPDIR/bench"`. No shared test, timeout or assertion changed. The new journey runs its own full migration command and needs no preload.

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

A 202 missing a valid ID leaves `delivery-unknown` without a provider receipt. A subsequent signed delivered event carrying only the message key cannot settle it. Reconcile before any resend. Managed 408, transport uncertainty and 5xx are also uncertain by code. The exercise distinguishes 422 (failed) from 429 (scheduled with retry time). Neither is a recipient stop.

## What can return today

### Delivery events

POST `/api/v1/mail/events/relay` with a distinct destination `RER_MAIL_RELAY_SECRET` (at least 32 characters). Sign fresh Unix seconds, a dot and exact body bytes with HMAC-SHA256. Send `x-rer-mail-timestamp` and `x-rer-mail-signature` (v1 prefix, equals sign and lowercase hex). Wrong identity or ten-minute-old signature gives 401. The five-minute window applies to authentication. Keep the original event clock on delayed reports.

The direct `/api/v1/mail/events/sendgrid` route requires its own `SENDGRID_WEBHOOK_PUBLIC_KEY`. Both accept SendGrid-shaped arrays (at most 1,000 items and 1 MiB). See [provider routes](../src/core/features/outreach/provider-routes.ts).

```json
[{"sg_event_id":"bounce-1","event":"bounce","type":"bounce","timestamp":1800000000,"email":"second@outside.test","rer_product":"orbit","sg_message_id":"<mail3@sender.test>"}]
```

[Event matching](../src/core/features/outreach/provider-events.ts) first uses nonempty `rer_delivery_id` against the local idempotency key. Only when absent can `sg_message_id` match the exact stored provider ID. Supply `rer_product: orbit` (without product only a ULID-shaped delivery ID passes the gate). Wrong product, key alone, or key substituted as delivery ID even alongside the right receipt can give **200 and a fresh last-event time with no match**. Verify message state, timeline and contact.

The event email is required but does not select or validate the bound recipient. There is no installation comparison in this lookup. Never reuse ingress authority across installs.

Keep `sg_event_id` unique and stable, including across direct and relayed events in one store. Preserve the item on replay. A changed payload for a recorded ID is a conflict. The timeline labels even relayed events `sendgrid`. The built test sends an hour-old occurrence under a fresh signature and checks one `provider.bounce` entry with separate `occurred_at` and local `recorded_at`.

A deferred report leaves work scheduled. A bounce marks the message bounced, but only type `bounce` on that event suppresses and cancels. A `bounce` with type `blocked` leaves the contact contactable and deferred work scheduled. Unsubscribe, group unsubscribe and spam report also stop the recipient. Dropped means failed.

### Threaded replies

POST `/api/v1/mail/events/reply` requires SendGrid Inbound Parse identity (`SENDGRID_PARSE_PUBLIC_KEY`). Like direct events, sign timestamp immediately followed by exact raw bytes using P-256/SHA-256, with `X-Twilio-Email-Event-Webhook-Timestamp` and `X-Twilio-Email-Event-Webhook-Signature` (base64 DER). The same multipart body signed only with relay HMAC gets 401.

Send multipart (256 KiB limit) with `from` (one sender consistent with any raw From), `subject`, `text`, `headers`. Include a stable new Message-ID such as `<answer@outside.test>`, valid Date and References or In-Reply-To containing the unchanged receipt. [Matching](../src/core/features/outreach/reply-matching.ts) checks both saved and current recipient and agreement among known thread contexts. Mixed deals hold for review. Preserve automation headers such as `Auto-Submitted: auto-replied`. Only the genuine matched reply cancels the tested follow-up. It leaves the contact contactable.

### Separate sources

[Capture](../src/core/features/capture/intake.ts) can read native mail files, connected mail or configured tagged forwarding (Worker email handler, or Parse-signed `/api/v1/mail/capture` with raw `email` and exact tagged `envelope.to`). Delivery reports need original Message-ID and recipient. Permanent and transient reports differ in suppression. Capture can stop work even for a known sender held for review.

[Signals](../src/core/features/ingestion/routes.ts) at `/api/v1/signals/:source` require an independently configured enabled source, `X-Orbit-Timestamp`, `X-Orbit-Signature`, stable `eventId` and ISO `occurredAt` for standard signed JSON. They can carry customer evidence and stops, without providing managed receipt settlement. None of these paths accepts managed send authority as inbound proof.

## Shared work before any live exercise

Bind installation, authorized sender domain, single recipient, stable submission identity and final RFC ID together at the relay. Return the actual ID on acceptance and preserve it on the delivered message. Ensure responses reach an authenticated receiving mailbox. Agree how lost receipts and provider IDs that differ from RFC IDs map back to a durable local send. Preserve event identity, occurrence, receipt and routing evidence. Establish separate inbound verification and reply routing. Quarantine ambiguous or foreign evidence. Never guess a join by address or adopt trust from a receipt.

Only synthetic loopback is covered. No proof of domain ownership, DNS, signing or alignment, external delivery, provider ID behavior, live callbacks or isolation between two hosted stores. Undo by reverting this test, note, docs index entry and corresponding source lock together. Retain the existing store, receipts, schedules and suppression history. No migration, reset, replay, capability rotation or permission change is needed.
