# Orbit verification

Run `rer run verify:app` after `rer install`, with Node 22.20.0 and pnpm 10.12.4.
The CLI's `rer verify` also performs its own development, browser and
served-build checks.
Stop `dev` and `preview` first. Verification uses temporary state and never
reads or changes the owner's `.wrangler/state`.

The suite has a hard budget of 200 test cases and qualification flows.
`scripts/verification-inventory.mjs` discovers every `.test` and `.spec` file
under `tests/` and `newtests/`, counts nested cases, the `contract()` wrapper and
every parameter loop expansion, and rejects generators it cannot count.
The emitted-worker program and the explicit full-capacity program each count
as one additional qualification flow. Run the inventory directly to inspect
current counts and files:

```sh
node scripts/verification-inventory.mjs
```

`scripts/verification-plan.mjs` is the one plan for local and CI verification.
GitHub Actions runs its shards in parallel, each sized to about ten minutes from
measured CI times, so a push Verify finishes within fifteen minutes; local
`rer run verify:app` runs them all in sequence:

- `source`: source lock, the first-party RER contract and Base provenance,
  boundaries, manifest, build, deployment-spec drift against the emitted
  Worker configuration, and typecheck.
- `core-0` … `core-5`: isolated D1 product flows, including native identity, step-up,
  reviewed imports, erasure, capture, source setup, reviewed outreach,
  provider outcomes, suppression and delegated authority, balanced by file.
- `runtime`: emitted mail ingress and source-stop flows and the browser journeys.
- `rer-operator-desktop`, `rer-operator-phone`, `rer-operator-small-phone`:
  the complete operator route journey at 1440, 390 and 320 pixels, with an
  independent native installation and fixture for each viewport.
- `rer-operator-actions`: phone navigation, modal confirmations, lifecycle,
  timeline editing, suppression, deletion and duplicate merge controls.
- `rer-checkouts`: onboarding, admission and identity through real `rer`
  commands in a fresh checkout.
- `fold-archive-0` … `fold-archive-3`: current native archive, CLI streaming,
  interrupted job recovery and restore rollback.
