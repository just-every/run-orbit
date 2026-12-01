# Atlas Robotics

Atlas Robotics is a fictional 120-person Berlin startup that sells autonomous
pallet-moving robots to warehouse operators. Sales engineers qualify the
operating temperature before recommending a pilot. Procurement and site-safety
teams often need two weeks to review the pilot scope.

## Start the example

Use a fresh checkout and follow the [local setup guide](../../README.md#run-an-existing-checkout).
Copy the example settings before `rer setup` so the first build picks up the brand.

```sh
cp examples/atlas-robotics/config.ts src/ext/config.ts
rer setup --owner-email owner@atlas-robotics.example
rer dev --detach
```

Open the private `RER_OPEN` link. On the first-run form enter **Mara Vogel**,
**Atlas Robotics**, **Europe/Berlin** and **EUR**. Keep the offered pipeline
stages and finish setup. The local app labels its brand **Atlas Robotics Dev**.

## Brand the customer enquiry page

The example settings use deep teal (`#075c73`) for the installed accent. The
customer copy is managed in the published form, where Atlas can review exactly
what a warehouse operator will see.

Open Settings › Forms (`/app/settings/forms`) and enter these values.

| Form editor | Value |
| --- | --- |
| Page title | Warehouse robot pilots · Atlas Robotics |
| Page heading | Plan a warehouse robot pilot with Atlas Robotics |
| Form title | Tell us about your warehouse |
| Page text | Tell our Berlin team how your pallets move today and whether the pilot will run in ambient or refrigerated aisles. We'll follow up to scope a site assessment. |
| Optional consent wording | Atlas Robotics may email me about this pilot enquiry. |

Keep the standard form fields. Select **Save form text**. Set **Public path** to
`warehouse-pilot`, choose a future expiry, and select **Compile saved revision**.
Review the preview, then choose **Approve reviewed page** and **Publish approved
page**. Open `/p/warehouse-pilot` in a signed-out window to see the exact wording
and teal submit button. The example runs locally and uses no customer credentials.

## Record the deployment environment

1. In Settings › Pipeline › Fields (`/app/settings/pipeline`), choose
   **Companies** and define a **Picklist** named **Deployment environment**.
   Enter these options on separate lines: **Ambient warehouse**,
   **Cold storage**, **Mixed temperature**. Leave Required and Unique unchecked
   so sellers can add a company while site details are pending. Choose
   **Preview affected records** and apply the reviewed change.
2. In Records › Companies, select **New company**. Create **SpreeFulfil
   Logistics**, website `spreefulfil.example`, with **Cold storage** selected.
3. On the Companies list, open **View options › Visible columns**, tick
   **Deployment environment**, and optionally save the view as **Deployment
   planning**. Type `Cold storage` into the list search. SpreeFulfil should
   remain visible with its deployment environment alongside its name.

## Give site teams time to reply

In Settings › Workspace › Deal timing (`/app/settings/workspace`), change
**Working days to wait for a customer's reply** from **5** to **10**. Tab out
and wait for **Saved**. This gives warehouse procurement and safety teams two
working weeks before Orbit raises an awaiting-response follow-up.

## Export and restore the Records archive

```sh
rer dev --stop
mkdir -p exports
rer export --output exports/atlas-robotics.rer
```

The archive contains the definition under `record_custom_fields`,
`"deployment_environment":"Cold storage"` in the company's custom field
data, and the timing rule in `workspace_settings`. Keep the archive private.

In an empty receiving checkout, apply the same example config, then follow the
[restore instructions](../../README.md#verify-reset-and-move-data). Set up the
restored installation with the same owner email. Search Companies for **Cold
storage** and check that **SpreeFulfil Logistics** appears. In Settings, confirm
the picklist options and the ten-working-day reply window. To take enquiries
again, reopen the restored form publication, review and approve a fresh contact
limit and expiry, then publish.
