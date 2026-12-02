# Meridian Instruments HubSpot export

This fictional 24-user sales account uses reserved example.com addresses. The CSVs follow HubSpot’s English record export and Users & Teams filtered-view export layouts. The opt-in file represents a separate contact segment export for the Account follow-up subscription. The activity files are saved CRM v3 list response pages. The Orbit manifest refers to those files without requiring provider credentials.

The test covers multiline Unicode, record IDs beyond JavaScript’s safe integer range, conflicting identities, a deal in an unsupported currency, closed deals, a local date on a daylight-saving transition, archived and unassociated notes, email history, attachment references, active and inactive users, positive consent and conflicting email stops. The export was synthesized from HubSpot’s public format documentation. It contains no downloaded private account data.

See the [mapping and rehearsal procedure](../../../tools/hubspot-move.md).
