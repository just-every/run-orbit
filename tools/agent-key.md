# Let an agent bring your records in

The commands that move a company into an online Orbit work with a key of the agent’s own. This page says how the owner makes it, what it allows, and how it ends. The agent reads it first and tells the owner each step in its own words.

**What it is.** A long code that starts with `rerk_`. The agent works with it in your name, under your company’s rules for agents, and **Activity** on the Agents page shows what it did. It cannot sign in as you, add colleagues or export everything. It ends on the day you choose, or when you press **Stop**.

**If you would rather not.** Import the files yourself under **Settings › Data** and let the agent prepare them. Planned work does not come in that way.

## Before

The agent makes an empty file that only its own user account can read (mode 0600, in a folder with mode 0700), outside any shared, synced or public folder and outside every repository. The owner and the agent must be able to open the same file. The key never goes into a chat, a mail, a ticket or a command line. For a copy of Orbit before the move, the owner uses **Settings › Data › Export and restore**, which needs no key.

## The owner’s steps

1. Open Orbit as the installation owner, from your Business if Orbit is linked to one, and go to `/agents/keys`. Otherwise Orbit may first mail you a link to confirm it is you.
2. Give the key a name, such as “Move from Pipedrive”, choose **Look and work** and the shortest time that covers the move.
3. Copy the key, open the agent’s file, paste, save. Nothing else may stand in the file. Orbit shows the key only once.
4. Copy something else, so that the key is no longer what you paste next.

## While it is in use

The agent passes the file with `--key-file`. Signing out does not end the key. Where your company’s rules ask for your yes, the command stops and names the page where you give it; the agent then runs the same command again and it goes on. The same holds after a pause.

If those rules ask for a yes on standard work, `apply` asks once for every part of about 100 rows, and each look at the settings or at a page of the plan asks once per command. For a large move, let standard work run without asking in your company’s rules for agents while the move is on, and set it back afterwards.

When your Orbit is linked to a Business, you can turn imports off at any moment under **Records coming in** on the Agents page, also in the middle of a move. This covers every import, mail and calendar files included. Connected mailboxes, forms and restoring Orbit’s own archive go on. What is in stays in, and `undo` still works.

## At the end

1. Press **Stop** beside the key on `/agents/keys`.
2. The agent checks that its command is now refused, and deletes the file.
3. Decide how long the agent keeps the receipt. It names customers, and `undo` needs it.

## With the owner’s sign-in instead

Every command also takes `--session-file`, with the value of the cookie `__Host-orbit_session` from the owner’s browser. Whoever has it is signed in as the owner and can do everything the owner can, so use it only for the one step a key does not open: `plan --confirm-team` of the [HubSpot move](hubspot-move.md), which adds colleagues. The owner copies the value in the browser’s developer tools under **Cookies** into a private file like the one above. **Sign out** in that browser ends it everywhere; deleting the file alone does not.
