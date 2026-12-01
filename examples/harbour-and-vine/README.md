# Harbour & Vine

Harbour & Vine is a fictional Melbourne wine bar and bottle shop with 18 staff.
Carlton hosts private tastings and Richmond handles most bottle pickups and
corporate orders. Both locations accept group bookings. The duty manager needs
to find each account's preferred location and catch unanswered enquiries before
customers make other plans. Sam Taylor owns the business. Each site has one
duty manager and six floor staff, and three cellar and logistics staff work
across both sites.

## Try the example

1. In a disposable checkout, replace the contents of `src/ext/config.ts` with
   the following line. Run the [checkout setup](../../README.md#work-from-an-existing-clone)
   and sign in using the private link. `owner@harbourandvine.example` is a
   fictional local owner address.

   ```ts
   export { orbitConfig } from '../../examples/harbour-and-vine/brand';
   ```

2. At first-run setup, enter Sam Taylor, Harbour & Vine, `Australia/Melbourne`,
   `AUD`, and one stage per line: Enquiry, Details agreed, Booking offered.
   These are shared booking and order stages. In a signed-out window, the Lobby
   and sign-in show Harbour & Vine and its burgundy accent.
3. In **Settings › Forms**, set **Page title** to **Harbour & Vine enquiries**,
   **Page heading** to **Book a tasting or organise a wine order**, and
   **Form title** to **Tell us what you're planning**. Set **Page text** to
   “For private tastings, group bookings or bottle orders, tell us which shop
   you’d like to visit, your preferred date and the number of guests or
   bottles. Our Carlton or Richmond team will get back to you.”
   Enter **Please contact me about this enquiry** as consent wording. Save,
   compile with the slug `harbour-and-vine`, review the burgundy button and text,
   approve, then publish. Open `/p/harbour-and-vine` on this local installation.
4. In **Settings › Pipeline › Fields**, define an optional Company picklist
   called **Preferred site**, key `preferred_site`, with **Carlton** and
   **Richmond** as its two options. Preview and confirm. Create the fictional
   account **Yarra Studio** with **Richmond** selected on the New company form.
   In **Companies › View options**, show **Preferred site** and save a
   workspace view called **Accounts by site**. Search **Richmond** and check
   that Yarra Studio appears with its selected site.
5. In **Settings › Workspace › Deal timing**, set **Working days before reply
   follow-up** to **2** and leave the field to save it. Reload and check the
   value. A Friday reply with no recorded follow-up comes due in Brief at the
   same local time on Tuesday. The same interval sets the follow-up deadline
   after Orbit sends customer mail.
6. Stop dev and run `rer export --output exports/harbour-and-vine.rer`.
   The archive contains the `preferred_site` field definition and Yarra
   Studio's Richmond value. Keep the generated archive private.

The business name and accent use the source profile. The form copy, picklist,
saved view and timing rule use Orbit's existing settings and publication flow.
Orbit provides the reusable create, search and branding support.
