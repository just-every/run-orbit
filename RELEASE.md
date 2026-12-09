# Orbit 0.4.25

Date: 2026-12-10

Previous version: 0.4.24

With no mail sender, a marketer copies the message and sends it from their own mailbox. The draft page now has I sent this from my own mailbox: it records who said so and when, and the deal and contact then show that send (Orbit did not send it and has no delivery report) instead of an unsent draft that needs review, and NOW no longer lists it as unsent. The Unconfirmed chip beside a person now shows only on a deal with a company or several people. The sign-in page with mail off is styled like the other sign-in pages. No migrations.

## Update instructions

Preserve company copy in src/first-run.json, branding in src/branding.json and your existing customizations. Merge the release, reinstall from the frozen lockfile, rebuild and verify the sales workspace and agent grants. No database migrations are required.
