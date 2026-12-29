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

## Delegated activation across policy changes

**Local proof on 2026-12-21 02:38:10 UTC (`date -u`).** With Node 22.20.0
and pnpm 10.12.4 the repaired Worker passed **14,228 of 14,228** installed
conformance points. The frozen install, builds, typecheck, four focused
Worker cases, surface, contract, manifest, boundaries, build spec, source
and diff checks all exited 0. All 57 original tool declarations and 83
journey steps remain. The additional standard read uses the existing
preview and record-read scopes. The outreach case confirmed those workflow
scopes cannot send. The large-book test recorded one edit and one reversal
on the reopened store, including repeated undo. This proof used synthetic
local installations and network fixtures only. It excludes live trust,
hosted scheduling, provider delivery and the full suite.

The shared build uses `tests/agent-door/conformance-clock.mjs` with the
installed verification kit (rer 0.2.250). On
`75e3bb8257dc56c8a409b8eb0fe8f44bb968bb2e`, the command exited 1 with
13,124 of 13,126 points passing. It reproduced both failures from Verify
50709924935, job 156478243314. During `blocked:live`, the kit adopts a new
signed policy after preview. Orbit checked the old policy sequence during
classification, before the door could return `policy_blocked`. This failed
`BASE-AGENT-007.1.blocked.live.activate_workflow`. Restoring autonomous
policy advances the sequence again. In the kit's `policy-phases.mjs`,
`refreshBlockedRetryArgs` repeats only directly referenced reads.
`workflows.preview` writes the paged review, so its old ID alone produced
`revision_conflict` at `BASE-AGENT-007.phase4`.

The journey keeps that write and adds a signed read of the same completed
plan. The owner API must show the exact version active, then paused with
no run. The live retry must use a new read decision. The focused tests
check that the blocked call leaves the draft unchanged, that stale,
unrelated and fabricated decisions cannot start it and that a fresh read
admits the same-key retry. They also check a new sequence at the same
revision, changed contacts, incomplete scans, cross-manager access, local
Pause between ticks, erasure and queued Cron work.

The kit's `injectionArgs` also rereads prerequisites after activation,
then uses the original write arguments and key to test injected fields.
The first rerun caught a refusal on that read and an incorrect assumption
in the new native check that `activeVersion` was an object. It is a number.
For an exact consumed preview the read now checks the native activation
audit and standing authority and returns status only. The injection and
replay assertions still run.

Run the verifier separately from Worker tests. Its weekday clock temporarily
changes the built entry point and restores it on exit. The commands below
use the same Linux reaper as the large-book proof. The first verifier
invocation reproduced the failure on the base. Run the remaining checks
with the Orbit changes in place.

```sh
export PATH="$HOME/.toolchain/node_modules/.bin:$PATH" COREPACK_HOME="$HOME/.corepack" npm_config_ignore_scripts=false
"$HOME/reap" corepack pnpm@10.12.4 install --frozen-lockfile
mkdir -p "$HOME/.orbit-tmp"
export TMPDIR="$HOME/.orbit-tmp" WRANGLER_LOG=error
# Base reproduction
"$HOME/reap" corepack pnpm@10.12.4 run build:app
"$HOME/reap" corepack pnpm@10.12.4 exec node tests/agent-door/conformance-clock.mjs
# Candidate
"$HOME/reap" corepack pnpm@10.12.4 exec tsx scripts/agent-surface.ts
"$HOME/reap" corepack pnpm@10.12.4 run build:app
"$HOME/reap" corepack pnpm@10.12.4 run typecheck
"$HOME/reap" corepack pnpm@10.12.4 run agent:surface
"$HOME/reap" corepack pnpm@10.12.4 run check:boundaries
"$HOME/reap" corepack pnpm@10.12.4 run check --profile first-party
"$HOME/reap" corepack pnpm@10.12.4 run check:manifest
node src/base/contract-docs.mjs check
"$HOME/reap" corepack pnpm@10.12.4 exec rer build
"$HOME/reap" corepack pnpm@10.12.4 exec node scripts/publish-deployment-spec.mjs --check
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-delegation.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-authority.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-custody.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-conversation.mjs
"$HOME/reap" corepack pnpm@10.12.4 exec node tests/agent-door/conformance-clock.mjs
git diff --check
# Stage reviewed source changes before locking.
node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock
git add sources.lock.json
"$HOME/reap" corepack pnpm@10.12.4 run source:check
git diff --cached --check
```

