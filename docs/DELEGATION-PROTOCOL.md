# Delegation protocol

Orbit's connected applications speak `rer-delegation/1`. This page is for people writing such an application; owners connect one with [Connected applications](CONNECTED-APPLICATIONS.md).

Every call below is under `/api/delegation/v1/` on the Orbit installation's own origin. After the token exchange, each call carries `Authorization: Bearer <access token>`; cookies give no authority here. Every call rechecks the delegation's scope, expiry and revocation, the person it acts as and whether its application is still enabled, so revocation stops reads and writes at once. Responses are JSON and never cached.

## Getting an access token

1. The owner registers the application's client identifier and exact callback URL in Orbit.
2. The application opens `/delegation/authorize` in the person's browser with `client_id`, `redirect_uri` (exactly as registered), `response_type=code`, `state` (16 to 1024 characters), `code_challenge` and `code_challenge_method=S256` (PKCE), `account_id=workspace`, `scope` (space-separated) and `targets` (a nonempty JSON array of distinct, existing target IDs). The application cannot set a duration.
3. The signed-in person reviews the records and actions, chooses **30 days** or **Until revoked** and allows access. Orbit requires fresh proof in that session and redirects to the callback with `code` and `state`. Verify the returned state before exchange.
4. Within 10 minutes the application posts a form to `POST /api/delegation/v1/token` with `grant_type=authorization_code`, `client_id`, `redirect_uri`, `code` and `code_verifier`. The answer is `{access_token, token_type: "Bearer", expires_in, scope}`. The token is shown once. For timed grants, `expires_in` is the remaining seconds and `/identity` returns the original UTC deadline in `expiresAt`. Both values are JSON `null` for **Until revoked**. Honor 401 for either choice. The single-use code, signed Business access and form publication terms retain their own lifetimes.

An application with no callback of its own can use Orbit's (`/delegation/callback`): the owner chooses Connect in Orbit, and Orbit makes the exchange and shows the token to copy.

## Scopes and targets

| Scope | Allows |
| --- | --- |
| `crm.evidence.read` | Reading the selected targets: `/evidence`, `/check`, `/audience`, `/records`, `/brief`, `/plan` |
| `crm.handoff.write` | `orbit.handoff.upsert` through `/effects` on handoffs under selected opportunities |

A target is `opportunities/{id}`, `contacts/{id}`, `companies/{id}`, `signals/{id}` or `opportunities/{id}/handoffs/{id}`. Wildcards, future IDs, search rules and empty selections are refused. The selection has a 48 KiB budget for the URL-encoded `targets` field in compact JSON. The whole native form must fit 64 KiB. Browser and upstream URL limits may be smaller. The native picker posts selections across 25-result search pages.

For either duration, select each related record explicitly, including handoffs, contacts, companies and meeting signals. A new link gives no additional read access. A handoff proposal on a chosen opportunity still requires `crm.handoff.write` and the current source and audience revisions. Read the proposal receipt via `/effects/{operationKey}`. Pre-update grants keep their existing opportunity context, including linked contacts, company and handoffs. Older forms cannot create grants. Reopen consent if a name changes during review or a form is missing its review or duration. Each new approval creates a separate grant. Revoke the old one when replacing it.

## Calls

| Call | Answers |
| --- | --- |
| `GET /identity` | The protocol, installation ID, the person it acts as (`principalId`, `label`), the grant's scopes, targets and expiry, and `capabilities` (`readKinds`, `operations`, `listRecords`, and more). |
| `GET /records?q=&kind=&cursor=&limit=` | The records this delegation may read, by name (below). |
| `GET /evidence?target=` | One selected record's title, text, revision, audience and Orbit link. |
| `GET /check?target=` | The same revision and audience without the text. |
| `GET /audience?target=&operation=` | The Orbit people who can see the record, with `audienceRevision`. |
| `GET /brief`, `GET /plan?target=signals/{id}` | The Today brief and a meeting plan, narrowed to the selected records. |
| `POST /effects` | `orbit.handoff.upsert` with `operationKey`, `target`, `expectedRevision`, `expectedAudienceRevision` and `content`; the same key replays one effect. |
| `GET /effects/{operationKey}` | The receipt and the handoff as it is now. |
| `POST /revoke` | Ends the delegation. |

Optional handoff state on `/evidence` and `/check` is described in [Optional handoff state observations](delegation-record-state.md).

## Listing records by name

`GET /api/delegation/v1/records` needs `crm.evidence.read` and lists only readable targets by kind, ID and name. Start with `?limit=100`, pass each `nextCursor` as `cursor` with the same filters until it is null, then URL-encode the chosen target and call `/evidence?target=…`. The page limit never truncates the grant.

| Parameter | Meaning |
| --- | --- |
| `q` | Optional; keeps names containing this text, ignoring case (up to 200 characters). |
| `kind` | Optional; one of `crm.opportunity`, `crm.contact`, `crm.company`, `crm.signal`, `crm.handoff`. |
| `limit` | Optional; 1 to 100, default 50. |
| `cursor` | Optional; the `nextCursor` of the previous page. |

```json
{
  "provider": "orbit",
  "principalId": "01J…",
  "observedAt": "2026-10-17T10:00:00.000Z",
  "items": [
    { "target": "opportunities/01J…", "kind": "crm.opportunity", "name": "Harbor Ltd renewal" },
    { "target": "contacts/01J…", "kind": "crm.contact", "name": "Dana Reyes" }
  ],
  "nextCursor": null
}
```

A selected record that no longer exists is left out. Read a listed target with `/evidence` before relying on it; the list is a picker, not evidence. `/identity` reports `capabilities.listRecords: true` when the call is available to the delegation.

## Errors

Errors are `{"error": {"code", "message"}}` with these codes: `INVALID_REQUEST` (400), `DELEGATION_INVALID` (401: missing, expired, revoked or replaced token), `SCOPE_DENIED` (403), `NOT_FOUND` (404, also for targets outside the delegation), `REVISION_CONFLICT` or `AUDIENCE_CHANGED` (409), `SOURCE_TOO_LARGE` (413), `UNSUPPORTED_OPERATION`, `UNSUPPORTED_RECORD_STATE_SCHEMA` or `EVIDENCE_NOT_ON_RECORD` (422), and `UNAVAILABLE` (503, for example while Orbit restores an archive). A restore ends every delegation; the owner connects the application again.

## Retained-store rollback

This change needs no schema migration. Existing `delegation_grants.expires_at`
values stay intact. New reviews use opaque `selected-` grant IDs and ongoing grants store the literal `until-revoked`.
The previous Worker compares dates as text and would treat that marker as a
future date. It would also apply its older opportunity permissions to both durations.

Before returning to 0.4.46, stop traffic and jobs, take a private snapshot and
rehearse on a disposable copy. Revoke incompatible grants before starting the
older Worker. Drain every outstanding one-use code, including codes from before the upgrade. Keep the grant rows, approvals, revocations, receipts and CRM data.

```sql
UPDATE delegation_grants
SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE revoked_at IS NULL
  AND (id GLOB 'selected-*' OR expires_at = 'until-revoked');

UPDATE delegation_codes
SET consumed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE consumed_at IS NULL;
```

Confirm those keys return 401 on both `/records` and `/evidence`, a still-current
pre-update timed grant keeps its original deadline and selection, and handoffs and
history remain. Leave revoked rows closed when moving forward. Reconnect with
fresh consent where needed.
