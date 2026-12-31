# Orbit: agent instructions

Orbit is a Run Edit Run seed at just-every/run-orbit with the run site run-orbit.com.
Run commands from the seed root with Node 22 or later. In a package-pinned
seed, `rer VERB` means `npx -y --cache .rer-home/npm @runeditrun/rer@PIN VERB`,
where `PIN` is the exact `@runeditrun/rer` version in `package.json`.

## Launch for review

Run `rer dev` for a local look. It sets up a fresh checkout on its own.
Share the ready address and keep `RER_OPEN`, a sign-in credential, private to
the owner. Stop with `rer dev --stop` before building or verifying.

## Set up for a company

Start from a fresh checkout of the chosen public release. Read `rer-setup.json`
and the seed's notes below. Fill in the declared answers from approved company
records, including the owner's mailbox, and use the seed's defaults where
appropriate. Keep the JSON answers file outside the checkout with mode 0600.
Let rer generate fields the manifest marks as generated.

```sh
rer install
rer setup --answers PATH --non-interactive
rer dev
```

Check the local owner session using `RER_OPEN` and complete the seed's
first-run setup and initial content from the approved answers. Share
`RER_READY` and the verified handover steps with the owner. Share `RER_OPEN`
only privately with the owner. Keep private answers, credentials and links
out of Git and logs. Check source changes from setup for approved public
branding and content. Obtain owner approval before connecting live accounts,
granting agent access, sending real messages, incurring charges or deploying.

## Change, deploy and prove

Read `CONTRACT.md` and the seed notes below. Change the UI, rules, schema or
infrastructure to meet the company’s requirements. Run typecheck, the tests
your change touches and `rer build`. Exercise the affected journeys. CI runs
`rer verify`. Use the owner-approved account and settings for
`rer deploy`. After an authorized deployment, run `rer smoke` against that
environment and check the declared job and its cleanup. Use synthetic records
and local mail sinks during development. The owner handles provider sign-in
and payments.

Every private route and server function checks the native session and role
itself; a route guard is not enough. A lookup by a request-derived name uses
`Object.hasOwn`. Deploy secrets and mail settings go in a private mode-0600
`--env-file`, never in deploy.json or on a command line.

## Take an update

Read the target tag's release notes (RELEASE.json and CHANGELOG.md in a
published seed) and confirm its provenance. Record the current
commit, back up the installation and rehearse restore as described below.
Commit the owner's source changes before creating a separate update worktree.
Replace `vX.Y.Z` with the exact seed release tag:

```sh
git worktree add -b review-update ../seed-update HEAD
cd ../seed-update
git fetch https://github.com/just-every/run-orbit.git refs/tags/vX.Y.Z
git merge-base HEAD FETCH_HEAD && git merge FETCH_HEAD
```

Merge when the release and checkout share Git history. For a managed copy
with separate history, use its documented updater, or review the diff between
the previous and target release and apply it on the candidate. Preserve owner
changes, settings and applied migration files. Rehearse a schema change by
restoring at the old revision first, then switching to the candidate in that
disposable checkout. Run the candidate's `rer install` and `rer setup` with
the same local owner and origin to apply pending migrations. Check the
restored data, sign-in, owner requirements and affected journeys. Stop the app,
refresh the edition source lock if present, then run `rer verify`. Keep the
pre-update source and tested backup together for rollback.

Once the owner approves the cutover, stop the app and take a fresh backup.
For a local install, return to the original checkout and run
`git merge --ff-only review-update`, then repeat the tested install, setup
and sign-in checks there. If the owner branch has changed, reconcile the
candidate and rehearse again. For hosted cutover, follow the seed's
deployment procedure with the approved environment and credentials.

A seed release may already carry its new rer pin. For a separate pin move
with recorded agent-door copies, use a public Base checkout. From the seed
root, run:

```sh
git clone https://github.com/runeditrun/base.git ../base
node ../base/foundation/pin-move.mjs --to VERSION
```

Use the target rer version for `VERSION`. Review the reported edition
migrations and pass `--edition-migration ID` for the ones the owner approves.
Run the seed's door tests. For an edition with a source lock, stage the
reviewed source changes and run `rer run source:lock` if declared, or use
the seed's documented lock command. Run its source check after locking.

## Agent door and data

