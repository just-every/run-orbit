> [!WARNING]
> **[Orbit 0.4.68](https://github.com/just-every/run-orbit/releases/tag/v0.4.68): Do not load or reload customer lists until a fix is released. Keep sending off.**

<p align="center">
  <a href="https://run-orbit.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.webp">
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.webp">
      <img src=".github/assets/banner-light.webp" width="100%" alt="Orbit: Your next deal finds you. 100% free, open source alternative to HubSpot, Pipedrive and Salesforce.">
    </picture>
  </a>
</p>

<p align="center"><a href="https://run-orbit.com">run-orbit.com</a> · <a href="https://justevery.com">Part of Just Every</a> · <a href="LICENSE">MIT licensed</a></p>

<p align="center">
  <a href="https://justevery.com/#vol-orbit"><img src=".github/assets/media/preview.gif" width="800" alt="Orbit: Maya's reply shows in the brief, and Brightwork's Team plan rises to 01 in the NOW queue"></a>
</p>
<p align="center"><a href="https://justevery.com/#vol-orbit"><b>Watch the full demo</b></a> · 51 seconds</p>

<p align="center">
  <img src=".github/assets/media/flow.webp" width="800" alt="The top of the NOW queue before Maya's reply, Clinic rollout at 01, and after it, Brightwork's Team plan at 01 with Why NOW: Customer reply">
</p>

<p align="center">
  <img src=".github/assets/media/screen-1.webp" width="800" alt="Orbit's NOW queue: six deals ranked 01 to 06, each with stage, owner, score, band and why it is there now"><br>
  <sub>Every deal in NOW says why it is there.</sub>
</p>

<p align="center">
  <img src=".github/assets/media/screen-2.webp" width="800" alt="Orbit's Today brief: one reply and two overdue promises since you last looked, grouped by account for Brightwork Studio and Seabright Hotels"><br>
  <sub>A daily brief of what changed since you last looked.</sub>
</p>

<p align="center">
  <img src=".github/assets/media/screen-3.webp" width="800" alt="Approve and send: the exact message to Maya Chen, the provider footer links, and Approve and send exact revision"><br>
  <sub>When company policy requires approval, review the exact message before it goes to a customer.</sub>
</p>

# Orbit

Orbit is the Sales edition for account selling guided by customer evidence. Its interface keeps stage, owner, score, queue and message state separate. Customer outreach follows the company’s policy and the permission for that customer and channel.

This repository is the complete source for Orbit. Public source: [just-every/run-orbit](https://github.com/just-every/run-orbit), licensed under the [MIT License](LICENSE). These instructions describe the current `main` branch. The older `v0.1.0` tag has different setup commands and predates Capture and the current local sign-in flow. Current local sign-in uses the private `RER_OPEN` link described below. Use the README included with the tag if you check it out. Read [ACCEPTANCE.md](ACCEPTANCE.md) for the product's acceptance obligations, [CONTRACT.md](CONTRACT.md) for its clauses and [OPERATIONS.md](OPERATIONS.md) for hosted configuration, mail, data transfer and recovery.

Already working with an older Orbit? [From the version you have to the newest](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest) takes you there in one step, and back.

## Run it on your computer

Run the same one-line launch shown on [run-orbit.com/run](https://run-orbit.com/run). Git is required; rer brings Node and pnpm.

```sh
curl -fsSL https://runeditrun.com/install.sh | sh -s -- dev just-every/run-orbit
```

To install and launch in two steps:

1. Install rer:

```sh
curl -fsSL https://runeditrun.com/install.sh | sh
```

The installer prints the full path to `rer` (normally `~/.local/bin/rer`). If this or a later terminal says `rer: command not found`, run `~/.local/bin/rer cli path` and then the one line it prints; it puts `rer` on your PATH and changes no shell file itself. Until you do, type `~/.local/bin/rer` wherever a command here starts with `rer`.

2. Get Orbit and start it:

```sh
"$HOME/.local/bin/rer" dev just-every/run-orbit
```

**Alternative for people who already have Node 22 or later:** `npx -y @runeditrun/rer dev just-every/run-orbit`. The [getting-started guide](https://run-orbit.com/docs/getting-started) walks through the first launch.

To start it again later: `cd run-orbit && rer dev`.

Orbit pins Node **22.20.0** and pnpm **10.12.4** for project commands; `rer` brings both into its own cache and installs the frozen dependencies, so you install neither yourself. `rer dev just-every/run-orbit` clones the current `main`. `dev` installs dependencies, prepares local settings and starts Orbit. On the first launch it prepares the local trial owner (`owner@run-orbit.test`); it keeps that owner, your data and settings on later launches. You can change the owner email in Settings › Team › Owner email. A later deploy uses that current owner unless you explicitly supply `OWNER_EMAIL`. To use your real mailbox from the start, run `rer install just-every/run-orbit`, then `rer setup --owner-email EMAIL` from the checkout, before `rer dev`.

Once `/health` answers, `dev` prints `RER_READY`, `RER_SIGNED_IN` and `RER_OPEN`. Open the `RER_OPEN` link on this computer: Orbit opens signed in as you. Its fragment carries this checkout's private dev key, so never share it. The product name reads Orbit Dev. Use `rer dev --as seller` or `--as collaborator` to choose a persona. Local sign-in needs no email: `RER_OPEN` signs you in. Customer mail you approve is real: once you add your own SendGrid settings in Settings › Mail › Sender, it goes to the customer's inbox even from your computer. Stop it with `rer dev --stop`, including when the launch command has returned to your prompt.

No owner JSON file is needed: the owner email flag and first-run form supply the installation details.

With manual setup, your first sign-in opens **first-run setup at `/setup`**. Confirm the business name, time zone, currency and pipeline stages, then finish. Until you do, every app page returns you to `/setup`. Afterward Settings holds later changes.

For agent-led installation, pass a private answers file (mode 0600), kept outside the checkout, to `rer setup --answers /private/path/setup-answers.json --non-interactive`. Include `OWNER_EMAIL` and a `company` object. Its name, time zone and currency initialize the sales workspace so staff can open it directly, with the standard pipeline ready. Signed-out customers see the company name, introduction, offer names and contact details supplied in the answers. Email, phone and website links let them contact the company. Company copy lives in `src/first-run.json` and workspace settings are editable in the app. Publish an exact enquiry page in Settings › Forms or through a [delegated Business agent](docs/AGENT-DOOR.md#publish-and-renew-an-enquiry-form) under company policy. Choose a new-contact limit and expiry independently. Either can stay open.

If an unfinished workspace already has saved deals, forecasts or report snapshots, its owner reviews the workspace settings at `/setup` before opening the app. Forecasts require a USD workspace.


### Get your first signal

Open NOW and follow the checklist. Add a company and contact with **Add your first customer**, then open Sources and connect a source. Orbit generates its signing secret and shows it once; copy it into the connected tool's private settings. Each recipe includes the installation's endpoint and an executable example. The website recipe embeds Orbit's reviewed, published contact form. **Send test event** selects your latest contact by default and records a clearly marked test through the signed ingestion path.

Open the opportunity from NOW, choose **Write follow-up**, save the exact message and review **Approve and send**. Sending needs a configured customer mail sender; source setup and manual drafts work without one. **See an example** opens a separate read-only workspace and never adds sample customers to yours.

### Follow up on a website enquiry

In **Settings › Forms**, leave **Optional consent wording** blank to use the one-to-one enquiry notice. Enable opportunity creation, pick its owner, then review and publish the form. When a customer requests a reply, open the resulting opportunity from **NOW** and check its form evidence. A connected company agent can use that evidence to prepare the exact first email and submit it through your configured sender under company policy and Pause. Check Activity for the reply and the outreach receipt for acceptance. A verified reply stops queued follow-ups for that person, including those on other opportunities.

For a local trial, sign in with `RER_OPEN`, then open the enquiry in NOW and save a draft from its opportunity. The agent path requires a paired Business installation and an `app.access` bearer with the current prospect and outreach scopes. Run `rer run verify:app` to exercise the signed path with synthetic enquiries and an isolated mail provider edge. [Orbit agent guide](docs/AGENT-DOOR.md#make-a-first-contact)

### Reach out to a researched prospect

Without an enquiry, a connected agent can make the first email to a person already in your CRM. It saves the company, person and your open opportunity as a prospect, records a dated fit claim and an email eligibility claim with their sources, and submits the exact saved draft under company policy. Orbit refuses the touch if that research is missing, contested, withdrawn or expired, if the selection changed, or if the person already has a stop, reply, earlier or scheduled email or open reserved step. The reply lands on the same opportunity in NOW with **Customer reply**. [Orbit agent guide](docs/AGENT-DOOR.md#make-a-first-contact)

### Bring in leads

A connected agent can also supply its own prospects from a source it chooses: a list the owner pasted, a list it fetched, a directory or site it read, or another tool's export. It names the source and its as-of time and gives each lead's company, the person when known, a dated fit reason and the email eligibility basis. Orbit links an existing company by domain, skips people already in the CRM or already added from that source, and refuses suppressed addresses without storing them. When Orbit selects a new person for a company, it creates an open opportunity for the agent's sponsor. First email still requires eligible evidence. The source stays on the lead's timeline. The agent reads the numbers per source: leads added, eligible for a first email, suppressed, contacted, replied and qualified. It also sees how many supplied opportunities are currently won, lost or open. After a customer replies, the agent can read the linked email, move the deal to the appropriate stage and save a dated internal handoff citing the reply. [Orbit agent guide](docs/AGENT-DOOR.md#bring-in-your-own-leads)

To offer callbacks, add a `phone` field and a visible `preferred_channel` picklist with `Phone` and `Email`, and assign the form’s opportunities to the installation owner. If the customer selects `Phone` and the installation owner has connected Twilio under **Settings › Integrations**, the agent can prepare the number and opener for the owner’s configured line. The owner opens the handoff and records the outcome. The agent reads it and can check any matching signed call receipt. See [the Orbit agent guide](docs/AGENT-DOOR.md#make-a-first-contact).

### Move in from another sales tool

[Moving customer records](docs/imports/MOVING.md) covers every way in. An agent can bring a whole export for you: [Pipedrive](tools/pipedrive-move.md), [Zoho CRM and other CSV files](tools/csv-move.md) or [HubSpot](tools/hubspot-move.md). For an Orbit that is online, [let it in with a key](tools/agent-key.md) and stop that afterwards.

### Capture mail and calendars

Open **Capture** to import mail/calendar files or connect Gmail and Google Calendar, or Outlook mail and calendars. Each connection uses your own OAuth client and read-only permissions. Choose labels or folders and calendars before intake starts; calendar capture also has a fixed date window. Capture shows evidence and proposals for review, with the existing reply, bounce and stop-condition safeguards.

Contacts created from captured evidence start **Do not contact**: a message is not permission to email its sender. A new contact using a previously erased email address also starts **Do not contact**, whether added by hand, imported or created from capture. Orbit explains the starting state without showing the erased record. To permit future reviewed messages, open the contact, set **Email permission** to **Contactable** and confirm the change; the contact's timeline records it. Existing contactable contacts keep their current permission.

Follow [Google setup](docs/CONNECT-GMAIL.md) or [Microsoft setup](docs/CONNECT-OUTLOOK.md). [OWNER-STEPS.md](OWNER-STEPS.md) contains the remaining live-account proof. Copy each provider's exact callback URI from Capture; a successful `rer deploy` also prints them. `rer dev` does not print callback URIs. Disconnect stops intake and deletes the saved provider credentials.

### Read scoped deals from an integration

The installation owner can create a named, expiring API credential for selected deals and fields. Follow [Create and use an API credential](docs/API-CREDENTIALS.md) for copyable browser-console steps: find active principal and deal IDs through the existing APIs, send the exact request body to `POST /api/v1/settings/api-credentials`, save the one-time secret and read deals with a bearer header. No Node installation is needed. The guide includes the response shape, expiry rules and revocation. Each credential stays within its issuing installation and workspace and its principal’s current access.

### Verify, reset and move data

Stop `dev` and `preview` before CLI export, import, reset, build or verification (`rer dev --stop` and `rer preview --stop`).

```sh
rer run verify:app
rer reset --yes
rer export --output exports/orbit.rer
rer import --input exports/orbit.rer
```

- `rer run verify:app` runs Orbit's retained flows and signed agent conformance within the 200-test budget using isolated temporary state. It replaces generated `verification/` outputs. The Run Edit Run CLI's `rer verify` also performs its own development, browser and served-build checks. See [TESTING.md](TESTING.md) for the full-capacity qualification.
- `reset` lists exactly what it removes (`.wrangler/state`, `.rer/local`, `.seed/installer`, `.dev.vars`) and needs `--yes`. It refuses while `dev` or another local operation owns the state, and keeps source, dependencies, `exports/` and deployment receipts in `.rer/deploy/`. Run `setup` again afterwards for a fresh, empty installation.
- `export` writes a new owner-only archive of every Orbit table with a content hash, row counts and the exclusions it lists. `import` restores an archive into an empty local installation (after `reset --yes`), then rebuilds search; run `setup` with the archive's owner email to sign in again. Restore the latest backup alone: an older one brings back people erased since and loses later stops. Published contact forms are withdrawn because capture authorization stays with the original installation. In Settings › Forms, choose **Reopen latest publication**, confirm fresh capture terms (leave either the new-contact limit or expiry blank to keep it open), then **Approve reviewed page** and **Publish approved page**. Archives contain private customer data.

### Deploy to your Cloudflare account

Orbit runs on your own Cloudflare account; the free Workers plan is enough to start. Bringing in thousands of records from another CRM needs the paid Workers plan, because the free one limits how much is written to the database in a day. You need five values. Collect them once, keep them in one private file, and pass that file to `rer deploy`.

1. **Cloudflare account ID.** Sign in at [dash.cloudflare.com](https://dash.cloudflare.com) (create a free account if you have none). The address bar then reads `dash.cloudflare.com/` followed by a 32-character code: that code is your account ID. It is also shown as **Account ID** on [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages).
2. **workers.dev subdomain.** Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) once. If Cloudflare asks you to choose your `workers.dev` subdomain, pick a name and confirm. Orbit's address becomes `https://sales-orbit-production.<that name>.workers.dev`. If a subdomain is already shown, there is nothing to do.
3. **Cloudflare API token.** Open [My Profile → API Tokens](https://dash.cloudflare.com/profile/api-tokens) → **Create Token** → **Create Custom Token** → **Get started**. Name it `Orbit deploy`. Under **Permissions**, add exactly two rows: **Account · Workers Scripts · Edit** and **Account · D1 · Edit**. Under **Account Resources**, choose **Include · your account**. Choose **Continue to summary** → **Create Token**, then copy the token: Cloudflare shows it only once.
4. **Your owner email.** The mailbox you sign in with. Hosted Orbit emails you a sign-in link there.
5. **Sign-in mail.** Hosted Orbit sends sign-in links through SendGrid, so it needs a verified sender email (`MAIL_FROM`) and a SendGrid API key (`SENDGRID_API_KEY`). Run `rer dev`, open **Settings › Mail › Sender**, choose **Set up the sender** and follow steps 1 and 2 there: they show exactly where to verify a sender and create a key with Mail Send access.

Create a private file named `.dev.vars.deploy` in your Orbit folder with a plain text editor (on a Mac, `touch .dev.vars.deploy && open -e .dev.vars.deploy`). Put the values in it, one per line, without spaces around `=`:

```sh
CLOUDFLARE_ACCOUNT_ID=your-32-character-account-id
CLOUDFLARE_API_TOKEN=your-api-token
OWNER_EMAIL=you@example.com
MAIL_FROM=you@example.com
SENDGRID_API_KEY=SG.your-key
```

Save it, then make it readable only by you and deploy. Git already ignores files named `.dev.vars*`, so it is never committed. Stop `rer dev` first if it is running in this folder (`rer dev --stop`): deploy refuses while dev holds the local state.

```sh
rer dev --stop
chmod 600 .dev.vars.deploy
rer deploy --dry-run --env-file .dev.vars.deploy
rer deploy --env-file .dev.vars.deploy
```

The dry run builds and checks everything without contacting Cloudflare, lists anything still missing, and lists optional values separately: those turn on extra features (reply capture, delivery outcomes, AI drafts) and can be added later from the app's own setup pages. The real deploy prints your Orbit's address when it finishes. You can also export the same five names as environment variables in your terminal instead of using a file. Later commands the app shows you, such as connecting customer mail or delivery outcomes, take the same `--env-file .dev.vars.deploy`.

[OPERATIONS.md](OPERATIONS.md) lists every optional secret and what to keep. `rer release --help` describes source releases; `release` never pushes or deploys.

For hosted sign-in, open your deployed origin's `/signin`, enter your active operator email, open the emailed link and press **Confirm**. Once signed in, change the owner email in Settings › Team › Owner email. Local `RER_OPEN` dev credentials cannot sign in to a hosted installation. If mail does not arrive, check the address is active in Settings › Team, the sender is verified and both hosted mail secrets are configured. Restore keeps current hosted full operators, including the active owner, and imports new archived operators as ordinary operators. The archive's own owner, the local trial owner and local dev personas (`@dev.localhost`) are restored without access when this installation already has a different owner, so their past actions keep their names. Source signing secrets are excluded; open Sources and choose Reconnect source to create a new secret for each tool. Restore revokes sessions; sign in again with the hosted owner's mailbox.

To remove a deployment you created with this checkout, pass the same private file so `rer` can reach your Cloudflare account:

```sh
rer deploy --remove --yes --env-file .dev.vars.deploy
```

Add the same `--environment NAME` as deployment if you chose one. Keep `.rer/deploy/<environment>.json`: RER uses it to identify the resources it created and confirms their removal. Export a private backup first; removing the deployment deletes its hosted data.

Managed Configure reads `rer-setup.json` and `management/integration/deployment-spec.json` directly from this repository. After changing deployment inputs or migrations, run `rer build` then `pnpm run deployment:spec`. Verify fails on drift against the emitted build. Managed owner claims use RER’s signed confirmation with a hidden generated setup token; direct deploy claims through `POST /auth/bootstrap`.

`rer describe` lists every command, flag, effect and pin; `rer doctor` diagnoses tools and local settings.

## Author and release

`edition.json` selects the edition-owned source graph; `sources.lock.json` records effective bytes and retained comparison origins. Follow [AUTHORING.md](AUTHORING.md) to inspect, lock, check, materialize and release from this repository. `composition.lock.json` is historical import evidence only; it never replaces local source or selects a current release. Preserve migrations and recorded owner intent when integrating updates.

The command line and setup lifecycle come from the exact `@runeditrun/rer` version in devDependencies and pnpm-lock.yaml. `rer check --profile first-party` checks the package-mode contract. Shared application runtime copies retain their Base provenance in `base-copies.json` and `sources.lock.json`; Orbit's adapter remains `scripts/installer/local.mjs`.

## Customise and share improvements

The maintained edition defaults save integration and verification work. Configuration and hooks are conveniences; editing domain internals, core schema, UI, framework or infrastructure is ordinary authoring too. Choose the change that serves the owner's outcome, without a required sequence of extension mechanisms. Complex merges and adaptation are the agent's work. Preserve the owner's actual requirements wherever recorded: `CONTRACT.md`, `DIVERGENCE.md`, owner instructions and optional `.seed/intent.md`; no particular intent file or registry is required.

Feed useful mechanisms, defaults and verification cases back into shared source when they would save work in another edition. Their natural home may be this edition, a family, Base or an independent repository; no separate repository per module or universal compatibility interface is required. Verify adoption against the receiving product's requirements, including deliberate local differences.

The edition carries editable shared SendGrid transport and uses the pinned package’s authoring tool. `node node_modules/@runeditrun/rer/edition-authoring/cli.mjs changes` explains changed inputs; `extract` and `compare` provide retained source and incoming comparison context. SendGrid 202 is accepted with a nullable provider receipt: local correlation identifies the command, not remote delivery, and uncertain submissions are reconciled without automatic repetition.
