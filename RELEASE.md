# Orbit 0.4.19

Date: 2026-12-08

Previous version: 0.4.18

Write follow-up offers your saved message templates: choose one and the subject and body fill in, and the saved draft stays linked to that template for merge review. A sign-off whose merged owner name repeats the line next to it (an owner named after the company) now reads once. Put back to v0.4.18 by redeploying it on the same D1; no migrations. This release stays on rer 0.2.191.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. No database migrations are required.
