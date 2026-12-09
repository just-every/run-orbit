# Orbit 0.4.20

Date: 2026-12-09

Previous version: 0.4.19

A company's isolated deploy can now build Orbit. The published source is much smaller (the retained historical verification reports and screenshots, 57 MiB, now live only in Git history), and the deploy step prepares the product through rer's own owner deploy when rer builds it in its isolated container. Deploys to your own Cloudflare account, and operator-trusted deploys, run Orbit's deploy step as before. Put back to v0.4.19 by redeploying it on the same D1; no migrations. This release stays on rer 0.2.191.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. No database migrations are required.
