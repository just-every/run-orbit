# Orbit 0.4.23

Date: 2026-12-09

Previous version: 0.4.22

A list added with Add from a list now names anyone who comes in as Do not contact (an address that unsubscribed or was erased before stays stopped), instead of counting them silently, and a name written Last, First (Okafor, Marta) reads Marta Okafor so a first-name greeting opens right. Put back to v0.4.22 by redeploying it on the same D1; no migrations. This release stays on rer 0.2.191.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. No database migrations are required.
