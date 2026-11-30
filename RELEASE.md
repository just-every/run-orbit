# Orbit 0.4.15

Date: 2026-12-01

Previous version: 0.4.14

Import acceptance no longer names a CRM vendor.

- RECORD-008's acceptance point now reads as CSV exports of an existing CRM. Orbit's import runs on mapped CSV files and its tests use HubSpot-shaped fixtures; no export from a live HubSpot account has been imported, so the listing makes no such claim. HubSpot, Pipedrive and Salesforce remain named only as what Orbit replaces.

### Upgrade

No database migrations are added in this release.

[Orbit NOW queue screenshot](.github/assets/release/orbit-now-queue-1600.png)

## Contract changes

- `RECORD-008` changed: Import acceptance is stated for CSV exports of an existing CRM, with no vendor named; the requirement is unchanged.

## Update instructions

Adopt v0.4.15 using the normal rer upgrade and retain existing configuration, customizations and the migration ledger. Apply pending migrations from earlier releases through rer.
