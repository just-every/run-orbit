# Orbit 0.4.21

Date: 2026-12-09

Previous version: 0.4.20

A marketer working an invitation list can now start a message with the person's first name ({{contact.first_name}} in a template), leave a new deal untitled so it takes the person's name, and copy the reviewed subject and message from the draft page to send from their own mailbox while Orbit has no mail sender. Put back to v0.4.20 by redeploying it on the same D1; no migrations. This release stays on rer 0.2.191.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. No database migrations are required.
