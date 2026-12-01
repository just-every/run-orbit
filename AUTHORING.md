# Edition-owned source authoring 1.1.0

Use the authoring CLI included in Orbit's exact `@runeditrun/rer` package pin.
Install the frozen package dependencies first; Node 22+ and Git run the tool. Builds and integration remain
ordinary edition code. This tool never runs source-provided scripts.

The recommended path is a maintained complete edition with tested component
choices, UI, infrastructure and commands that save implementation and adaptation
work. All source remains editable: core domain, schema, UI, framework and
infrastructure changes are ordinary use, alongside configuration and hooks.
Agents may merge, reapply, adapt or rewrite upstream improvements; preserve
recorded owner requirements, applicable guarantees and applied migration history.
Deep divergence does not prevent later adoption of useful upstream changes.

Shared implementations may be substantial and optional. A module can be exported
from an edition, family, Base or independent repository. During product work,
roll useful mechanisms and tests back into maintained shared source, then verify
adoption in another edition with its own requirements. This is deliberate reuse,
not automatic synchronization or a requirement that every fork converge.

`edition.json` is authoritative:

```json
{
  "schemaVersion": 1,
  "id": "just-every/orbit",
  "toolchain": {"id": "runeditrun/edition-authoring", "version": "1.1.0"},
  "parent": null,
  "components": [
    {"id":"runeditrun/base","role":"foundation","source":{"kind":"local","paths":["src/base"],"origin":{"repository":"HTTPS_REPOSITORY_URL","revision":"FULL_40_HEX_COMMIT","path":"default-seed/src"}}},
    {"id":"just-every/orbit","role":"edition","source":{"kind":"local","paths":["src/routes","package.json"]}},
    {"id":"acme/approvals","role":"module","source":{"kind":"git","repository":"/absolute/local/repo-or-https-url","revision":"FULL_40_HEX_COMMIT","path":"exports/approvals","destination":"src/modules/approvals"}}
  ]
}
```

Local `paths` identify files or directories already owned and edited in this
edition; do not list overlapping paths. All other tracked edition files remain
authoritative and ship, including integration, requirements, migration history,
intent and build configuration. `origin` records a comparison baseline, never a
claim that edited local source equals upstream. `parent`, when present, is
`{repository, revision}`. There may be at most one foundation. Semantic
compatibility, route/resource conflicts and migration transitions require product
tests; unique paths alone do not establish compatibility.

Commands, run at the edition root:

- `node node_modules/@runeditrun/rer/edition-authoring/cli.mjs inspect`: validate and describe selections.
- `... lock`: resolve exact source bytes and retain comparison snapshots under
  `.edition/sources/`; writes `sources.lock.json`. Commit both with the recipe.
- `... check`: verify recipe, tool version, retained baselines and selected bytes
  match the lock. Re-lock after intentional edits; no command silently updates pins.
- `... changes`: report added, removed and modified effective file identities,
  manifest/selection metadata and tool changes since the lock. It does not write
  or accept a new lock. Stage new files to include them in authoring inputs.
- `... extract publisher/component /absolute/new-directory`: validate the selected
  baseline against its lock and extract retained source without overwriting any
  existing destination. Use `parent` for the parent edition. Works offline when
  snapshots have been retained.
- `... compare publisher/component /absolute/candidate-checkout`: compare the
  baseline with the same export path at a clean candidate checkout HEAD; report
  current edition source identities and local differences for explicit mappings.
  Unmapped local source remains visible without guessing correspondence. Candidate
  reads do not update source pins or retain archives.
- `... materialize /absolute/new-directory`: copy tracked edition source and
  selected Git ingredients into a new build tree. It never overwrites the edition.
- `... promote publisher/component`: capture the selected Git ingredient into its
  absent destination, switch to local source and retain the immutable origin.
- `... release /absolute/new-local-repository`: require a clean committed edition,
  verify its lock, and create a portable ordinary Git clone with all author inputs.
  Also creates an adjacent `<new-local-repository>.release.json` sidecar. Distribute
  this file with the repository or attach it to the source release; Git clone does
  not copy adjacent files automatically. Both output paths must be absent.
- `... receipt /absolute/release.json`: verify that a sidecar identifies this clean
  checkout, including commit/tree, lock and tool identity. Works in later clones.
  The sidecar avoids changing the source commit it identifies; it is not a signed
  publisher attestation or product acceptance.

For live development, a Git source may add `workspace: '/absolute/checkout'`.
`materialize` reads the actual checkout, including dirty/untracked files under the
selected export path, into the build tree; rerun materialize into a fresh directory
to see subsequent edits. Nothing edits a cache. `promote` captures those edits
before release; release rejects workspace selectors. Commit effective source and
re-lock. Alternatively commit the external checkout and select its immutable
revision, removing `workspace`. Neither build nor release fetches floating refs.

The lock stores effective file hashes and retained source snapshots. Each
comparison reference hashes its complete archive, including ancestry metadata;
ancestor references also bind complete archive contents. Removing comparison
relationships cannot pass a source check merely because application bytes match.
Snapshots make fetched selections and comparison origins available after remote
repositories disappear. Local source with an origin requires that exact origin
at first lock; subsequent locks use the retained snapshot. Publication is the same
local Git operation for first-party and community identities. Network pushing and
deployment are separate explicit owner operations. Release receipts identify source
commit/tree and lock hash, not product verification or reproducible compiled bytes.