For retained-store undo, use the pause and native run undo procedure
below. Preserve audit decisions and the installation's revocations.
Before reverting this change, pause delegated work and drain outstanding
approvals. The prior code cannot verify a recheck. Keep the store, take a
private snapshot with jobs stopped and require a new full preview.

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

Run from the repository root with Node 22.20.0. Each case runs the built
Worker on loopback with a fresh migrated D1. The Business signer and native
owner are synthetic. The workflow cases refuse outbound requests. Conversation
cases accept only the test mail transport at the network edge.

**Local proof on 2026-12-21 01:48:10 UTC.** On base
`f91d159c833bff88e0ba6e54a2be12fd7e94e818` with the changes below,
the frozen install, build, typecheck, eight Worker cases, surface,
boundary, contract, source and diff checks exited 0. The first
between-tick Pause check found an activation still running after resume.
The fix withdraws delegated authority on local Pause. A repeated restart
also exposed proxy readiness ahead of the Worker. The fixture now checks
`/health` on the reopened store. Two subsequent large-book runs each
recorded one scheduled edit and one native undo. These are local results.
Hosted Cron delivery, live trust, provider delivery and the full suite
were outside this check.

The Linux builder used a child process reaper at `$HOME/reap`. Omit that
prefix on hosts that reap exited children automatically.

```sh
export PATH="$HOME/.toolchain/node_modules/.bin:$PATH" COREPACK_HOME="$HOME/.corepack" npm_config_ignore_scripts=false
node -v
corepack pnpm@10.12.4 --version
"$HOME/reap" corepack pnpm@10.12.4 install --frozen-lockfile
mkdir -p "$HOME/.orbit-tmp"
export TMPDIR="$HOME/.orbit-tmp"
"$HOME/reap" corepack pnpm@10.12.4 run build:app
"$HOME/reap" corepack pnpm@10.12.4 run typecheck
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/first-sale.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/deal-proposals.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-delegation.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-authority.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-custody.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-pages.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/workflow-conversation.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/prospect-conversation.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/conversation-guards.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/conversation-enquiry.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/website-enquiry.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/enquiry-consent.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/form-withdrawn.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/first-email-yes.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/evening-yes.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/returned-mail.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/source-results.mjs
WRANGLER_LOG=error "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/switch-on.mjs
"$HOME/reap" corepack pnpm@10.12.4 run agent:surface
"$HOME/reap" corepack pnpm@10.12.4 run check:boundaries
"$HOME/reap" corepack pnpm@10.12.4 run check --profile first-party
node src/base/contract-docs.mjs check
"$HOME/reap" corepack pnpm@10.12.4 run source:check
git diff --check
git diff --cached --check
```

After a source change, stage the reviewed files including new tests and run
`node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock` before
`source:check`. Stage the refreshed lock as well.

