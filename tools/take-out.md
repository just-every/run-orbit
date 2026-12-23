# Take the company’s records out of Orbit

One command writes the company’s sales records as CSV files that a spreadsheet or another CRM can open. It reads Orbit as the installation owner and changes nothing, so it is safe to try while the company still sells through Orbit.

```sh
pnpm exec tsx scripts/take-out.ts \
  --origin http://127.0.0.1:8787 --dev-key-file .rer/local/dev-key.env \
  --folder /private/path/orbit-files-2027-01-31
```

On a hosted installation use `--session-file` with the owner’s session cookie in an owner-only file instead of the development key. Name a new folder each time. The files hold customer data: keep them private.

| File | What it holds |
| --- | --- |
| `companies.csv`, `contacts.csv`, `deals.csv` | Every record with its owner and custom fields. Deals have their stage, status, amount, the day they were decided and the reason. An amount that nobody entered is empty, never 0. |
| `emails.csv` | Every letter: brought in, sent and answered, with its words, time and direction |
| `notes.csv`, `calls.csv`, `meetings.csv` | What was typed in, and what people wrote in an enquiry form |
| `tasks.csv` | Open and completed tasks |
| `stops.csv` | Every address Orbit does not write to. Give this one to the next tool first. |
| `counts.json` | The totals to hold against Orbit, and `notInTheFiles`: how many history entries of each kind stay behind |
| `move.json` | The stages and owners, so that the [sheet move-in command](sheet-move.md) can read the same folder |

`stops.csv` holds both the people who asked to be left alone and the people who never gave permission; Orbit does not keep the two apart. Do not write to anyone on it without asking the owner. `subscribed` under `permission` in `contacts.csv` only means that Orbit may email the person. It is not proof that they asked for advertising.

`sent` means that the mail provider accepted the letter. Times in the letter, note and task files are UTC. A file appears only when it has rows.

## The last day

1. Show the owner the totals in `counts.json` beside the ones in Orbit.
2. Agree the day after which nobody types into Orbit. Turn off the public forms and the follow-ups that are waiting, and point the website and the reply address somewhere else. A form or a reply address that still leads to Orbit goes on collecting mail nobody reads.
3. Run the command once more after that, and hand over these files.
4. Keep the whole workspace too. A [full archive](../AGENTS.md#back-up-and-restore) can be restored into another Orbit; these files cannot bring back approvals, history or settings.

Letters that were written and never sent, bills, payments, forms, templates, settings, approvals and the change history are not in the files. Bills and payments are in the company’s own books.