For dispersed imported files, local sources may declare
`mappings: [{path: "src/base/file.ts", originPath: "default-seed/src/file.ts"}]`.
An origin may specify `paths: ["default-seed/src/file.ts", "deployment"]` to
retain only those baseline inputs, relative to its `path` (default `.`).
Retain useful prior composition evidence as explicitly historical material when
needed by an update harness; it does not govern edition source. `requires` and
`conflicts` on each component list publisher-qualified selected component IDs;
validation rejects absent requirements and selected conflicts. Optional assumptions
are ordinary descriptive metadata; product tests establish them.

Initial acquisition honors standard Git URL rewrite configuration, including
`GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_0=url.<local-repository>.insteadOf` and
`GIT_CONFIG_VALUE_0=<declared-public-repository>`. This lets unpublished exact
local commits retain their intended repository identity without network access.
The parent edition baseline is also retained. Locks independently identify the
exact distributed tool file bytes, separate from foundation source revisions.

Thin editions build from `materialize` output: run their package install/build/dev
commands in that new directory. The author repository remains the original
checkout. Materialized build trees are disposable and exclude `.edition` and the
lock; they are not publication sources. A released thin edition retains the
original recipe, lock and snapshots, so its same materialize command works offline.
Single-file Git exports are placed under the destination using their basename.

Acquisition reads committed Git blobs directly, so checkout attributes, line-ending
conversion and smudge filters cannot change immutable baseline bytes. Live source
selection respects Git ignore rules: tracked and nonignored untracked source edits
are included, while ignored secrets/dependencies are excluded. Parent comparisons
retain ancestor archives once by content address, separately from parent source
bytes, avoiding recursive archive embedding. Mapping targets must exist in both
the local source and retained comparison baseline. Promotion into an existing
directory is allowed when each selected file destination is absent.
Git tree listings and individual blob reads have a 64 MiB output limit and fail
explicitly above it; the tool does not silently omit or truncate large source.


## Update an adapted copy

Record the exact upstream tag or commit and your adapted commit when you start
a copy. Keep business intent beside the source changes. Store the adapted
commit, source lock and a verified workspace backup together before updating.
Workspace settings, records, fields, views and form revisions live in the
database. Source changes travel with Git. Use a separate checkout to review the
source merge and rehearse migration against a restored copy of your data.
[Backup and recovery](MIGRATION-RECOVERY.md)

From your business repository, add the seed as a remote once, then fetch and
review a specific release. Substitute your recorded starting version and the
release you intend to adopt.

```sh
git remote add orbit-upstream https://github.com/just-every/run-orbit.git
git fetch orbit-upstream tag v0.4.15
git log --oneline v0.4.12..v0.4.15
git diff --stat v0.4.12 v0.4.15
git worktree add -b review/orbit-v0.4.15 ../orbit-upgrade HEAD
cd ../orbit-upgrade
git merge --no-commit --no-ff v0.4.15
```

Resolve overlaps in the edited source and stage those resolutions. Review
incoming migration names and bytes. Keep migrations already applied by either
installation intact. If both sides added migrations, check their ordering,
names and schema assumptions before repairing the sequence with a new forward
migration. Keep intentional edits to the source contract and regenerate its
views after resolving any conflicts there. For a conflict limited to the
generated lock, start from the incoming lock, retaining any comparison
snapshots required by the final edition recipe. Install the incoming pinned
toolchain, resolve `edition.json` as source and regenerate the lock from the
staged source even when the lock text merges cleanly.

```sh
rer install
node src/base/contract-docs.mjs write
node src/base/contract-docs.mjs check
node node_modules/@runeditrun/rer/edition-authoring/cli.mjs lock
node node_modules/@runeditrun/rer/edition-authoring/cli.mjs check
```

Stage the regenerated views and lock, review the staged diff, and commit the
merge in the rehearsal checkout. To check real data,
restore the backup using the saved **pre-update** source first. Once it can
sign in and data checks pass, stop dev and preview there, switch that recovery
checkout to the candidate source, install its pins and run `rer setup` with
the saved owner email to apply pending migrations to that recovered state.
Start dev and repeat your business checks. Reissue any collaborator grants in
the recovery workspace before testing them. Keep the old installation intact
until you verify the candidate and reconcile any newer writes.

In the Northwind rehearsal, the brand patch and source lock merged cleanly
between v0.4.12 and v0.4.15, and the merged lock passed its check. A second rehearsal deliberately edited the old
launch instruction and reproduced a README conflict with the new instruction.
The rehearsal kept the incoming launch procedure and moved the business
requirement into `.seed/intent.md`. The regenerated lock passed its check. The incoming
release changed owner sign-in and added migration `0093_owner_signin_rer.sql`.
Run sign-in and access checks even when the files changed by your business
merge without a conflict. [Northwind Freight example](examples/northwind-freight)
