# Meridian Workshop HubSpot export

This synthetic account uses invented people and example.com addresses. The CSVs follow the English HubSpot CRM record and Users & Teams exports. The notes and archive files follow the CRM v3 list response structure. The confirmed-subscribers CSV represents a separately filtered, confirmed one-to-one segment. Its intentional inconsistencies exercise the stops-first reconciliation.

| Source | Rows | Details |
| --- | ---: | --- |
| Companies | 48 | Domains, Unicode, multiline description and an unmapped industry field |
| Contacts | 242 | CRLF, BOM, 16-digit IDs, phone, four conflicts across two duplicate cases |
| Deals | 100 | Open, won and lost, two contacts per deal, date-only values and an offset crossing midnight UTC |
| Notes | 61 | 60 active, one archived, Unicode, quoted multiline HTML and three attachment IDs |
| Archived contacts and deals | 3 | Non-live records from separate archived API lists |
| Tickets | 2 | Unsupported records with stable IDs |
| Confirmed segment | 106 | Four source stops, two refused contacts, one absent contact |
| Standalone suppression | 1 | Opt-out retained without a live contact |
| Active staff | 17 | Owner, 15 selected sales staff and one restricted staff member |
| Non-active staff | 2 | Deactivated and pending people whose access stays off |

Source format references are collected in [Move HubSpot files in with an agent](../../../docs/imports/MOVING.md#move-hubspot-files-in-with-an-agent).