Keep the shared [agent door](https://github.com/runeditrun/base/blob/main/modules/agent-door/ADOPTING.md)
and its declared conformance journey current with the rer pin. Enforce live
authority, scoped grants and consent at the server. Require native human
approval when the door declares it. Preserve audit and erasure guarantees.

Keep applied migrations byte-for-byte and put schema changes in new numbered
files. Use the product’s signed-in move-in flow to review and reconcile
incoming records.
List new Markdown in `docs/site.json` as a page or GitHub-only file.

## Back up and restore

Stop running dev and preview servers before taking a local backup.

```sh
rer export --output exports/before-change.rer
```

Keep the archive private, encrypted and separate from the installation.
Record its checksum, source revision and rer pin. For a restore drill, make
a separate empty checkout at the recorded revision. Use local-only setup
answers for the drill. Stage a mode-0600 copy of the archive under its
`exports/` and run:

```sh
rer install
rer import --input exports/before-change.rer --yes
rer setup --answers PATH --non-interactive
rer dev
```

Check records, attachments and owner access. Sessions and credentials stay
outside the archive. Before a real cutover, confirm how staff will receive
fresh invites and which provider connections and agent grants require
renewed approval. Keep private settings separately. If recovering an older
archive, follow the seed's erasure policy and use a later erasure journal
with `--journal` when available. Keep the live installation intact during
the drill.

Plain `rer export` backs up the local copy. For a hosted install, use the
seed's documented hosted backup and restore for the correct environment.
Run `rer describe` to inspect the seed's capabilities. Some seeds support
`rer export --target remote` through their adapter.
Verify coverage of databases, files and other durable data before relying
on a hosted backup. A database-only dump leaves object storage behind.

<!-- The sections above are Base's, regenerated from Base's foundation/template/AGENTS.md. Everything below is this seed's own and is kept as it is. -->

## Work on Orbit

Orbit 0.4.79 uses the checks below in place of earlier blanket warnings.
These take precedence over generic setup, scheduled work and restore examples.
Keep `RER_OPEN` private. Local dev also runs a timer.

- On a new installation with no prior erasures, lists can be loaded. The
  business decides when to send under current policy, scope, recipient
  permission and required approvals. These instructions grant no access.
- Before preview or load, remove anyone erased at source, including related
  rows, former and alternate addresses and new IDs. Pause unscreened forms,
  pulls and other intake. Follow the [move key steps](tools/agent-key.md).
  If **Mail me a link** appears on `/agents/keys`, stop. It fails before sending.
- After updating from 0.4.68 or earlier, [check stops once against originals](MIGRATION-RECOVERY.md#check-stops-and-erased-people)
  before sending. Include import undo, earlier send logs, former and alternate
  addresses, every sender and relay. Even without erasures, after a temporary
  then permanent return on one message, verify the actual contact and every
  sender and relay. Earlier reports could say `stopped: true` without a stop.
  Reconcile earlier stops for every address. Never resubmit the reports.
- [Preserve mail decisions](MIGRATION-RECOVERY.md#preserve-mail-decisions).
  Apply 0116 before cleanup or the first updated request. Keep automatic
  contact off when history is uncertain, across the installation if the
  recipient is unknown. Check saved pulls and previously applied records.
  Missing alternate addresses and erased details cannot be inferred.
- Check the reply ID and completion in Activity after a handoff. A new
  reply can still need an answer. Match the source and booking ID before
  relying on the latest meeting change. Keep earlier cancellations.
- Use one opaque request key per intent. After interruption, inspect the
  destination. Never retry an uncertain write or use a new key to resolve it.
- Keep affected or uncertain recipients paused. Preserve every refusal and
  original evidence privately. Leave ambiguous replies to the owner even with
  `can_answer: true`. Never retry, change channels, recreate a person, reset a
  stop or infer consent. A bounce alone cannot prove refusal.
- Isolate updates and reconciliation after merges or erasures. Reads can
  change history. Have the owner [check Workflows first](MIGRATION-RECOVERY.md#check-workflow-history)
  and compare deal Activity with one updated writer on the current store.
  Keep old writers stopped and agents, timers, **Process due runs**, imports
  and decisions paused during reconciliation.
- [Reconcile reports through 0.4.70](MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid).
  Read `orbit.sales.list` without filters. Check each issuer, payment ID,
  explicit deal ID and linked refund. Verify older grouped reviews with the
  issuer. Activity alone gives no credit. `came_in` includes `unassigned` once.
  Compare `possible_copies` with the originals for corrections or another bank.
  With `more: true`, evidence can be missing. Never add successive `since` totals.
  Check each deal’s `retained` after returns by currency. A return alone cannot
  assign its receipt. Leave unknowns and conflicts unresolved. Do not join,
  record again, chase payment or credit a campaign.
- Refresh Lead sources after later payments or refunds. Compare payments uses
  the same wins and costs as booked net. Check originals for repeated Activity,
  missing links, possible copies and payout conflicts. Leave gaps open.
- For wins without a source, read `noRecordedSource.retained.amountCents`
  and each week's retained amount with `includeRetained: true` and the existing
  `reports:read` and `signals:read` scopes. Use `unattributed: true` and
  `state: "won"` in `orbit.sources.deals` for the same dates. Check each ID
  against a fresh unfiltered `orbit.sales.list`. Keep net unknown and give
  no campaign credit.
- Compare `orbit.switch_on.propose` with the original inputs. Check `saved`,
  `superseded` and `refused`, then read the plan with `orbit.switch_on.read`.
  Count each date window separately, including blocked addresses. Hold shared
  destinations and check the original logs and every outside queue, even when
  no earlier send appears. Neither a proposal nor a log grants permission.
- Leave a report with `possibleOverlap` and a mailbox with differing names
  unresolved until the owner settles them against the original files and every
  outside queue. A history without a warning is no clearance to send. A reply
  that 0.4.76 or earlier credited to a person can now be unassigned. Through
  0.4.75 a second name for one send in a file was dropped. Only the original
  file still has it.
- Hold anyone with `mayAskToStop` in `orbit.switch_on.read` until the owner
  has read that row in the original file. It is no recorded stop, and its
  absence is no clearance. Files loaded before 0.4.78 were never checked.
- Orbit does not continue a sequence another tool began. Never put forward
  on your own anyone that tool wrote to.
- Hold queued drafts too. Check earlier replies and possible copies against
  the original files and every sender’s queue. A warning cannot stop delivery.
- [Return only to original signed 0.4.78](MIGRATION-RECOVERY.md#going-back)
  with its own lock, paused on the same isolated current store under enforced
  read-only access for inspection only. Never write or erase there. Erasing
  someone there leaves addresses beside file rows visible to file readers. Keep
  0108, 0116, all history, decisions, erasures, stops and holds. No old setup,
  key commands, writers, replay, further downgrade or restore of older data.

Use Node 22.20.0 and pnpm 10.12.4. Read `README.md`, `OPERATIONS.md`,
`DIVERGENCE.md` and any recorded owner intent before changing behavior.

Before you update a deployed Orbit, note a restore point of its database and
ask the owner once for a lasting copy, as
[Back up the deployed database](MIGRATION-RECOVERY.md#back-up-the-deployed-database)
describes.

For separate recovery use only a verified current backup in an empty isolated
installation. An older backup can revive erased people and lose later stops.
Orbit refuses a restore with a later `--journal` showing those changes. See [Moving data](OPERATIONS.md#moving-data).

To update a company that already works with Orbit, start with
[From the version you have to the newest](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest):
one jump, what changes for that company, what only the owner can do, and the
way back. A change that asks something of a working company adds its row there,
with the version it came in.

For local company setup, supply `OWNER_EMAIL` and `APP_NAME` in the private
answers file. The optional `company` object takes `about`, `offers` (objects
with a `name`), `timeZone`, `currency`, `locale`, `email`, `phone` and
`website`. The customer page at `/` displays the public answers. The sales
workspace opens at `/app`. Keep access and deployment secrets out of the
company content. Setup must preserve saved deals, forecasts and reports.

Review screened imports at `/app/settings/data/import` before applying.
Preserve Orbit’s native operator and collaborator grants, field access
and audit attribution. The public
[agent guide](docs/AGENT-DOOR.md) documents the tools in `agent-surface.json`.
Preserve scope, company policy, native review and erasure on the MCP door.

An agent in Orbit paired
with Business uses `rer business call app.access` with the
installation and only the scopes the task needs. Keep the bearer in memory and
use it at the returned resource. Request fresh access when it expires. A call
held for a person outlives it.
Follow the [paired Business door](https://github.com/runeditrun/agent-harness/blob/d988a618fe3654f82ce77114d139969b72731bf5/skills/operate/SKILL.md#the-door).
Scheduled work uses the company's standing access and honors its holds,
native approvals and delivery limits. Follow the [scheduled work guidance](https://github.com/runeditrun/agent-harness/blob/d988a618fe3654f82ce77114d139969b72731bf5/skills/manage-on-schedule/SKILL.md#scheduled-authority).

Use the
[form publication journey](docs/AGENT-DOOR.md#publish-and-renew-an-enquiry-form)
for a delegated enquiry page. Inspect the exact compiled operation before
publishing or renewing it under company policy. Choose each term explicitly.
Never assume open capture or infer permission to send from a submission.
Keep provider approvals, account creation, paid plans, payments and legal
commitments with the owner.

Keep source identity, event identity, occurred and received times, and
immutable evidence on signals. Stage, owner, score, queue and delivery are
independent. Native customer sends require a person's exact-revision review.
For an eligible first
email answering a published enquiry, the paired
Business agent follows the company's current policy and Pause on the exact
saved revision. Require a person's approval when that policy calls for it.
Retain recipient permission, staleness checks and ambiguous delivery
records. Use synthetic fixtures at provider boundaries in tests.

Lander-Regenerate: node src/base/contract-docs.mjs write

After editing `CONTRACT.md`, run the contract generator and its `check`.
Use `pnpm agent:surface` to check the committed agent guide and surface.
Re-lock with `node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock`.
