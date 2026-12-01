# Record policy extensions

The buyer-owned implementations live in `src/ext/records.ts`. Their interfaces
are checked by TypeScript and their defaults implement the contract.

| Extension point | Export | Editable decisions |
| --- | --- | --- |
| `operator.management.v1` | `operatorManagementPolicy` | `canInvite` and `canRemove` receive the acting operator and requested operation. Both return true by default. |
| `record.identity.v1` | `recordIdentityPolicy` | `contactKey` and `companyKey` supply exact identity keys to record editing, imports, quick creation and signed source linking. The defaults trim and lowercase email, strip leading `www.` from domains, and exclude configured free-mail domains. |
| `opportunity.assignment.v1` | `opportunityAssignmentPolicy` | `ownerForNewOpportunity` receives the acting operator and eligible operator IDs. By default it returns the sole eligible operator or the acting operator. The Records and Workbench create APIs consult it only when the owner property is omitted. The Workbench form submits its Owner choice explicitly, including null for **Unassigned**. Published forms use their own reviewed routing settings. |

These are source extensions, so an owner can edit and test them in their fork.
The current opportunity assignment default described above differs from the
unassigned default required by [RECORD-007](CONTRACT.md#record-007--ownership).
Keep stored keys consistent with the selected identity policy. Existing aliases
remain identity reservations until the surviving contact or company is deleted.
The setup operator's self-removal protection and the authenticated, reviewed
customer-send boundary remain enforced outside these policies.

`tests/core/records-search.test.ts` exercises native record, relationship and
opportunity creation paths. Test changes through the entry point your team uses.
