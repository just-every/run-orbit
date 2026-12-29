# Getting started

> **Orbit 0.4.78.** On a new installation without prior erasures, you can [load lists](imports/MOVING.md). Preserve every stop. The business decides when to send for each recipient under its permissions, policy and required approvals.
>
> **Before preview or load**, exclude anyone erased at source, including earlier and alternate addresses, linked rows and new IDs. Pause forms, pulls and other intake you cannot screen.
>
> **Before sending**, [check stops once against originals](../MIGRATION-RECOVERY.md#check-stops-and-erased-people) after an update from 0.4.68 or earlier. Include import undo, earlier send logs, former and alternate addresses, every sender and relay. Even without erasures, after a temporary then permanent return on the same message, check the contact’s actual **Do not contact** status and every sender. Earlier reports could say `stopped: true` without a stop. Check every address without replaying reports. Keep affected or uncertain recipients paused. Never retry, switch channels, recreate people, reset stops or assume consent.
>
> Updating an installation? [Isolate it before starting](../MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest). [Preserve decisions with 0116](../MIGRATION-RECOVERY.md#preserve-mail-decisions) before cleanup. Keep automatic contact off wherever refusal history is uncertain.

Orbit runs on your own computer. Open a terminal (on a Mac, Terminal in Applications → Utilities; on Windows, your WSL2 distribution), copy this line into it and press Enter:

```sh
curl -fsSL https://runeditrun.com/install.sh | sh -s -- dev just-every/run-orbit
```

Git is required; rer brings Node and pnpm. Already have Node 22 or later? `npx -y @runeditrun/rer dev just-every/run-orbit` does the same.

The line installs `rer`, the Run Edit Run command, clones Orbit's `main` into a `run-orbit` folder, installs everything, prepares a local trial owner (`owner@run-orbit.test`) and starts Orbit. Open the private `RER_OPEN` link it prints, on the same computer: you are already signed in. Your first sign-in asks for your business name, time zone, currency and pipeline stages. This free copy runs only on your computer and nobody else can open it. It sends no email until you add your own SendGrid settings in Settings › Mail › Sender; after that, customer mail you approve is real.

If a later terminal says `rer: command not found`, run `~/.local/bin/rer cli path` and then the one line it prints; it puts `rer` on your PATH and changes no shell file itself. Until you do, type `~/.local/bin/rer` in place of `rer`. To start Orbit again later, run the same line from the same folder, or `cd run-orbit && rer dev`. `rer dev --stop` stops it.

Next: the [Overview](overview.md) explains NOW, scores and approvals, [Run it locally](../RUN-LOCALLY.md) lists every command, and [Operations](../OPERATIONS.md) covers deploying Orbit to your own Cloudflare account.
