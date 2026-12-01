# Northwind Freight

Northwind is a fictional 60-truck carrier based in Columbus, Ohio. Its dry vans
run regional truckload and dedicated lanes across Ohio and adjacent states.
Morgan Reed runs the quote desk. A dispatch assistant verifies lanes and
equipment while the quote desk handles customer rates and communication.

## Apply the brand to your copy

From the edition root, use `git apply --check examples/northwind-freight/brand.patch`
and then `git apply examples/northwind-freight/brand.patch`. The patch uses
`src/ext/config.ts` for display name and description, `src/identity.ts` for
Lobby copy and `public/rer-theme.css` for blue (#234876). Keep the
`{deployment}` placeholder in the Lobby purpose. The run-site build checks it
and substitutes the configured deployment name. The public form compiled
its colour directly into the reviewed artifact, so the example makes a small
edit to `src/core/features/publication/fixed-compiler.ts`. The published page
gets that colour when compiled and approved. Keep the patch applied only in
the business copy and save that copy's commit and source lock with its archive.

## Set up the quote desk

1. Run `rer install`, then `rer setup --owner-email dispatch-owner@northwind-freight.test`
   and `rer dev` in the adapted checkout. Open the private local sign-in link.
   In first-run setup enter Morgan Reed, Northwind Freight, **America/New_York**,
   and USD. Keep the starter pipeline for the exercise.
   [Local setup](../../RUN-LOCALLY.md#install-for-a-real-owner)
2. In **Settings › Pipeline › Fields**, select **Deals**. If the editor is
   closed, open **Define or change a field**. Add a Text field called
   **Service lane**. Confirm the generated key is `service_lane`.
   Leave it optional. Choose **Preview affected records** and **Apply reviewed
   definition**.
3. In **Settings › Forms**, choose **New form** and set the page title to “Northwind Freight | Request a
   quote”, the heading to “Request a Northwind Freight quote” and the form title
   to “Request a freight quote”. For page text use “Our 60-truck Columbus fleet
   handles dry-van freight across Ohio and nearby states. Tell us the lane and
   when the load will be ready.” Leave optional consent wording blank to use
   the built-in quote enquiry disclosure for one-to-one follow-up.
4. Keep the required **Name** and **Email** fields. Choose **Add visitor field** and add a required **Text** field
   called **Pickup and delivery cities**. Set **Save to** to **New deal**,
   **Property** to **Custom property**, **Custom property key** to `service_lane`,
   and **Custom property type** to **Text**. Keep **Create an opportunity in NOW** selected and choose your
   first stage. Under **Contact owner**, change **Assignment** from **Unassigned
   queue** to **One fixed operator** and select Morgan. New quote contacts go
   to the quote desk. Existing contact ownership is preserved.
5. Choose **Save form text**, enter `request-a-freight-quote` as the public path
   and **Compile saved revision**. Review the exact page and choose **Approve
   reviewed page**, then **Publish approved page**. Open the local public URL and
   submit a test quote for **Marysville Findlay** from a fictitious business
   mailbox such as `casey@buckeye-packaging.test`. Check the new contact owner
   and the deal's Service lane.

## Run the handover checks

- In **Records › Opportunities**, open **View options**, enable the **Service
  lane** column and **Save new view** as “Quote desk lanes”. For a lane-only
  query, use **Settings › Team › Shared records**, set **Record type** to
  **Opportunities**, and type “Marysville” in **Search permitted fields**. The
  main Records list search uses core text and timeline search.
- Invite `dispatch-assistant@northwind-freight.test` as a Guest. Share the quote
  deal's **Title** and **Stage** with **See these fields** so the assistant can
  check the quote desk handoff. Leave **Value**, **Custom fields** and activity
  clear. In the Guest session, find the deal by title. Verify that a search for
  “Marysville” alone returns no deal and that Settings › Data returns them to
  Shared records. [Teammate guide](../../TEAM-ACCESS.md)
- Use the local CLI to back up the workspace and restore into a fresh checkout
  of the same adapted commit. Compare the saved view, field definition, lane
  value, contact owner and archive hashes. Check that the restored quote
  publication is withdrawn and the Guest needs a new invitation and grant.
  [Local backup and restore](../../OPERATIONS.md#back-up-and-restore-locally)
- In a disposable checkout, practice integrating the next release and verify
  this same quote and access journey before upgrading the business copy.
  [Source upgrade](../../AUTHORING.md#update-an-adapted-copy)
