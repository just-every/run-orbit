# Connected applications

A connected application is another program, for example your own Penny, that reads records you choose in Orbit, and can propose handoff tasks, on your behalf. It never gets your password. It can never send or approve customer mail, invite people or change who signs in. You set it up in Orbit under **Settings › Team › Connected applications** (`/delegation/settings`), and everything below can be done from that page.

## Do you need this?

Only when an application's setup asks you to connect Orbit. Today that is Penny's Learning, which reads chosen Orbit opportunities as evidence. If you use no such application, there is nothing to do: Orbit works fully without it.

## Two words used here

- **Consent**: Orbit shows you exactly which records the application asks for and what it wants to do with them. Nothing happens until you choose **Allow selected access**. If you signed in more than 10 minutes ago, Orbit first emails you a “Confirm it's you” link to open in the same browser.
- **Delegation** gives the application the actions and records you approve. You choose **30 days** (the default) or **Until revoked** (no automatic expiry). You can revoke either at any time. Existing grants keep their original deadlines and records.

Choose only the actions the application needs.

| On the consent page | What it means |
| --- | --- |
| Read the chosen records (`crm.evidence.read`) | It lists names and reads current evidence for selected records. For either duration, choose related contacts, companies, signals and handoff tasks individually. Pre-update grants retain their original opportunity context, including its contacts, company and handoffs. |
| Propose handoff tasks on the chosen opportunities | It adds internal tasks, which a person accepts, edits or dismisses. |
| Propose cited changes | A person reviews each proposed change. The application can follow its own proposal notices. |

## Step 1: Register the application

Fill in two values and choose **Register application**.

- **Client identifier**: a short name for the application, using letters, numbers, `-` and `_`, for example `penny`. If the application's setup names one, use exactly that; otherwise choose one.
- **Exact callback URL**: where Orbit sends you back after you choose Allow. Use the address the application's setup gives you. If it gives none, as with Penny today, keep Orbit's own address, which the page fills in for you: your Orbit address followed by `/delegation/callback`, for example `https://orbit.example.com/delegation/callback`. Orbit then shows you the access key to paste into the application.

Tick “The application runs on this computer” only for a test copy of the application whose callback starts with `http://localhost` or `http://127.0.0.1`. Every other callback must start with `https://`.

## Step 2: Connect it

1. For Orbit's callback, choose **Connect** beside the application. Choose a record type, search by name and tick each record. **Next page** and **Search** keep earlier choices. Untick a record under **Chosen records** to remove it. To share more than 100 records, keep paging. A later search match never joins the grant automatically.
2. Choose the actions and select **Continue to consent**. For an application with its own callback, start in that application. It opens the same review in Orbit.
3. Check the application, person, actions, record count, names and IDs. Choose **30 days** or **Until revoked**, then **Allow selected access**. Cancel if anything looks wrong. If Orbit asks for confirmation, open “Confirm it's you” in the same browser, return to the review tab, choose the duration again and allow within ten minutes.
4. With Orbit's callback, copy the access key directly to the application's private settings. Orbit shows it once. With an external callback, the application completes the exchange.

## Step 3: Check that it works

Open **Connected applications** and choose **Check this connection** beside the grant. Check its duration and records. For read access, have the application list the records and open a selected record as evidence. A removed person, disabled application, expiry, revocation or restore stops access.

To change the selection or duration, **Revoke** the old grant, connect again and replace the key in the application. Each approval creates a separate grant. **Revoke** stops just that grant immediately. **Disable application** stops all grants for that application.

## Example: connecting Penny

1. In Orbit, register client identifier `penny` and keep Orbit's own callback, for example `https://orbit.example.com/delegation/callback`.
2. Choose **Connect** beside penny. Search for the opportunities Penny should learn from, tick them, keep “Read the chosen records” and choose **Continue to consent**.
3. Review the names and duration. Choose **Until revoked** for ongoing access or keep **30 days**, then choose **Allow selected access**. Complete confirmation if asked.
4. Orbit shows “Test passed: penny can read 2 records as …”, the access key, and an `orbit` section like this one to paste into Penny's `PENNY_LEARNING` deployment setting:

   ```json
   {
     "origin": "https://orbit.example.com",
     "token": "the access key Orbit showed",
     "installationId": "the installation ID Orbit showed",
     "audiencePrincipalIds": ["the Orbit people who can see these records"],
     "readCostMicros": 0
   }
   ```

5. Penny lists the records by name with the records call below, and reads each one as evidence.

## For application developers

Orbit speaks `rer-delegation/1`; the calls, scopes and errors are in [Delegation protocol](DELEGATION-PROTOCOL.md).
