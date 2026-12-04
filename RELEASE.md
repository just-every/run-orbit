# Orbit 0.4.17

Date: 2026-12-04

Previous version: 0.4.16

Set up Orbit with your company name, introduction and offers, then open the configured sales workspace. This release pins rer 0.2.191, updates the MCP agent door and includes Base’s instructions for setup, verification and upgrades. A signed mail check uses Orbit’s configured sender and returns the provider receipt for a message addressed to the current owner.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Back up the installation before updating from 0.4.16. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. Run the normal setup or deployment migration step to apply 0094_owner_mail_proof.sql if pending.