- `fold-accepted-main`: one immutable accepted-main archive upgrade journey.
- `fold-domain-0` … `fold-domain-2`: first-run setup, collaborator authority
  (including a Guest's See and edit grant at 1440 and 390), published forms,
  reports and dashboard composition, browser workflows and restart/upgrade preservation, balanced by file. REPORT-002 extends the existing report journey; its larger browser and archive path is weighted separately so it does not put a shard past the routine time budget.
- `journeys`: the README install-and-lifecycle clone journey
  (`tests/rer/journey.test.mjs`), which drives the shipped `rer export`,
  `rer reset --yes`, `rer import` and a second `rer export` and compares their content
  hashes. It runs on every push, release tags, the nightly schedule and local `rer run verify:app`.

Every retained test file is discovered and scheduled exactly once. The final
aggregate requires every shard on the current commit, reconciles individual
completion events against runner totals and Playwright collection IDs, and
checks the actual total against the source inventory and budget. Failed,
skipped, focused, missing and duplicate cases fail verification. Evidence is
uploaded even on failure. No product tests run as part of build or deploy.

The October 2026 reduction removed duplicate repository, composition, SDK/socket
and historical-lineage probes. Retained cases keep their assertions. The test
budget prioritizes public HTTP, browser and CLI journeys and high-stakes data,
authentication, erasure, restore and exact reviewed-send boundaries. It does not
claim exhaustive coverage of every contract sentence.

`verification/` contains ignored execution output. A full invocation or standalone
shard starts with an empty output directory, refusing to delete any tracked file.
Save receipts before another invocation. Historical reports and screenshots live only in Git history; they are
never current evidence. Actual completion events are written to
`verification/core-results.jsonl`, with the run summary in
`verification/ci-summary.json`.

Contract-name mapping remains available separately with `pnpm run report:contract`.
Its report can identify unmapped or failed clauses; test names alone do not prove
release acceptance. Routine Verify uses execution results and the test budget,
not exhaustive clause-name mapping as a pass gate.

Operator accessibility scans keep script-disabled preview frames in scope. Their
injected audit callbacks use Node's real timers through the browser driver, while
the original iframe DOM and sandbox remain intact. Analyses fail after 45 seconds.

Browser tests use isolated D1 state and the built Worker. They cover native
access, records and settings, sources and unmatched replies, notifications,
stale drafts, exact AI previews, desktop/mobile layouts, keyboard operation and
automated accessibility. The README CLI journey covers setup, native email-link
confirmation, first-run setup before hydration, state custody, reset refusal and
an export/import/export round trip. Today's brief and meeting plans also run
through native and delegated APIs and the browser at 1440 and 390 pixels.

Fixtures and controlled provider responses stay in tests. `rer dev` never seeds
customer records. Local test sessions use `tests/support/test-auth.ts` or Base's
email-link lifecycle; production has no fixture sign-in shortcut. Prior-auth
upgrade coverage keeps operator IDs, access rows and delegation. Test provider
responses do not establish actual provider delivery.

Before release, run the explicit full qualification:

```sh
pnpm run verify:release
```

This runs the routine plan, then the unchanged
`tests/performance/records-capacity.ts` full declared-capacity search, archive
roundtrip and erasure program. It retains its search latency, complete hashes,
foreign-key, D1 observation, revocation and erasure assertions. Fresh capacity
artifacts and actual completion are required. Routine verification records this
qualification as pending. GitHub workflow dispatch with `release` enabled runs
the same command and retains its evidence.

Read [ACCEPTANCE.md](ACCEPTANCE.md) and the handover before interpreting a passing
suite as a release. Hosted installation, real mailbox access, actual customer
mail, hosted restore and owner acceptance require their separate receipts.
`tests/acceptance/hosted-outreach.mjs` sends real mail and requires an explicitly
authorized origin and private provider inputs; it is never an ordinary local test.

CAPTURE-010 keeps its one existing provider scope/rule/correction/custody case in `tests/core/capture-mail-rules.test.ts`; the other provider cases remain in `capture-providers.test.ts`. No case is added or removed. The plan weights the extended case at eleven minutes from its local execution and updates the mapped-form, record-mail, browser and populated-upgrade weights from their measured local paths, preserving the same shard counts and test budget.

Current-install archive fixtures use the production folded generation and streamed reader. The transfer erasure case preserves its export/paused-stream and uploaded-restore assertions in consecutive passes because Records admits one retained transfer at a time. Failure triggers are installed before upload and armed by a runtime-control row, so the immutable schema fence remains exercised.

## Late acceptance and repeat enquiries (PROSPECT-006)

Local run at `2026-12-21T02:47:43Z`

The built Worker compared signed `orbit.prospects.list`
with `supplyReach` and `orbit.forms.submissions` with `cohort` on the same
disposable D1. The person and opportunity appear twice across two sources.
The opportunity mail store holds the first email and the record mail store
holds the email approved after the repeat.
Four verified replies cite both messages, the newer only, the older only,
and the newer only. The older acceptance occurred before the replies.

Counts below are matched / ambiguous / unmatched signals. Each row held
for both the full and repeat-only windows, including one-row pages on the
fixed build. The base was `f91d159c833bff88e0ba6e54a2be12fd7e94e818`.

| Older acceptance recorded | Base prospects | Base forms | Fixed prospects | Fixed forms |
| --- | --- | --- | --- | --- |
| At inclusive `asOf`, after all four replies | 3 / 0 / 1 | 2 / 1 / 1 | 2 / 1 / 1 | 2 / 1 / 1 |
| One millisecond later | 2 / 0 / 2 | 2 / 1 / 1 | 2 / 1 / 1 | 2 / 1 / 1 |

In `supply-reply-links.mjs`, the mixed reply with one missing acceptance
now counts as ambiguous. The test requires one ambiguous signal, zero
unmatched or matched signals, zero replying deals and an empty reply page.
`reply-attribution.mjs` checks the two newer matches and all four verified
signals in the form cohort. With timely acceptance, the older reply also
counts in the full window (3 / 1 / 0). Removing the acceptance link gives
the same results as the future receipt, including both comparison guards.
Changing the older RFC ID makes the mixed reply unique (3 / 0 / 1) and
invalidates both guards. Moving the last deal link past the cutoff leaves
1 / 1 / 1. Restoring the link at the cutoff restores 2 / 1 / 1. Current
suppression withholds prospect evidence (0 / 0 / 0) and flags the form
history (2 / 1 / 1). The tests use a local mail edge and arrange retained
source, clock and link variations with the Worker stopped.

The new regression exited 1 against the base Worker. The focused checks below
exited 0 on the correction. This run used Node 22.20.0 and the builder's
Linux child reaper. The authoring lock step followed staging the edits.
Omit that step to verify an existing checkout.

```sh
export PATH="$HOME/.toolchain/node_modules/.bin:$PATH" COREPACK_HOME="$HOME/.corepack" npm_config_ignore_scripts=false
"$HOME/reap" corepack pnpm@10.12.4 install --frozen-lockfile
mkdir -p "$HOME/.orbit-tmp"
export TMPDIR="$HOME/.orbit-tmp" WRANGLER_SEND_METRICS=false WRANGLER_LOG=error
"$HOME/reap" corepack pnpm@10.12.4 run build:app
"$HOME/reap" corepack pnpm@10.12.4 run typecheck
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/reply-attribution.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/supply-reply-links.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/supply-reach.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/form-repeat.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/form-threads.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/form-first.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/outreach-history.mjs
"$HOME/reap" node src/base/contract-docs.mjs check
"$HOME/reap" corepack pnpm@10.12.4 run agent:surface
"$HOME/reap" corepack pnpm@10.12.4 run check:boundaries
"$HOME/reap" corepack pnpm@10.12.4 exec node node_modules/@runeditrun/rer/bin/rer.mjs check --profile first-party
"$HOME/reap" node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock
"$HOME/reap" corepack pnpm@10.12.4 run source:check
git diff --check
git diff --cached --check
```

These local synthetic checks cannot establish complete history, live
delivery or hosted behavior. No full suite or live restore was run. To undo,
suspend comparisons and resolve pending approvals, pause traffic and jobs,
back up privately and rehearse the base build on a disposable copy. Keep the
store, migration ledger, approvals, receipts, audit, erasure and suppression
records and access controls intact. Discard prior cursors, versions and
snapshots. No migration, backfill or replay is needed. Verify retained records
and access before resuming. Keep affected comparisons suspended on the base
because it can give false credit.

## Narrow workflows on a large sales book

Use Node 22.20.0 from the repository root. The focused proof starts the built
Worker on loopback with a fresh migrated D1, signs synthetic Business requests
in memory, uses the native owner session and refuses outbound requests.

```sh
export COREPACK_HOME="$HOME/.corepack" npm_config_ignore_scripts=false
corepack pnpm@10.12.4 install --frozen-lockfile
corepack pnpm@10.12.4 run build:app
corepack pnpm@10.12.4 run typecheck
WRANGLER_LOG=error corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-pages.mjs
node src/base/contract-docs.mjs check
corepack pnpm@10.12.4 run agent:surface
corepack pnpm@10.12.4 run source:check
git diff --check
```

The proof saves a draft with `orbit.workflows.save_draft` and reads active
versions with `orbit.workflows.list`. Only the native owner previews and
activates. It checks one eligible historical snapshot behind 1,120 newer
events and one eligible contact beyond 1,120 nonmatches. After two unchanged
passes, the contact's workflow field history must contain exactly one write.
A second fixture extends the book to 3,360 earlier IDs and tests interruption,
stale inputs, ties, private activities, approval and hourly limits.

For a manual synthetic trial in **Settings → Workflows**, choose the scheduled
contact trigger, zero stale days and one exact job title. Set a private field.
The editor follows the same native requests as the proof.

1. POST `{}` to `/api/workflows/{id}/preview`. While `complete` is false, POST
   `{"continuation":"<returned value>"}` to that same route. Each continuation
   is single-use. A 409 requires a fresh preview. Only a finished scan returns
   a `previewId`. Check all changes, errors and approval counts. The separate
   `historyCoverage` describes the retained 30-day journal. Earlier history
   cannot be inferred. Historical entries are dry runs only.
2. After review, POST `{"previewId":"<reviewed ID>"}` to
   `/api/workflows/{id}/activate`. Use an isolated installation with only the
   synthetic rules active. POST `{}` to `/api/workflows/process` repeatedly
   and read `/api/workflows/records/contact/{contactId}/history`. Each pass
   evaluates up to eight pages of 160 candidates per schedule, with fewer
   when planning work fills the pass. Subsequent passes resume by record ID.
   One version can trigger once per record per UTC day. No missed days run.
3. To undo on the retained store, pause the active version with POST `{}`
   to `/api/workflows/{id}/pause`, inspect `GET /api/workflows/runs/{runId}`
   and use POST `{}` to `/api/workflows/runs/{runId}/undo` for reversible
   internal writes. Respect skipped edits and do-not-contact decisions.
   For code rollback, stop workers and timers, take a private snapshot and
   return to the previous code with the same store. There is no migration.
   Keep receipts, approvals, revocations and erasure history. Leave the
   affected rules paused until a fresh complete review is possible.

The result limit is 1,000 qualifying records and 1,000 qualifying events.
An oversized saved scan is refused. The proof does not qualify broad related
record fan-out or hosted capacity. Append `--single-contact` to concentrate
all 1,120 linked activities on the contact erased at the end of the proof.

## Native contact erasure with many activities

After the pinned install and `build:app` above, run these from the seed root.
Each command starts the emitted Worker with a fresh local D1. All contact
and note writes go through the signed-in Records API. The fixture uses the
signed Business door for event and search checks and refuses network egress.

```sh
export WRANGLER_LOG=error
corepack pnpm@10.12.4 exec tsx tests/agent-door/contact-erasure.mjs --activities=442
corepack pnpm@10.12.4 exec tsx tests/agent-door/contact-erasure.mjs --activities=443
corepack pnpm@10.12.4 exec tsx tests/agent-door/contact-erasure.mjs
corepack pnpm@10.12.4 exec tsx tests/agent-door/contact-erasure.mjs --activities=443 --preview
corepack pnpm@10.12.4 exec tsx tests/agent-door/contact-erasure.mjs --activities=1120 --preview
corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-pages.mjs --single-contact
```

The default is 1,120 notes, zero import jobs and zero workflow versions.
Every run requires a confirmed HTTP 200 deletion. After restart the contact,
activities and snapshots must be gone, the anonymous audit and event positions
must survive, and a cursor on the erased contact must advance to the neighbour
without replay. `--preview` adds a native review before deletion and requires
409 on the old preview and no fresh matches after restart. If DELETE fails,
the test first checks the retained data for partial changes, then fails.

On `95f300e1` a name-only contact passes at 442 notes and fails at 443 with
HTTP 500 `IMPORT_D1_REQUEST_LIMIT`. These are local observations for this
fixture. The record creation and each note produce a receipt through
`orbit_native_record_event` in migration 0074. The adapted Base helper from runeditrun/base #978 groups
up to 20 five-cell event guards or 50 redactions per statement. It checks
exact membership and row contents before advancing the checkpoint. The
redactions and native deletion share one final batch. Earlier import-copy
withdrawal is separate. Import Kit still limits the operation to 1,000
statements including reads. Large rows and other related data can exhaust
that budget earlier. These local examples do not establish hosted capacity.
