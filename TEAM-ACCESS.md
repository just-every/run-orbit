# Give a teammate limited access

In **Settings › Team**, use **Collaborators** for teammates who need a limited
view. The **People** section adds people with full workspace access. Use
**Guest** for record-by-record access, **Analyst** for workspace-wide reading
and reports, or **Seller** for workspace-wide record work. Start with Guest
when a person needs only a few records.

1. Enter the person's address, select **Guest**, and choose **Create invitation**.
   Copy the invitation link while the confirmation is visible. Locally, open
   it in a private browser window on the same computer and choose **Accept
   invitation as EMAIL**. For a hosted installation, send it to the invited
   address. They open it and confirm the sign-in link Orbit emails them.
2. Return to **Settings › Team** as the owner. After the invitation is accepted, choose **Refresh invitations and
   collaborators**. Under **Share a record with a collaborator**, choose the person,
   record type and record. Tick just the fields they need. The **Custom fields** checkbox grants ordinary
   custom fields as a group and can cover values added later. Leave it clear if
   the teammate only needs the title, stage or other individually listed fields.
3. Choose **See these fields** for read-only work, enter the purpose and choose
   **Share these fields**. Include notes, calls and meetings only if their
   contents are needed too. A grant to see the Company field can also show the
   linked company's name.
4. In the invited session, open **Shared records**, pick the record type and
   search for one of the shared values. Verify the expected fields appear.
   Check that another record and an unshared field are absent and the guest
   cannot open Settings › Data. Revoke the grant as owner when the work ends,
   or use **Remove collaborator** to revoke their session and access.

A dev persona is useful for testing a profile. Use a real invitation and an
independent browser session to rehearse onboarding a colleague. Archive restore
preserves identities and attribution. It removes collaborator memberships,
including the workspace-wide Analyst and Seller roles, along with grants and
invitations. Invite the person again and review their role and grants at the
destination. [Backup and restore](OPERATIONS.md#moving-data)
