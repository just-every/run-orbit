# Let an agent bring your records in

The commands that move a company into an online Orbit work with the installation owner’s own sign-in. This page says how the owner hands it over, what it allows, and how it ends. The agent reads it first and tells the owner each step in its own words.

**What it is.** When you sign in, Orbit gives your browser one long code, so that it need not ask again on every page. Whoever has the code is signed in as you: they can do everything you can, writing to customers included. There is no smaller key for a move yet. It works until you press **Sign out**, and for 14 days at most.

**If you would rather not.** Import the files yourself under **Settings › Data** and let the agent prepare them. Planned work does not come in that way.

## Before

The agent makes an empty file that only its own user account can read (mode 0600, in a folder with mode 0700), outside any shared, synced or public folder and outside every repository. The owner and the agent must be able to open the same file. If they work on different computers, the owner runs the agent on theirs for this step. The code never goes into a chat, a mail, a ticket or a command line. For a copy of Orbit before the move, the owner uses **Settings › Data › Export and restore**, which needs no code; `rer export` reads one only from inside the checkout.

## The owner’s steps

1. Open Orbit at its own address and sign in as the installation owner. A colleague’s sign-in is refused.
2. Press **F12** (on a Mac **⌥⌘I**). A panel with technical words opens; looking at it changes nothing. In Safari, first turn on **Settings › Advanced › Show features for web developers**.
3. In Chrome or Edge choose **Application** at the top of the panel; if it is not there, it is behind **»**. In Firefox and Safari choose **Storage**.
4. On the left, open **Cookies** with the small arrow beside it, and click the address of your Orbit.
5. Find the row `__Host-orbit_session`. If the names are cut off, pull the column wider. Double-click the long text under **Value** and copy it. The panel shows the whole text below the table, so do this without sharing your screen.
6. Open the agent’s file, paste, save. The text alone is right, and so is `__Host-orbit_session=` with the text behind it. Nothing else may stand in the file.
7. Close the panel, and copy something else, so that the code is no longer what you paste next.

Nobody needs you to paste anything *into* that panel. If a page or a person asks for that, say no.

## While it is in use

Go on using Orbit. Closing the tab changes nothing. **Sign out** in the same browser stops the agent at once, also in the middle of a move: what is in stays in, and nothing is lost. Then sign in again, put the new code in the same file, and let the agent run the same command again. It goes on where it was. The same holds when the 14 days are over.

## At the end

1. Press **Sign out** in the browser the code came from. That ends it everywhere. Deleting the file alone does not.
2. The agent checks that its command is now refused, and deletes the file.
3. Sign in again with a new link from your mail.
4. Decide how long the agent keeps the receipt. It names customers, and `undo` needs it.
