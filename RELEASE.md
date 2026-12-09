# Orbit 0.4.22

Date: 2026-12-09

Previous version: 0.4.21

A marketer working an invitation list can now paste or upload a plain list of names and emails (Records › Opportunities › Add from a list) and get one contact and one deal per person in the chosen stage, with no ID column and nobody marked do-not-contact; people already in Orbit are linked and left as they are. A deal with one person and no company no longer warns that no decision-maker is recorded. The deal page reads They said yes / They said no instead of Close as won / lost, Why NOW reads Just added for a deal someone added, and a zero value shows as empty instead of USD 0. Put back to v0.4.21 by redeploying it on the same D1; no migrations. This release stays on rer 0.2.191.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. No database migrations are required.
