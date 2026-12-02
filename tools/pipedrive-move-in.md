# Move a Pipedrive API export into Orbit

Use a finished Orbit workspace with the source sales team's time zone and currency. Run the move with a current installation-owner session. Back up the destination first if it contains data. Use an empty local copy for the rehearsal.

## Export file

This door reads saved API responses. The separate Pipedrive CSV importer covers contacts, organizations, deals and notes. The file door cannot prepare a roster from a downloaded CSV or XLSX.

Use the documented [Pipedrive API-based export](https://support.pipedrive.com/en/article/exporting-data-from-pipedrive). Save the unedited JSON response bodies from each GET, in page order, inside one file. The outer object holds the source company ID as a string and a `pages` object keyed by endpoint path. For each v2 endpoint, record the cursor used for each GET in a parallel `requestCursors` array keyed by endpoint. Record `null` for the initial GET. Capture the cursor when issuing the request so a missing or reordered response can be detected. Each endpoint’s value in `pages` is an array of its API responses, containing `success`, `data` and pagination where the API supplies it. Leave empty responses empty. Include every page, including the last one. Keep credentials, request headers and the response from `users/me` out of the file.

| Required response paths | Records |
| --- | --- |
| `/api/v1/users` | Company roster and Sales access |
| `/api/v2/pipelines`, `/api/v2/stages` | Pipeline and stage names, source order, stage probability and rot settings |
| `/api/v2/organizations`, `/api/v2/persons` | Companies and contacts |
| `/api/v2/deals`, `/api/v2/deals/archived` | Current and archived deals |
| `/api/v1/notes`, `/api/v2/activities`, `/api/v1/files` | Notes, activities and file metadata |

Include `/api/v2/activityFields` for activities with a priority option. Orbit uses the exported option label for Low, Normal, High or Urgent and reports unresolved options. Other optional paths are `/api/v2/organizationFields`, `/api/v2/personFields`, `/api/v2/dealFields`, `/api/v1/leads`, `/api/v2/products` and `/api/v2/projects`. Request `marketing_status,doi_status` with `include_fields` on Persons when Campaigns is enabled. An absent endpoint cannot establish zero records. Reconcile any data outside this file separately, including standalone suppressions, email history, deal participants, automations and content in Google Drive. See the [Pipedrive API reference](https://developers.pipedrive.com/docs/api/v1) and [archived deals endpoint](https://developers.pipedrive.com/docs/api/v1/Deals#getArchivedDeals).

The importer accepts 2 MB of UTF-8 JSON and 1,000 rows per endpoint. The [synthetic fixture](../tests/fixtures/pipedrive/harbour-research.json) shows the outer file, both API pagination formats and an empty collection.

## Run from the agent

Use the active same-origin session of the installation owner. Each file route accepts the same raw JSON body. Attach the browser session cookie and the exact Orbit origin on mutations. The helper in `scripts/import-pipedrive.mjs` also accepts an existing private Playwright storage-state file from a signed-in owner context. The helper takes the mode, exact Orbit origin, storage-state path and export path. For `prepare`, append the inspected fingerprint, then the approved user IDs. For `inspect` and `preview`, append the same approved user IDs. For `apply`, give the saved JSON preview output in place of the export path. Keep all outputs private.

1. POST the file to `/api/v1/imports/pipedrive/export/inspect`. Use one `full_access` query parameter per source user ID the owner approves for full Orbit Sales access. Read the counts, source IDs, diagnostics and `metadataFingerprint`. Inspect makes no changes.
2. POST to `/api/v1/imports/pipedrive/export/prepare` with the same file and approvals and `If-Match` set to the inspected fingerprint. This applies team and pipeline preparation atomically. Active sellers can sign in normally as active members, with no invitation or activation step. Inactive or unactivated users get disabled historical identities. Existing Orbit identities retain their access and names. A matching role is required for reuse. Orbit never imports Pipedrive permission sets or changes who owns the installation. The owner must choose only people who should have access to all shared Orbit sales records.
3. POST the file and approvals to `/api/v1/imports/pipedrive/export/preview`. Review the exact record dispositions and diagnostics. Each input row has a disposition and a source pointer, and each planned native record has an ID.
4. POST `{ "fingerprint": "...", "confirmed": true }` to `/api/v1/imports/{id}/apply` using the review ID and fingerprint from preview. Repeat while the checkpoint advances and until the job says `completed`. If interrupted, resume that exact review. On completion, Orbit checks the native IDs from its saved review and returns a receipt with carried rows and individual omissions. Reapplying the review checks those IDs again. Import history holds the saved review and supports record undo. Team and pipeline preparation is separate from record undo, so use the restore point if that preparation needs to be reversed.
5. For an unchanged file, repeat against the same company ID. No team or pipeline mutations are needed and an exact current plan reuses its saved review and apply job. Native edits are preserved. Reconcile a changed export with the saved review and inspect rejected changes before applying.

## Mapping and retained source

| Source | Orbit |
| --- | --- |
| Organization | Company name, owner, website and display address. Structured address parts remain in the source. |
| Person | Contact name, primary email and phone, job title, company, owner and supported custom values. Explicit subscribed status can carry contactability. Independent stops win. Missing consent holds new contacts. Secondary addresses and phone numbers are reported. |
| Deal | Opportunity title, company, primary contact, owner, stage, lifecycle, monetary value, close dates and lost reason. Values must match the workspace currency and fit exactly in Orbit cents. Existing native identities are linked without replacing their data. Archived and deleted rows are reported individually. Records need the Pipedrive visibility value 7 (all users), which establishes visibility in a shared Orbit workspace. Other visibility values and missing visibility are reported. |
| Note | Literal text, source author, UTC occurrence instant and all included company, contact and deal associations. HTML stays inert and its display conversion is reported. |
| Activity | Timed task with owner, native links, due instant and completion state. The API due date and time are UTC. Orbit stores the instant and displays it in the workspace time zone. Supported types keep their type, and others are reported as Other. Completion time is available in imported task history. No reminder or outbound action is created. |
| Fields and unsupported entities | Supported scalar values travel as record custom values under source labels, while source field definitions and rules stay in the private source. Files, leads, products and projects are itemized when supplied. Authenticated download links are never opened. |

The import records current IDs, counts and omission reasons without sending anything to imported customers or teammates. Keep the original export and the receipt in the company's private workspace.
