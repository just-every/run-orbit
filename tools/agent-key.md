# Let an agent bring your records in

An agent moving records into an online Orbit uses its own key. It works in your name under company policy. Check **Activity** on the Agents page to see what it did. A move key cannot sign in as you, add colleagues or export everything. It expires on the day you choose or when you press **Stop**.

**If you would rather not.** Import the files yourself under **Settings › Data** and let the agent prepare them. Check which record types the file picker supports.

## Before

[Screen the source before preview or load](../docs/imports/MOVING.md). Exclude erased people, former addresses, new IDs and linked rows. Pause any intake you cannot screen. A move key gives no permission to send. [Check stops and returns](../MIGRATION-RECOVERY.md#check-stops-and-erased-people) separately.

The agent makes an empty file that only its own user account can read (mode 0600, in a folder with mode 0700), outside any shared, synced or public folder and outside every repository. The owner and the agent must be able to open the same file. The key never goes into a chat, a mail, a ticket or a command line. For a copy of Orbit before the move, the owner uses **Settings › Data › Export and restore**, which needs no key.

## The owner’s steps

1. Open `/agents/keys` as the owner. **If you see Mail me a link, stop there.** On 0.4.72 it fails before sending. Do not retry or share a sign-in. If you cannot stop a key, tell the maintainer. Continue only if your own verified session already offers key creation.
2. Give the key a name, such as “Move from Pipedrive”, choose **Look and work** and the shortest time that covers the move.
3. Copy the key, open the agent’s file, paste, save. Nothing else may stand in the file. Orbit shows the key only once.
4. Copy something else, so that the key is no longer what you paste next.

## While it is in use

The agent passes the private file with `--key-file`. Keep company policy and required approvals in force for each step. A held or refused command grants nothing. Check Activity, the saved receipt and any waiting checkpoint before deciding what remains. If a key is refused or expired, stop and tell the owner. Never substitute an owner session. Never retry a refusal or replay uncertain work.

On a Business-linked installation the owner can pause imports under **Records coming in** on Agents. Pause connected mailboxes, calendars, forms and other unscreened intake separately.

## At the end

1. Press **Stop** beside the key on `/agents/keys`.
2. Confirm revocation on the page and remove the private file. Signing out or deleting the file alone leaves the key active.
3. Decide how long the agent keeps the receipt. It names customers, and `undo` needs it.

## With the owner’s sign-in instead?

Never share the owner’s sign-in. Team access needs its own owner decision. [Review earlier moves](../docs/imports/MOVING.md#check-an-earlier-move) before acting on a saved checkpoint. Never restore an older copy or replay a move.
