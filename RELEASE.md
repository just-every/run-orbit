# Orbit 0.4.24

Date: 2026-12-09

Previous version: 0.4.23

The owner can now sign in without email and without anyone sending a link. Under Settings › Team, Owner key makes a key to keep in a password manager; Sign in with your owner key on the sign-in page takes it. A new key replaces the old one. No migrations.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. No database migrations are required.
