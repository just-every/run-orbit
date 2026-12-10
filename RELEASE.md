# Orbit 0.4.27

Date: 2026-12-10

Previous version: 0.4.26

A follow-up your company's agent drafts now waits where you look: NOW shows it with its link at once, and the Brief lists it under Drafts waiting for you, until it is sent or you mark it sent by hand. The agent can read a deal's stage name and the contacts on it. Run Edit Run can verify the claimed owner of a new installation before anyone signs in. Two additive migrations; an owner who uses emailed sign-in links signs in with one once more so the mail check can trust the mailbox.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile (rer 0.2.224), apply migrations 0095 and 0096, rebuild and verify the sales workspace and agent grants. To put back, redeploy v0.4.26; before exporting an archive on 0.4.26, drop the empty agent_door_installer_grants table and delete 0095_agent_installer_grants.sql from d1_migrations, because 0.4.26 does not classify that table.
