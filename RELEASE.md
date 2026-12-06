# Orbit 0.4.18

Date: 2026-12-06

Previous version: 0.4.17

Business pairing now reaches a paired self-host Orbit install. Orbit’s deploy step passes the deploy settings to rer’s owner plan, so a paired install’s six Business pairing settings reach the Worker and the install can be claimed by its Business. An unpaired deploy is unchanged. This release stays on rer 0.2.191.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. No database migrations are required.