- `workflow-delegation.mjs` exercises the [signed manager calls](docs/AGENT-DOOR.md#review-a-scheduled-workflow).
  It inserts 2,700 nonmatching contacts before the target, checks the
  incomplete preview and the saved Cron cursor, then restarts the Worker.
  The third scheduled pass changes Europe/Paris to UTC. A second complete
  scan must leave one event, one run and one attributed edit. After manager
  pause and restart on that store, native run undo restores Europe/Paris.
  Repeating undo and restarting again must leave one reversal.
- `workflow-authority.mjs` checks scope and sponsor refusals, exact approvals,
  contact and permission changes, unscheduled triggers, mixed actions and
  non-trigger targets. A new draft leaves its predecessor active. Native
  replacement, signed revision change, consent revocation and Pause stop
  delayed edits. Business Stop also blocks a waiting field approval.
- `website-enquiry.mjs` signs enquiries as another website tool would. The agent
  starts at `orbit.enquiries.list`, answers once, and the tool reads its outcomes
  by its own ids. It covers the documented signatures, an enquiry with only the
  required fields, missing consent, another source's ids, replay, changed content, opt-out, an ambiguous address, two open deals, approval,
  a source switched off while approval waits, unmarking and Business Stop.
- `enquiry-consent.mjs` sends the same enquiry with different agreed words: a
  reply line, a marketing line, both, the older sentence and other wording. It
  checks that someone who only asked a question gets one answer and no
  researched email, that an email in a loaded send log since they asked
  stops an unapproved answer, and that an enquiry asking to be left alone gets none.
- `form-withdrawn.mjs` withdraws, edits and replaces Orbit’s own forms after
  people asked through them. Each gets one answer. Nobody does whose answers were
  stopped with the page, who refused, was erased or saw only a marketing checkbox.
- `first-email-yes.mjs` walks the owner’s yes to first emails: No, a lasting yes,
  taking it back, one email only, and the policies that decide by themselves.
  `evening-yes.mjs` moves the clock: the owner answers at night or over the
  sending limit, and the email leaves once later or is stopped.
- `returned-mail.mjs` returns emails the agent sent, once told by the agent and
  once as the returned email itself, and closes a published form by a policy
  change. The deal must reach NOW, the wrong address must be stopped, and the
  owner and agent must both hear about the form.
- `source-results.mjs` records spend and job costs and compares sources by week.
  `switch-on.mjs` loads past sends and reads the plan before sending is on.
- `workflow-custody.mjs` distinguishes bearer expiry from signed policy expiry.
  It checks erasure, agent revocation and prevention of chained effects.
  Removing the sponsoring owner through native handover stops a queued run.
  Local Pause followed by resume between ticks must withdraw the preview
  and retire the active delegation while leaving native rules active.
- `workflow-conversation.mjs` checks that the combined workflow scopes
  cannot send a first email or continue a conversation. Scheduled job-title
  changes invalidate both waiting approvals without changing signed policy.
  Undo restores the titles. Neither prior eligibility claim becomes usable
  again. The one earlier, separately approved message is the only request
  to the local mail sink. The conversation cases also cover reply identity,
  delivery uncertainty, native competition, withdrawal of an enquiry,
  Stop and revoked consent.

The separate `workflow-pages.mjs` proof saves a draft with
`orbit.workflows.save_draft`, reads active versions with
`orbit.workflows.list` and uses the native owner's preview and activation
routes. It checks one eligible historical snapshot behind 1,120 newer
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
   Before code rollback, pause every delegated rule and confirm there are
   no outstanding delegated runs or approvals. Earlier code does not
   enforce the manager grant at dispatch. Stop workers and timers, take a
   private snapshot and return to the previous code with the same store.
   There is no migration.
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

## Owner recovery after a lost workflow response

Original candidate evidence below describes the owner changes tested on
0.4.55. The combined 0.4.56 build also checks the signed review path.

See [the manager and owner procedure](docs/AGENT-DOOR.md#recover-a-lost-activation-response).
Use a disposable local installation. These journeys use the built Worker,
local D1, native owner claim and session, synthetic signed Business
settings and MCP calls. They discard the activation body at the client.
Only the test network boundary rejects outbound requests. No store inspection
or repair supplies a result. The empty restart callbacks reopen the same
store. Teardown disposes it even on assertion failure.

- `workflow-owner.mjs` runs unchanged on 0.4.54 (`e6e60405`), the original
  0.4.55 (`5627bb3a`) and this branch. It correlates the original completed
  audit row with the private request key and workflow, then checks the
  version and write through native reads. Same-manager replacement consent
  cannot inherit a preview, recheck, keyed result or pause. A three-second
  bearer expires before the due time. The edit still occurs exactly once.
  The owner pauses, reopens the store and undoes the run twice, leaving a
  single reversal. Separate cases withdraw a pending activation, stop a
  queued edit before due time, add another matching contact, revoke the
  originating consent via signed policy and finally apply signed Business
  settings with `detached: true`. Only the latter closes both grants.
- `workflow-owner-match.mjs` requires this branch. It exercises the
  owner-only preview match, including a pending manager pause, signed
  policy expiry, a renamed newer draft, a retired field approval and a
  delayed run. It checks the projection's field allowlist, refused bearer
  and wrong evidence, immediate closure, stale approval refusal and
  preservation of another active version. It checks the contact again
  after due time, restart, Cron and native processing. The delays are
  fixture choices. Production checks can span many minute ticks.

### Local reproduction

Run from a fresh checkout at each revision with the pinned environment.
The standard journey commands after building are `pn exec tsx
tests/agent-door/workflow-owner.mjs` and on the candidate also `pn exec
tsx tests/agent-door/workflow-owner-match.mjs`, using this Bash function.

```bash
export PATH="$HOME/.toolchain/node_modules/.bin:$PATH" COREPACK_HOME="$HOME/.corepack" npm_config_ignore_scripts=false
pn(){ "$HOME/reap" corepack pnpm@10.12.4 "$@"; }
node -v
pn --version
pn install --frozen-lockfile
mkdir -p "$HOME/.orbit-tmp"
export TMPDIR="$HOME/.orbit-tmp" WRANGLER_LOG=error
pn run build:app
```

The original .55 direct run exited 1 in the fixture's 60-second Wrangler
migration setup, before assertions. Disabling logs and increasing V8's
semi-space alone also timed out. For this builder only, use a disposable
test directory outside each checkout with a 180-second setup allowance.
Keep the repository fixture and every migration, assertion and application
file unchanged. Run from the corresponding seed root so Wrangler uses
that build. The comparison used a detached worktree created with
`git worktree add --detach "$HOME/orbit54" e6e6040534b3bd1e6bcc073acc494ae054de1338`.
The .55 comparison ran before rebuilding with the branch changes.

```bash
export WRANGLER_SEND_METRICS=false WRANGLER_WRITE_LOGS=false NODE_COMPILE_CACHE="$TMPDIR/node-compile-cache"
export NODE_OPTIONS="--max-semi-space-size=128" NO_COLOR=1
make_journey_dir(){
  mkdir -p "$1/tests/support" "$1/tests/agent-door"
  ln -s "$PWD/node_modules" "$PWD/src" "$PWD/package.json" "$1/"
  cp tests/support/{forms-worker,available-port}.ts "$1/tests/support/"
  sed 's/timeout:60000,/timeout:180000,/' tests/support/isolated-database.ts > "$1/tests/support/isolated-database.ts"
  cp tests/agent-door/workflow-lab.mjs "$1/tests/agent-door/"
  cp "$HOME/run-orbit/tests/agent-door/"workflow-owner*.mjs "$1/tests/agent-door/"
}

# In the .54 worktree
make_journey_dir "$HOME/j54"
pn exec tsx "$HOME/j54/tests/agent-door/workflow-owner.mjs"
# At the .55 base with the new proof files
make_journey_dir "$HOME/j55"
pn exec tsx "$HOME/j55/tests/agent-door/workflow-owner.mjs"
# In the candidate checkout
pn run build:app
pn run typecheck
pn exec tsx "$HOME/j55/tests/agent-door/workflow-owner.mjs"
cp tests/agent-door/workflow-owner-match.mjs "$HOME/j55/tests/agent-door/"
pn exec tsx "$HOME/j55/tests/agent-door/workflow-owner-match.mjs"
pn run agent:surface
pn run check:boundaries
pn run check:manifest
node src/base/contract-docs.mjs check
# Stage reviewed edits and both journeys before locking
node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock
git add sources.lock.json
pn run source:check
pn run check --profile first-party
git diff --check
git diff --cached --check
```

**Local results, Mon Dec 21 08:43:57 UTC 2026 (`date -u`).** Node 22.20.0 and pnpm
10.12.4. The frozen installs, three builds, common journey on all three
builds, extended owner journey on the candidate, typecheck, surface,
boundaries, manifest, contract documents, lock, source, first-party and
both diff checks above exited 0 with the documented setup allowance.
No existing assertions changed. The journeys finished with no active
workflow, disposed the Worker and used no provider. These are HTTP and
scheduled-handler checks. Browser interaction, hosted timing, live trust,
release signature verification, a simultaneous commit race, a UTC day
rollover and the full suite were outside the proof.

For code rollback, first stop the target and check the retained store for
outstanding approvals, queued work and completed changes. Use the verified
run's native undo if authorized and reconcile any skipped fields before
returning to the base code. No schema change is needed. The base retains
the paused state but lacks the exact owner match and pause control.
Do not restore a pre-pause snapshot or reactivate as part of rollback.

## Signed buyer-request review

Original review candidate tested 2026-12-21 09:42:40 UTC on top of
`5627bb3ad0e4f7c2a53fcf19d198edf4c1758c71`. Node 22.20.0 and pnpm
10.12.4. The signed Worker journeys use disposable migrated D1 and
synthetic data with network fixtures at the edge. No live trust, provider
delivery, full suite, CI or operational rollback was tested.

- `form-threads` now checks 50 newer events displacing three replies,
  one-row discovery, current consent between pages, exact pair, absent
  text on metadata, equal .1 and .100 receipts, distinct .101, reversed
  occurrence order, late storage and late contact link.
- `form-first` compares discovery before and after a dated second deal
  link and after current restriction, alongside the held sensitive read.
- `outreach-history` checks both stores, revocation between pages,
  unchanged old reads after adding an undated contact link, delayed and
  post-cutoff reports, conflicting outcomes and disputed provider identity.
  Duplicate acceptance fixtures now carry native recipient and rendered
  copy so the duplicate assertion exercises independently backed receipts.
  The ID-only fixture remains unknown even with the new association.
- `conversation-guards` checks a real signed conflicting reply against
  the earlier read and withholds disputed text. The generated conformance
  journey adds a standard paged read under the existing signals scope.

The commands below exited 0 except the two indicated verifier runs. Both
exceeded ten minutes and failed during native fixture preparation. The
verifier hides the underlying error. With a larger Node young generation
the same verifier finished in 9m33s with **14,336/14,336** points passing.
No changes to proof lifetimes, tests in the kit or application clocks.

```sh
npm install --prefix "$HOME/.toolchain" --registry=https://registry.npmjs.org --no-audit --no-fund node@22.20.0
export PATH="$HOME/.toolchain/node_modules/.bin:$PATH" COREPACK_HOME="$HOME/.corepack" npm_config_ignore_scripts=false
orbitpn(){ "$HOME/reap" corepack pnpm@10.12.4 "$@"; }
node -v
orbitpn --version
orbitpn install --frozen-lockfile
mkdir -p "$HOME/.orbit-tmp"
export TMPDIR="$HOME/.orbit-tmp" WRANGLER_SEND_METRICS=false WRANGLER_LOG=error
orbitpn exec tsx scripts/agent-surface.ts
orbitpn run build
orbitpn run typecheck
orbitpn exec node tests/agent-door/conformance-clock.mjs # exit 1, replay and unpair
orbitpn exec tsx tests/agent-door/form-threads.mjs
orbitpn exec tsx tests/agent-door/outreach-history.mjs
orbitpn exec tsx tests/agent-door/form-first.mjs
orbitpn exec tsx tests/agent-door/conversation-guards.mjs
orbitpn run build
orbitpn exec node tests/agent-door/conformance-clock.mjs # exit 1, unpair
NODE_OPTIONS=--max-semi-space-size=64 orbitpn exec node tests/agent-door/conformance-clock.mjs
orbitpn run agent:surface
"$HOME/reap" node src/base/contract-docs.mjs check
orbitpn run check:boundaries
orbitpn run check --profile first-party
# Authoring only, after staging reviewed changes
"$HOME/reap" node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock
git add sources.lock.json
orbitpn run source:check
git diff --check
git diff --cached --check
```

For retained-store undo, suspend reviews, isolate pending approvals,
pause jobs and ingress, reconcile prior effects and back up privately.
Rehearse the base on a disposable copy. Keep both mail stores, receipts,
link evidence, audit, grants, stops, erasures and migration history intact.
Discard cursors and decision inputs. Verify access and records before
resuming. On .55 require independent evidence as described in the
[manager guide](docs/AGENT-DOOR.md#review-a-buyer-request-without-sending).
No migration, link reconstruction, replay or resend is needed.

## Receipts and returns by deal

Use only invented books in the isolated fixtures. After the pinned build,
run the allocation cases and the emitted Worker journey.

```sh
"$HOME/reap" corepack pnpm@10.12.4 exec tsx --test --no-test-only --test-concurrency=1 tests/core/signals-outreach.test.ts
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/sales-facts.mjs
```

The Worker receives a receipt and a return from the agent and the issuer
in both orders. Before and after restart all four reports stay in Activity.
The assigned deal retains 31,903 US cents from 42,537 received and 10,634
returned. The journey also checks independent banks, a correction, a
deposit awaiting assignment and the difference between reviewing a held
receipt and reviewing its return.

Compare the business, both deal filters and the deal records after a
receipt is assigned elsewhere. The assignment adds no money. Each deal
shows the excluded report and its issuer evidence. Two returns of 10,634
leave 21,269 even when the agent reports their total first or last. The
Worker also checks that a lone return and a split across deals leave the
movements visible and the affected balance unknown. For a possible fee or
currency conversion, only the issuer receipt counts. Check both original
amounts, the excluded report, the unknown balance and the record after restart.

## Leads from other tools

`tests/agent-door/lead-continuity.mjs` plays an agent that brings enquiries
from other tools into the emitted Worker: people at public mail providers, a
known person asking again, unknown prices and fits, corrected meetings, an
answered reply, a refund and a refusal. Read access alone cannot record
the refusal. After restart a new source claiming eligibility still cannot
revive either a stopped contact or a refused address with no contact.

```sh
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/lead-continuity.mjs
```

## Thirty letters

`tests/agent-door/letters.mjs` reads and answers thirty invented letters in
English, German and Spanish on the emitted Worker: plain stops, polite refusals,
ordinary sentences with “not”, anger, absence notes, clients with a new subject
and clients silent for two months. It prints what the agent could do with each,
then checks that no stop was missed. `letters-script.mjs` holds the letters. The
script plays the customers, and the owner once to link a letter that starts its
own thread. English also tries people who withdrew marketing, who have email or a
stop in the history from another CRM, and whose letter nobody has linked. Run the languages side by side after `build:app`, about a minute:

```sh
for language in en de es; do
  "$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/letters.mjs $language &
done; wait
```

`tests/support/reply-reading-proof.ts` holds the stop sentences themselves. Add a
sentence there when one is missed. `tests/core/launch-reply-sender.test.ts` runs it.

`tests/agent-door/whole-thread.mjs` answers a customer from one read of the draft
with its whole thread, before and after the deal is won. It checks that an older
read answers nothing after a new letter or an edit, that a letter on a hidden
deal withholds the whole thread, and that a refusal names the latest email.

```sh
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/whole-thread.mjs
```

## Working sales week

`tests/agent-door/sales-week.mjs` plays five days of an invented company's
sales agent on the emitted Worker: 40 leads from four sources, six quiet
deals, six replies and a Friday report. `week-script.mjs` holds the people,
dates and prices. The script plays the owner's part (handing over lists) and
the customers' part (signed replies). Mail stops at a local edge. The clock
is moved, so the week always starts on a Monday after today. After
`build:app` it takes about a minute:

```sh
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/sales-week.mjs
```

## A request answered a month later

`tests/agent-door/held-answer-month.mjs` takes seven enquiries that arrive on a
Saturday, has the company hold the agent's answers for a person, and moves the
clock. A yes 29 days later sends each answer once through a synthetic company
relay, also when it is given twice and when the relay's first answer is lost. A
do-not-contact mark or a departure at the relay while the request waits means
nothing is sent. No and a retired key close the request at once, and after 30
days a yes does nothing. It takes about two minutes after the build:

```sh
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/held-answer-month.mjs
```

## Moving in from HubSpot

`tests/agent-door/move-in.mjs` takes an invented company of six off HubSpot on
a Friday and works its next week in Orbit on the emitted Worker. The company,
its mess and the page each export file rests on are in
`tests/fixtures/hubspot-faro`. The script compares every deal, its value, close
date and stage, the open tasks and every person’s permission with what the
company had, saves the next step for the 40 people halfway through a sequence,
and tries to write to someone who should not be written to. It plays the owner’s
part (approving the team and the plan) and the customers’ part (the form). Most
of its time is the import itself: allow about six minutes.

```sh
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/move-in.mjs
```

## Saved HubSpot and Pipedrive pages after erasure

On 2026-12-29 UTC, local D1 stores used the same migrations and frozen
dependencies at all three revisions. Only the provider HTTP responses were
simulated. The upgrade journey uses operator routes to import two stopped
people with notes, change one primary address, erase that person, then save
partial and complete pulls and dry runs on 0.4.72. Each mixed pull contains
a new ID and primary, the former primary as a secondary, a linked note and an
ordinary customer with a note.

From a frozen installation on Node 22.20.0, with the two historical commits
available locally, run the following in Bash. The last argument enables the
before comparison against the pre-repair writer on separate synthetic stores.
Both modes run the upgrade, isolated return, forward check and an independent
clean replacement for each connector.

```sh
proof=$(mktemp -d "$HOME/orbit-saved.XXXXXXXX")
mkdir "$proof/old" "$proof/base"
git archive 34589f9deb4f421daaea4713116469109981168e | tar -x -C "$proof/old"
git archive e5012ca199dfe6746ed2748c4fb38a084ee2b9bc | tar -x -C "$proof/base"
ln -s "$PWD/node_modules" "$proof/old/node_modules"
ln -s "$PWD/node_modules" "$proof/base/node_modules"
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/manual/saved-crm-upgrade.ts "$proof/old" "$proof/base"
"$HOME/reap" corepack pnpm@10.12.4 exec tsx --test --test-concurrency=1 tests/core/{crm-import-erasure,contact-erasure,signals-outreach}.test.ts
```

At `e5012ca1`, both connectors reported four input rows and zero erased rows,
created a stopped contact and its note, and retained the former address in
decoded originals. A separate withdrawn review left 24 HubSpot pages or nine
Pipedrive resources. The HubSpot comparison deliberately includes an extra
returned field that 0.4.72 did not request. The routine test also uses a
provider returning only selected properties.

On the candidate, check one matched row per mixed pull, zero remaining pages
or resources for those pulls, zero chunks for their unstarted reviews and no
new provider requests on refusal. The other review keeps its original bytes
and fingerprint. The upgrade case separately includes an already applied
copy. Its job, evidence and native stop stay for reconciliation. The clean
review takes two surviving contacts and two notes to three of each. Return
to the previous reader only on this same isolated current store, without a
restore, re-apply or undo. An old alternate without a retained mark still
needs source screening. Neither this exercise nor a missing property
establishes live provider coverage.

For HubSpot, compare an old partial pull with no secondary in the returned
properties against one paused just before the contacts request. A saved
omission stays unknown. Resuming the queued request should select
`hs_additional_emails` alongside `email`, `firstname` and `hs_email_optout`
in this fixture and refuse the matching page before saving it. Pipedrive
requests `/api/v2/persons` with `limit` and `cursor` and reads the returned
`emails` array.

The clean replacement starts on a new store with the candidate doing the
erasure. Repeat the changed ID once with the former primary and once with the
alternate known at erasure. Both should be refused. Then supply only the
screened person and their note. After reopening, check two stopped people,
one note each and no erased history in the decoded originals.

Run the two existing connector journeys separately from the upgrade stores.
The Pipedrive revocation check first verifies refusal of a page containing
the erased person, then refusal of a deal still linked by person ID.
It uses a screened replacement without that person, deal or either related
note for the revocation itself.

```sh
mkdir -p .cache
journeys=$(mktemp .cache/crm-journeys-XXXXXXXX.mts)
cat > "$journeys" <<'JS'
import {launchFixture} from '../tests/support/launch-fixture.ts';
import {hubspotApiFlow} from '../tests/support/hubspot-api-proof.ts';
import {pipedriveApiProof} from '../tests/support/pipedrive-api-proof.ts';
for(const journey of [hubspotApiFlow,pipedriveApiProof]){
 const store=await launchFixture();
 try{await journey(store);console.log(journey.name,'passed');}
 finally{await store.dispose();}
}
JS
"$HOME/reap" corepack pnpm@10.12.4 exec tsx "$journeys"
```

## Intake and the next seller

Use new local stores and the emitted Worker. Only the test transports should
receive messages. Run the Worker journeys one at a time.

```sh
"$HOME/reap" corepack pnpm@10.12.4 exec tsx --test --test-concurrency=1 tests/core/{launch-suppression,capture-erasure,crm-second-loading}.test.ts
"$HOME/reap" corepack pnpm@10.12.4 build
for journey in intake-erasure lead-delivery website-enquiry returned-mail sales-facts lead-continuity; do
  "$HOME/reap" corepack pnpm@10.12.4 exec tsx "tests/agent-door/$journey.mjs" || exit 1
done
```

- Check an erased address on the published form and in list preview and
  creation. Acknowledging the form or omitting a row creates no contact.
  Separately, typing a new opportunity creates a **new** stopped contact.
  Reopen and check the contact itself. A repeated creation must conflict.
- For the same message, report a full mailbox followed by a permanent failure.
  After reopening both mail stores, check **Do not contact**, the permanent
  diagnostic and the two audit entries. Neither repeat should send a message
  or record a personal refusal.
- The signals test above hands an answered reply to another seller. After
  29 days and a restart, narrow NOW by owner, stage and band. The original
  completion stays attributed, a duplicate conflicts and a fresh reply appears
  once. Check separate bookings and late changes through both the meeting
  ledger and signed calendar. The card and dated handoff must use the same
  evidence. Earlier reports stay in Activity.

For the Worker version of the same-store check, keep the extracted 0.4.72
source from the CRM rehearsal. Build it separately. The journey makes an old
CSV review, switches to the candidate, rejects the old apply, then loads only
the screened control. The old Worker reads the counts once on that same store.
It must not apply or undo anything on return.

```sh
(cd "$proof/old" && "$HOME/reap" corepack pnpm@10.12.4 build)
"$HOME/reap" corepack pnpm@10.12.4 exec tsx tests/agent-door/intake-erasure.mjs --prior-config="$proof/old/dist/server/wrangler.json"
```
