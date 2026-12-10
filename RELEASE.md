# Orbit 0.4.28

Date: 2026-12-10

Previous version: 0.4.27

Orbit 0.4.28: a company's set-up can give its answers to the deploy. `rer deploy --answers FILE` was refused with "This deploy hook does not accept --answers", so nothing was built or uploaded. The build takes the company name and first records from the answers, as the standard deploy does.

No migration, no data change and no new setting. Update: move the checkout to v0.4.28, run `pnpm install --frozen-lockfile`, then the same `rer deploy` command the installation uses. Put-back to v0.4.27: nothing to undo; deploy v0.4.27 from its checkout, without `--answers`.
