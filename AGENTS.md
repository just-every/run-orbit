# Orbit: agent instructions

Orbit is a Run Edit Run seed at just-every/run-orbit with the run site run-orbit.com.
Run commands from the seed root. Use the exact `@runeditrun/rer` version in
`package.json` for package-mode seeds. For example, run
`npx -y --cache .rer-home/npm @runeditrun/rer@PIN dev` with the recorded pin.

## Launch for review

Run `rer dev` for a local look. It sets up a fresh checkout on its own.
Share the ready address and keep `RER_OPEN`, a sign-in credential, private to
the owner. Stop with `rer dev --stop` before building or verifying.

## Set up for a company

Run `rer install`, then `rer setup --answers PATH --non-interactive` with
a private mode-0600 JSON file keyed by `rer-setup.json`. Use the company's
approved details and owner mailbox. Keep answers, credentials and sign-in
links out of Git and logs. Use `rer dev` to check setup and sign-in locally.
Follow [bring-it-up](https://github.com/runeditrun/agent-harness/blob/main/skills/bring-it-up/SKILL.md)
for handover and owner approvals.

## Change, deploy and prove

Read `CONTRACT.md` and the seed notes below. Change the UI, rules, schema or
infrastructure to meet the company’s requirements. Run typecheck, the affected
journeys and `rer build`. Use the owner-approved account and settings for
`rer deploy`. After an authorized deployment, run `rer smoke` against that
environment and check the declared job and its cleanup. Use synthetic records
and local mail sinks during development. The owner handles provider sign-in
and payments.

## Take an update

Follow [take-update](https://github.com/runeditrun/agent-harness/blob/main/skills/take-update/SKILL.md)
to merge the release tag and rehearse schema changes on restored data.
For a rer pin move, run `node /path/to/base/foundation/pin-move.mjs --to VERSION`
from the seed root. Review the reported migrations and run the door tests.
Regenerate the edition source lock after the last source or documentation change.

## Agent door and data

Keep the shared [agent door](https://github.com/runeditrun/base/blob/main/modules/agent-door/ADOPTING.md)
and its declared conformance journey current with the rer pin. Enforce live
authority, scoped grants and consent at the server. Require native human
approval when the door declares it. Preserve audit and erasure guarantees.

Keep applied migrations byte-for-byte and put schema changes in new numbered
files. Back up before destructive work and rehearse restore in an empty
destination. Use the product’s signed-in move-in flow to review and reconcile
incoming records. Keep exports private and follow
[backup-and-restore](https://github.com/runeditrun/agent-harness/blob/main/skills/backup-and-restore/SKILL.md).
List new Markdown in `docs/site.json` as a page or GitHub-only file.

<!-- The sections above are Base's, regenerated from Base's foundation/template/AGENTS.md. Everything below is this seed's own and is kept as it is. -->

## Work on Orbit

Use Node 22.20.0 and pnpm 10.12.4. Read `README.md`, `OPERATIONS.md`,
`DIVERGENCE.md` and any recorded owner intent before changing behavior.

For local company setup, supply `OWNER_EMAIL` and `APP_NAME` in the private
answers file. The optional `company` object takes `about`, `offers` (objects
with a `name`), `timeZone`, `currency`, `locale`, `email`, `phone` and
`website`. The customer page at `/` displays the public answers. The sales
workspace opens at `/app`. Keep access and deployment secrets out of the
company content. Setup must preserve saved deals, forecasts and reports.

Use the reviewed import at `/app/import`. Preserve Orbit's native operator
and collaborator grants, field access and audit attribution. The public
[agent guide](docs/AGENT-DOOR.md) documents the tools in `agent-surface.json`.
Preserve scope, company policy, native review and erasure on the MCP door.

Keep source identity, event identity, occurred and received times, and
immutable evidence on signals. Stage, owner, score, queue and delivery are
independent. Every customer send needs a person to approve the exact saved
revision. Retain recipient permission, staleness checks and ambiguous
delivery records. Use synthetic fixtures at provider boundaries in tests.

Lander-Regenerate: node src/base/contract-docs.mjs write

After editing `CONTRACT.md`, run the contract generator and its `check`.
Use `pnpm agent:surface` to check the committed agent guide and surface.
Re-lock with `node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock`.
