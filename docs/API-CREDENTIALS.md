# Read deals with an API credential

Sign in as the installation owner, finish first-run setup and add at least one deal. The same controls are available on your local Orbit and on your hosted installation.

## Issue a credential

1. Open **Settings › Integrations** and choose **New API credential** under **API access**.
2. Enter a name and choose the principal, an active full operator whose current deal access limits the credential. You can choose the installation owner.
3. Search for deals and select the ones the integration needs. Choose at least one readable field and an expiry of 1–90 days.
4. Choose **Issue credential**. Save the one-time secret in your integration’s private credential store, then choose **Done**.

The API access panel lists each credential’s state, principal, scope and expiry. To replace a secret, choose **Rotate** and confirm. The replacement has the same scope and expiry, and the previous secret stops working immediately. To withdraw access, choose **Revoke** and confirm. Orbit displays secrets only when issuing or rotating.

## Read from an integration

Send requests to your own Orbit installation with the header `Authorization: Bearer <secret>`. Use `GET /api/rest/v1/deals` to list permitted deals and `GET /api/rest/v1/deals/<deal ID>` to read one deal. Omit `fields` to read the credential’s selected fields or pass a comma-separated subset, such as `?fields=title,expected_close_at`. Each deal contains its ID and the requested fields. The scope in Settings links to each selected deal, whose URL ends in its ID.

The readable fields are `title`, `stage_id`, `value_cents`, `company_id`, `expected_close_at`, `owner_id` and `products`. The close date is a timestamp or null, the owner is an Orbit operator ID or null, and products are the names saved in the deal’s buying context. Native edits appear on the next read.

The credential stays within its issuing installation, workspace, selected deals and fields, and its principal’s current access. A missing, expired or revoked bearer credential returns HTTP 401. An operation, record or field outside the credential’s scope returns HTTP 403.

## Native administration API

The installation owner can also manage credentials through `/api/v1/settings/api-credentials` with a native session. Mutations require the installation’s same-origin `Origin` header.

- `GET /api/v1/settings/api-credentials` lists credential metadata.
- `POST /api/v1/settings/api-credentials` requires `name`, `principalId`, `operations`, `recordIds`, `fields` and one expiry input. Pass `expiresAt` as a future UTC ISO timestamp within 90 days, or `expiresInDays` as a whole number from 1 to 90 measured from the server’s current time. Use 1–100 existing deal IDs and at least one field. The Settings form issues `deal.read`. The API also accepts the separate `deal.create` and `deal.update` operations.
- `POST /api/v1/settings/api-credentials/<credential ID>/rotate` and `/revoke` each require a body with the current `revision`. Issue and rotation return `{ credential, secret }` and revocation returns `{ revoked: true }`.

Invalid inputs return HTTP 400. If the API returns HTTP 409, reload the current metadata and review the principal, deal scope or credential revision before trying again.
