# Orbit target product contract

Orbit is the owned sales CRM a US small sales team buys instead of HubSpot Sales Hub, Pipedrive or Salesforce Sales Cloud, with sourced prospect research and customer evidence guiding its records, priorities and follow-up.

## Product target

| | |
| --- | --- |
| Category | Sales CRM |
| Incumbents a buyer switches from | HubSpot Sales Hub, Pipedrive, Salesforce Sales Cloud |
| Up-and-comers it must also beat | Attio, Day.ai, Twenty, Unify, Amplemarket Duo and Common Room |
| First buyer | A US small-business sales manager and their reps, selling in USD, using Google Workspace or Microsoft 365, working across US timezones and US daylight-saving transitions |

The primary journey: Bring customer records across, qualify a sourced prospect, contact them through an eligible channel, and reconcile the reply or stop in Orbit’s sales history.

## How to read this contract

- This follows the RER contract standard; clause ids keep their meaning through splits.
- Core, Agent surface and Later are reported separately.
- Done means every acceptance point has recorded proof through Orbit’s own doors.
- Field proof records real-world qualification separately and never blocks done.
- ACCEPTANCE.md and docs/CLAIMS.md are generated from this file.

## Door rules

- **D-1.** Suppression is person-specific. A recorded unsubscribe, permanent bounce or do-not-contact stop wins over import, capture, merge, automation and dispatch; an unattributed multi-recipient request pauses work until resolved under OUT-031.
- **D-2.** Exact identity and evidence. A name, score, inferred event or outside text never supplies an identity match, contactability or action authority; the relevant saved review and current records decide.
- **D-3.** Agent actions carry server-computed fleet risk classes. The company's policy decides every disposition; the seed supplies no approval preset.

## Shared duties (Base)

| Base duty | Duty | Delta clauses | Base journey |
| --- | --- | --- | --- |
| BASE-ACCESS-001 | Sign-in | PUBLIC-001, PUBLIC-002, PUBLIC-003, PUBLIC-004 | not run |
| BASE-ACCESS-002 | Sessions | PUBLIC-001, PUBLIC-002, PUBLIC-003, PUBLIC-004, DELEGATE-001, MOBILE-001 | not run |
| BASE-ACCESS-003 | Public endpoints | none | not run |
| BASE-ACCESS-004 | Server-side authorisation | TEAM-001, TEAM-002, TEAM-003, TEAM-004, SIGNAL-001, SIGNAL-002, SIGNAL-003, SIGNAL-004, SIGNAL-005, SIGNAL-006, SIGNAL-007, SIGNAL-008, SIGNAL-009, DELEGATE-001, TEAM-005, TEAM-006, TEAM-007, TEAM-008 | not run |
| BASE-INPUT-001 | Validation | RECORD-001, RECORD-002, RECORD-003, RECORD-004, RECORD-005, RECORD-006, RECORD-007, RECORD-008, RECORD-009, RECORD-010, RECORD-011, RECORD-012, RECORD-013, SIGNAL-001, SIGNAL-002, SIGNAL-003, SIGNAL-004, SIGNAL-005, SIGNAL-006, SIGNAL-007, SIGNAL-008, SIGNAL-009, CAPTURE-001, CAPTURE-002, CAPTURE-003, CAPTURE-004, CAPTURE-005, CAPTURE-006, CAPTURE-007, CAPTURE-008, CAPTURE-009, OPP-001, OPP-002, OPP-003, OPP-004, OPP-005, OPP-006, OPP-007, OPP-008, OPP-009, RECORD-014, RECORD-015, RECORD-016, RECORD-019, RECORD-020, RECORD-021, RECORD-022, RECORD-017, RECORD-023, RECORD-024, RECORD-018, RECORD-025, RECORD-026, RECORD-027, MIGRATE-001, MIGRATE-002, MIGRATE-003, CAPTURE-010, CAPTURE-011, CAPTURE-012, CAPTURE-013, CAPTURE-014, FORM-001, FORM-002, FORM-003, FORM-004, API-001, API-002, API-003 | not run |
| BASE-INPUT-002 | HTML | none | not run |
| BASE-INPUT-003 | Uploads | RECORD-001, RECORD-002, RECORD-003, RECORD-004, RECORD-005, RECORD-006, RECORD-007, RECORD-008, RECORD-009, RECORD-010, RECORD-011, RECORD-012, RECORD-013, RECORD-014, RECORD-015, RECORD-016, RECORD-019, RECORD-020, RECORD-021, RECORD-022, RECORD-017, RECORD-023, RECORD-024, RECORD-018, RECORD-025, RECORD-026, RECORD-027 | not run |
| BASE-SECRET-001 | No leakage | CAPTURE-001, CAPTURE-002, CAPTURE-003, CAPTURE-004, CAPTURE-005, CAPTURE-006, CAPTURE-007, CAPTURE-008, CAPTURE-009, AI-001, AI-002, AI-003, AI-004, CAPTURE-010, CAPTURE-011, CAPTURE-012, CAPTURE-013, CAPTURE-014, INTEGRATE-001, INTEGRATE-002, INTEGRATE-003, INTEGRATE-004, INTEGRATE-005, INTEGRATE-009, INTEGRATE-010, INTEGRATE-011, INTEGRATE-006, INTEGRATE-007, INTEGRATE-008, API-001, API-002, API-003, OPS-001 | not run |
| BASE-SECRET-002 | Startup | none | not run |
| BASE-DATA-001 | Export and import | CAPTURE-001, CAPTURE-002, CAPTURE-003, CAPTURE-004, CAPTURE-005, CAPTURE-006, CAPTURE-007, CAPTURE-008, CAPTURE-009, DATA-001, DATA-002, MIGRATE-001, MIGRATE-002, MIGRATE-003, CAPTURE-010, CAPTURE-011, CAPTURE-012, CAPTURE-013, CAPTURE-014, REPORT-001, REPORT-002, REPORT-003, REPORT-004, QUOTE-001, DATA-003 | not run |
| BASE-DATA-002 | Retention | none | not run |
| BASE-DATA-003 | Erasure | RECORD-001, RECORD-002, RECORD-003, RECORD-004, RECORD-005, RECORD-006, RECORD-007, RECORD-008, RECORD-009, RECORD-010, RECORD-011, RECORD-012, RECORD-013, CAPTURE-001, CAPTURE-002, CAPTURE-003, CAPTURE-004, CAPTURE-005, CAPTURE-006, CAPTURE-007, CAPTURE-008, CAPTURE-009, DATA-001, DATA-002, RECORD-014, RECORD-015, RECORD-016, RECORD-019, RECORD-020, RECORD-021, RECORD-022, RECORD-017, RECORD-023, RECORD-024, RECORD-018, RECORD-025, RECORD-026, RECORD-027, CAPTURE-010, CAPTURE-011, CAPTURE-012, CAPTURE-013, CAPTURE-014, CALL-001, CALL-002, CALL-003, DATA-003 | not run |
| BASE-DATA-004 | Outbound flows | CAPTURE-001, CAPTURE-002, CAPTURE-003, CAPTURE-004, CAPTURE-005, CAPTURE-006, CAPTURE-007, CAPTURE-008, CAPTURE-009, AI-001, AI-002, AI-003, AI-004, CAPTURE-010, CAPTURE-011, CAPTURE-012, CAPTURE-013, CAPTURE-014, INTEGRATE-001, INTEGRATE-002, INTEGRATE-003, INTEGRATE-004, INTEGRATE-005, INTEGRATE-009, INTEGRATE-010, INTEGRATE-011, INTEGRATE-006, INTEGRATE-007, INTEGRATE-008, ENRICH-001, BOUNDARY-001 | not run |
| BASE-DATA-005 | Independence | none | not run |
| BASE-PUBLIC-001 | Privacy | PUBLIC-001, PUBLIC-002, PUBLIC-003, PUBLIC-004, FORM-001, FORM-002, FORM-003, FORM-004 | not run |
| BASE-PUBLIC-002 | Origins | FORM-001, FORM-002, FORM-003, FORM-004 | not run |
| BASE-PUBLIC-003 | Accessibility | none | not run |
| BASE-OPS-001 | Health | none | not run |
| BASE-OPS-002 | Migrations | OPS-001 | not run |
| BASE-OPS-003 | Idempotency | SIGNAL-001, SIGNAL-002, SIGNAL-003, SIGNAL-004, SIGNAL-005, SIGNAL-006, SIGNAL-007, SIGNAL-008, SIGNAL-009, OUT-001, OUT-002, OUT-003, OUT-004, OUT-005, OUT-006, OUT-007, OUT-008, OUT-009, OUT-010, OUT-011, OUT-012, OUT-013, OUT-014, OUT-015, OUT-016, OUT-021, OUT-022, OUT-017, OUT-023, OUT-018, OUT-024, OUT-025, OUT-026, OUT-019, OUT-027, OUT-028, OUT-020, OUT-029, OUT-030, OUT-031, OUT-032 | not run |
| BASE-OPS-004 | Failure is visible | none | not run |
| BASE-OPS-005 | Audit | none | not run |
| BASE-ROLE-001 | Roles through every door | TEAM-001, TEAM-002, TEAM-003, TEAM-004, RECORD-001, RECORD-002, RECORD-003, RECORD-004, RECORD-005, RECORD-006, RECORD-007, RECORD-008, RECORD-009, RECORD-010, RECORD-011, RECORD-012, RECORD-013, ACTION-001, ACTION-002, ACTION-003, ACTION-004, ACTION-005, OUT-001, OUT-002, OUT-003, OUT-004, OUT-005, OUT-006, OUT-007, OUT-008, OUT-009, OUT-010, OUT-011, OUT-012, BRIEF-001, BRIEF-002, BRIEF-003, BRIEF-004, BRIEF-005, NOTIFY-001, NOTIFY-002, TEAM-005, TEAM-006, TEAM-007, TEAM-008, RECORD-014, RECORD-015, RECORD-016, RECORD-019, RECORD-020, RECORD-021, RECORD-022, RECORD-017, RECORD-023, RECORD-024, RECORD-018, RECORD-025, RECORD-026, RECORD-027, OUT-013, OUT-014, OUT-015, OUT-016, OUT-021, OUT-022, OUT-017, OUT-023, OUT-018, OUT-024, OUT-025, OUT-026, OUT-019, OUT-027, OUT-028, OUT-020, OUT-029, OUT-030, OUT-031, OUT-032, OUT-033, TASK-001, NOTIFY-003, SEQUENCE-001, SEQUENCE-004, SEQUENCE-005, SEQUENCE-002, SEQUENCE-003, SEQUENCE-006, SEQUENCE-007, AUTO-001, AUTO-002, AUTO-003, AUTO-004, AUTO-005, AUTO-006, CALL-001, CALL-002, CALL-003, REPORT-001, REPORT-002, REPORT-003, REPORT-004, FORECAST-001, QUOTE-001, INTEGRATE-001, INTEGRATE-002, INTEGRATE-003, INTEGRATE-004, INTEGRATE-005, INTEGRATE-009, INTEGRATE-010, INTEGRATE-011, INTEGRATE-006, INTEGRATE-007, INTEGRATE-008, ENRICH-001, API-001, API-002, API-003 | not run |
| BASE-AUDIT-001 | Searchable, durable audit | DATA-001, DATA-002, AUTO-001, AUTO-002, AUTO-003, AUTO-004, AUTO-005, AUTO-006, FORECAST-001, DATA-003 | not run |
| BASE-BACKUP-001 | Independent backup, restore and rollback | none | not run |
| BASE-DATA-006 | Erasure respects retention and legal hold | none | not run |
| BASE-SIGNIN-001 | Standards-based SSO and lifecycle | PUBLIC-001, PUBLIC-002, PUBLIC-003, PUBLIC-004, OPS-001 | not run |
| BASE-SIGNIN-002 | Native multi-factor authentication | none | not run |
| BASE-INSTALL-001 | Free self-host and removal | OPS-001 | not run |
| BASE-MAIL-001 | Truthful mail outcomes | OUT-001, OUT-002, OUT-003, OUT-004, OUT-005, OUT-006, OUT-007, OUT-008, OUT-009, OUT-010, OUT-011, OUT-012, OUT-013, OUT-014, OUT-015, OUT-016, OUT-021, OUT-022, OUT-017, OUT-023, OUT-018, OUT-024, OUT-025, OUT-026, OUT-019, OUT-027, OUT-028, OUT-020, OUT-029, OUT-030, OUT-031, OUT-032, OUT-033, SEQUENCE-001, SEQUENCE-004, SEQUENCE-005, SEQUENCE-002, SEQUENCE-003, SEQUENCE-006, SEQUENCE-007 | not run |
| BASE-ACCESSIBILITY-001 | One accessibility bar | MOBILE-001 | not run |
| BASE-DOCS-001 | On-site docs from one contract | none | not run |
| BASE-AGENT-001 | One MCP door per seed | none | not run |
| BASE-AGENT-002 | The seed's jobs are tools, through the UI's own actions | AGENT-001, AGENT-002, AGENT-003, AGENT-004, AGENT-005, SURFACE-001, SURFACE-012 | not run |
| BASE-AGENT-003 | Records are resources | AGENT-001, AGENT-002, AGENT-003, AGENT-004, AGENT-005, SURFACE-010 | not run |
| BASE-AGENT-004 | Business identity and short-lived, audience-bound tokens | none | not run |
| BASE-AGENT-005 | An agent acts as a person in a role, never more | DELEGATE-001, AGENT-001, AGENT-002, AGENT-003, AGENT-004, AGENT-005, SURFACE-006 | not run |
| BASE-AGENT-006 | Every action declares its risk class | ENRICH-001, AGENT-001, AGENT-002, AGENT-003, AGENT-004, AGENT-005, SURFACE-001, SURFACE-002, SURFACE-003, SURFACE-004, SURFACE-005, SURFACE-006, SURFACE-007, SURFACE-008 | not run |
| BASE-AGENT-007 | The company's policy decides, at one chokepoint | ENRICH-001, AGENT-001, AGENT-002, AGENT-003, AGENT-004, AGENT-005, SURFACE-009, SURFACE-012 | not run |
| BASE-AGENT-008 | Truthful attribution | SURFACE-005, SURFACE-009 | not run |
| BASE-AGENT-009 | Every agent action is audited with its class and decision | SURFACE-011 | not run |
| BASE-AGENT-010 | Agents can follow changes | SURFACE-010 | not run |
| BASE-AGENT-011 | Limits are policy, and Pause stops everything | AGENT-001, AGENT-002, AGENT-003, AGENT-004, AGENT-005, SURFACE-011 | not run |
| BASE-AGENT-012 | Writes are idempotent and conflict-safe | none | not run |
| BASE-AGENT-013 | Manifest, docs and the conformance journey | SURFACE-001, SURFACE-013 | not run |

## Published clauses

- `TEAM-001`: *Tier:* Core · *Cites:* BASE-ROLE-001, BASE-ACCESS-004
- `TEAM-002`: *Tier:* Core · *Cites:* BASE-ROLE-001, BASE-ACCESS-004
- `TEAM-003`: *Tier:* Core · *Cites:* BASE-ROLE-001, BASE-ACCESS-004
- `TEAM-004`: *Tier:* Core · *Cites:* BASE-ROLE-001, BASE-ACCESS-004
- `RECORD-001`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-002`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-003`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-004`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003 · *Rules:* D-1
- `RECORD-005`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-006`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-007`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-008`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003 · *Rules:* D-1
- `RECORD-009`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-010`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-011`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `RECORD-012`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003 · *Rules:* D-1
- `RECORD-013`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003
- `SIGNAL-001`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `SIGNAL-002`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `SIGNAL-003`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `SIGNAL-004`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `SIGNAL-005`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `SIGNAL-006`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `SIGNAL-007`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `SIGNAL-008`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `SIGNAL-009`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-OPS-003, BASE-ACCESS-004 · *Rules:* D-2
- `CAPTURE-001`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2
- `CAPTURE-002`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2
- `CAPTURE-003`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2
- `CAPTURE-004`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2
- `CAPTURE-005`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2
- `CAPTURE-006`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2
- `CAPTURE-007`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2
- `CAPTURE-008`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2 · *Register:* R-6
- `CAPTURE-009`: *Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2
- `OPP-001`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `OPP-002`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `OPP-003`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `OPP-004`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `OPP-005`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `OPP-006`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `OPP-007`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `OPP-008`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `OPP-009`: *Tier:* Core · *Cites:* BASE-INPUT-001
- `ACTION-001`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `ACTION-002`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `ACTION-003`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `ACTION-004`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `ACTION-005`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `OUT-001`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-002`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-003`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-004`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-005`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-006`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-007`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-008`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-009`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-010`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-011`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `OUT-012`: *Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1
- `AI-001`: *Tier:* Core · *Cites:* BASE-DATA-004, BASE-SECRET-001
- `AI-002`: *Tier:* Core · *Cites:* BASE-DATA-004, BASE-SECRET-001
- `AI-003`: *Tier:* Core · *Cites:* BASE-DATA-004, BASE-SECRET-001
- `AI-004`: *Tier:* Core · *Cites:* BASE-DATA-004, BASE-SECRET-001
- `BRIEF-001`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `BRIEF-002`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `BRIEF-003`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `BRIEF-004`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `BRIEF-005`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `NOTIFY-001`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `NOTIFY-002`: *Tier:* Core · *Cites:* BASE-ROLE-001
- `PUBLIC-001`: *Tier:* Core · *Cites:* BASE-PUBLIC-001, BASE-ACCESS-001, BASE-ACCESS-002, BASE-SIGNIN-001 · *Register:* R-4, R-5
- `PUBLIC-002`: *Tier:* Core · *Cites:* BASE-PUBLIC-001, BASE-ACCESS-001, BASE-ACCESS-002, BASE-SIGNIN-001
- `PUBLIC-003`: *Tier:* Core · *Cites:* BASE-PUBLIC-001, BASE-ACCESS-001, BASE-ACCESS-002, BASE-SIGNIN-001
- `PUBLIC-004`: *Tier:* Core · *Cites:* BASE-PUBLIC-001, BASE-ACCESS-001, BASE-ACCESS-002, BASE-SIGNIN-001
- `DATA-001`: *Tier:* Core · *Cites:* BASE-DATA-001, BASE-DATA-003, BASE-AUDIT-001
- `DATA-002`: *Tier:* Core · *Cites:* BASE-DATA-001, BASE-DATA-003, BASE-AUDIT-001
- `DELEGATE-001`: *Tier:* Core · *Cites:* BASE-ACCESS-002, BASE-ACCESS-004, BASE-AGENT-005

### Operators and workspace

#### TEAM-001 — Equal operators

**Requirement.** Every active full operator has equal access to the whole workspace: every record, field and action. An invited collaborator reaches only the records, fields and actions shared with them, and the server refuses the rest; a hidden control never stands in for that refusal. Restricted sellers, managers and analysts with role grants are TEAM-005.

**Acceptance.**
1. Sign in as two full operators and an invited collaborator; confirm both operators reach every record and action, and that the collaborator is refused records, fields and actions outside the share through UI and APIs.

#### TEAM-002 — Management

**Requirement.** Any active full operator invites and removes operators in Settings. An invitation sends no email: the invited person requests their own sign-in link. Removing an operator revokes their sessions at once, and later sign-in requests for their address send no link. The setup owner can be removed only by themselves, and only while another active full operator exists. Invitations and removals are audited. Roles, teams and access review are TEAM-005; policy `operator.management.v1` may narrow who invites or removes without bypassing server-side checks.

**Acceptance.**
1. Invite an operator, sign in as them, remove them, and attempt a previously issued session and a new sign-in request; try to remove the setup owner as another operator and as the only operator.

#### TEAM-003 — One workspace

**Requirement.** A deployment holds one business workspace. Its name, US operating timezone, USD default currency, working hours, stale and awaiting-response intervals, signal sources and free-mail domains are configured in Settings. Multiple sales pipelines are configured under OPP-009 inside that workspace; a second isolated deployment is a separate installation, not an extra pipeline.

**Acceptance.**
1. Complete first-run setup with US timezone and USD, change working hours and stale intervals, reload, and observe the persisted settings across records.

#### TEAM-004 — Removal handover

**Requirement.** Removing an operator revokes their sessions, cancels their scheduled messages, and hands over or unassigns their open opportunities, open sales tasks and delegated handoffs. The removal review lists each of those sets, the remover chooses a receiving full operator or explicit unassignment for each, and the removal is refused until every set has a recorded choice or if the reviewed work changed meanwhile; revocation, cancellation and handover then happen together. Each handed-over opportunity gets one attributed owner-change timeline entry. Their notes, drafts, sent messages and timeline entries remain and stay attributed to them. Handing over owned contacts, leads, companies and custom-object records is RECORD-016, and active sequence enrollments are SEQUENCE-001.

**Acceptance.**
1. Remove an operator who owns an open opportunity, an open sales task, a delegated handoff and a scheduled message; choose a receiver for the opportunity and explicit unassignment for the rest, and verify revoked sessions, cancellation, the recorded choice per set, the attributed owner-change entry and attributed historical notes.

### Customer records

#### RECORD-001 — Core records

**Requirement.** Operators can create, edit, and delete contacts, companies, and opportunities. A contact requires a name or an email address and may also hold a phone number, job title, and timezone; a company requires a name and may hold one primary domain; an opportunity requires a title and holds a pipeline stage, a value in the workspace currency, zero or one owner, an expected close date, at most one company, and any number of contacts. Each entity listed in the declared custom-field entities also holds custom fields. Contact, lead, company and custom-object owners, independent of opportunity owners, are defined in RECORD-016.

**Acceptance.**
1. Through authenticated Records, create and edit a company, contact and USD opportunity with custom fields; reload and read back the associations and values.

#### RECORD-002 — Associations

**Requirement.** A contact has at most one primary company and can have further explicit company relationships under RECORD-015, and can belong to any number of opportunities. An opportunity with contacts names one primary as its default outreach recipient; a deal without a contact is never recommended an email follow-up. Changing an association moves no old timeline entry.

**Acceptance.**
1. Associate two contacts and a company with a deal, choose the primary recipient, change the associations, and confirm historical timeline entries stay put.

#### RECORD-003 — Identity keys

**Requirement.** A contact's key is its email address lowercased with surrounding whitespace removed; a company's key is its primary domain lowercased with a leading `www.` removed. A domain on the configured free-mail list is never a company key. Until an owner saves a list, the list is the common public mail providers. Creating or changing a record to a key another record already holds returns 409 with that record's ID and writes nothing. A record with no key is created and edited normally, and signals never link to it automatically. Orbit never merges records by name similarity, fuzzy match, or score. The default is the rules in this clause.

**Acceptance.**
1. Create case/whitespace email and domain collisions through Records; require a 409 naming the existing identity and no extra row; exercise free-mail and keyless records.

#### RECORD-004 — Duplicate merge

**Requirement.** Merging two contacts or two companies requires an operator to choose the surviving record and the value of every conflicting field. The request is bound to both reviewed record states; a changed record refuses the merge without modifying either record, requiring a new review. Contactability is not a reviewed choice: a do-not-contact stop that lands after review is inherited by the merge. The merge moves associations and timeline entries once, retires the other record's key as an alias so later signals carrying it link to the survivor, creates no signal, recommendation, or outreach, and records the retired ID in the audit trail.

**Acceptance.**
1. Review two duplicates, choose field values and survivor, then change one reviewed record and require refusal; review again and merge once, inheriting a concurrent stop.

#### RECORD-005 — Timeline

**Requirement.** A record's timeline lists its signals, stage and owner changes, notes, logged calls and meetings, recommendations, drafts, outbound attempts, replies, and merges, most recent occurred time first with ties broken by ID. Every entry shows its occurred time, its recorded time, and the operator, source, or feature that created it.

**Acceptance.**
1. Open a record containing mail, meetings, notes, changes and a merge; inspect occurred/recorded times, source and actor, including out-of-order events.

#### RECORD-006 — Search and views

**Requirement.** Operators can search contacts, companies, opportunities, and timeline text, and can filter opportunities by state, stage, owner, band, and queue. A first page holds at most 50 matches. Answering that first page within 500ms at the declared capacity in the installation manifest is a capacity target qualified separately; this release makes no capacity promise.

**Acceptance.**
1. Search records and timeline text, apply state/stage/owner/band/queue filters and verify results and the first-page cap; qualify the 500 ms p95 at declared capacity separately.

#### RECORD-007 — Ownership

**Requirement.** An opportunity has zero or one owner. Any operator can assign, reassign or unassign it; each change appears on its timeline as an attributed owner change and leaves its score unchanged. The default is an opportunity an operator creates is unassigned. An opportunity created from a published form's enquiry belongs to the operator who published the form. Owners of contacts, leads, companies and custom-object records, and notifications to a deal's new owner, are RECORD-021.

**Acceptance.**
1. Assign, reassign and unassign an opportunity through its native control; reload and inspect its attributed timeline without changing score.

#### RECORD-008 — Import

**Requirement.** Full native operators move contacts, companies, deals and notes through explicit CSV mappings and a mandatory saved dry run. New contacts are held by default unless mapped explicit subscribed permission or an explicit per-import operator contactability attestation permits contact. Existing do-not-contact stops always win. All suppression and remaining absent-consent holds publish before customer creation or sending; malformed suppression rows block application. Source IDs and explicit associations are retained with inert provenance. Existing native identities are associated without replacing their fields. Every rejected row names its file, row and reason and creates no customer record. Unchanged re-imports reuse native records, associations and notes. Base import-kit records originals, current-session authority, atomic progress and conflict-preserving undo; undo removes or restores only owned, unchanged effects and keeps native edits, their dependency closure and every stop, also those the import itself brought; only a hold for a missing permission ends, when the contact leaves with the import. No import approves outreach or grants operator access. Contact-owner and company-owner columns are mapped under RECORD-016. An agent whose permission names imports plans, applies and undoes them as the person it works for, under the company's policy. In an Orbit linked to a Business the owner can turn imports off and on at any time: the next part of a running import is then refused in plain words, while its progress and undo stay open.

**Acceptance.**
1. Move mapped contacts, companies, deals, notes and suppression from a CRM's CSV exports through saved preview and Apply; replay, change a source row, interrupt and undo while preserving native edits and stops.

#### RECORD-009 — Duplicate candidates

**Requirement.** Orbit lists contacts sharing a name across companies, including contacts with no company, and companies sharing a name, as duplicate candidates; names are compared lowercased with runs of whitespace collapsed. A candidate is a review item only: nothing is merged, altered, or hidden until an operator completes RECORD-004.

**Acceptance.**
1. Create same-name contacts across companies and keyless records; review candidates without a mutation, then complete a chosen merge explicitly.

#### RECORD-010 — Manual entries

**Requirement.** An operator can add a note to any record and log a call or meeting with an occurred time, duration, and attending contacts. A manual entry is attributed to its author, editable and deletable by any operator, never sent to a customer, and never contributes to a score. RECORD-017 adds @mentions of colleagues in these entries, and RECORD-018 attaches files to them.

**Acceptance.**
1. Log, edit and delete a note, call and meeting on a customer record; verify time, duration and attendees, and verify no score or external message changed.

#### RECORD-011 — Related records

**Requirement.** A company page lists its contacts and its opportunities with each opportunity's stage, owner, and value, plus the total value of its open opportunities. A contact page lists their opportunities. Both reflect an association change on the next load.

**Acceptance.**
1. Open a company and contact, move a deal association, reload and compare linked deals, owner/stage and open-value total with the underlying records.

#### RECORD-012 — Contactability

**Requirement.** A contact is contactable or do-not-contact. An operator can set do-not-contact at any time, and an unsubscribe event that identifies the person (OUT-012, OUT-020), a stop a connected source reports (SIGNAL-009) or a permanent bounce also sets it, for that person only. Repeating a dated stop from before a reviewed clear respects that clear. An opt-out that cannot name one recipient of a multi-recipient message pauses those recipients' scheduled work rather than suppressing them (OUT-031). No operation sends customer email to a do-not-contact contact, the state is shown wherever the contact appears, and only an operator can clear it. An operator can record that a person who is already do-not-contact asked for no email, which counts as a stop they said and never lifts the mark. A contact an operator creates by hand on a record page or through the Records API starts contactable unless the operator chooses do-not-contact or its address matches a retained suppression proof, in which case it starts do-not-contact; other doors state their own default (RECORD-008, CAPTURE-005, CAPTURE-012, FORM-001, OUT-019). An agent can read who told Orbit to stop, with when and where, in the order Orbit learned of it, and can give Orbit stops said to the company's other tools, also for addresses Orbit has never seen. A stop taken this way, or told by a connected tool, holds back every customer email from that moment, prepared, approved and scheduled ones included, and the refusal says when and where the person said it. It never lifts a stop, changes nothing when repeated, is kept and listed again when the person stopped again later, and does not undo a yes the person gave Orbit, or a clear by an operator, after that stop. The address of a person Orbit has no record of, or who was erased, is not kept for it: such stops are counted and not named. Of an erased person's stop neither the day nor the place is kept. A new send log sets do-not-contact for recognized stops independently of whether a message went out. Each stop covers the readable recipients on that row, including copies, and follows known links to the contact. The log records a hold at load time. It gives no time or source for a personal refusal. A new file can set a cleared hold again. Removing the file or undoing any import cannot lift the hold. A stop said at an address a contact had before, which Orbit wrote to or a loaded file, an import or an edit names, reaches that contact; failed delivery there holds only that address.

**Acceptance.**
1. Set do-not-contact, process unsubscribe and permanent-bounce events, then try immediate and scheduled sending; all remain blocked until an explicit current-state clear.
2. Create a contact by hand and see it start contactable; recreate an erased contact's address and see it start do-not-contact.
3. Stop people by an unsubscribe, a mark and an agent's record, and read them with day and place. Take stops from another tool for a person with a written email, one with a scheduled email and an address Orbit has never seen: nothing goes to any of them, the refusal names the day and place, and a contact made later at that address starts do-not-contact. Take a stop from before an operator's clear and see the contact stay contactable; take a later one and see it stop.
4. Preview a suppressed attempt without changing permission. Load it, check an existing draft needs review and check the address stays blocked after removal and re-import. Match a later stop to a moved contact through a retained earlier send. Check a failed attempt can stop an address with no contact, and that erasure prevents loading that person again.

#### RECORD-013 — Deletion

**Requirement.** Deleting a company detaches its contacts and opportunities and deletes neither. Deleting an opportunity deletes its recommendations, drafts, and unsent scheduled messages, and leaves its contacts, its company, and their entries for messages already sent. Deleting a contact follows DATA-002. Each deletion is confirmed before it runs.

**Acceptance.**
1. Confirm each record deletion; company removal detaches dependents, deal removal preserves sent history, and contact removal performs the erasure journey.

### Signals

#### SIGNAL-001 — Ingestion

**Requirement.** A valid event from a configured source, carrying that source's signature, becomes one normalized signal within 10 seconds. The signal keeps its source, source event ID, type, subject, occurred time, received time, payload hash, and linking basis, and is never edited afterwards.

**Acceptance.**
1. POST a signed configured-source event through its ingestion route and read one attributed signal and linked timeline within the bound.

#### SIGNAL-002 — Signal types

**Requirement.** Orbit accepts form submissions; email sent, opened, replied, bounced, and unsubscribed events; meeting viewed, booked, rescheduled, completed, missed (no-show), and canceled events; proposal sent, opened, changed, signed, declined, withdrawn, and expired events; payment received and refunded events; page views; chats; content downloads; and firmographic changes. A proposal or payment event names the offer or payment it is about, and a meeting event can name its call; an amount is a whole number of the currency's smallest unit with its currency, and what a source leaves out stays unknown and is never shown as zero. A source can add a type namespaced to itself, which changes no existing type. An event whose type is neither standard nor namespaced is rejected with 400. A later event from the same source can take back that source’s earlier attendance mark (completed or no-show): the earlier signal stays with its payload, is marked withdrawn, and counts in no score.

**Acceptance.**
1. Submit every standard type, a source-namespaced type and an unknown type; accept the first two classes and reject the unknown without writes.
2. Mark a meeting completed, then correct it as a no-show from the same source; the deal’s score and queue reason stop resting on the withdrawn mark, and a second correction of it is refused.
3. Send a signed offer with its tax and currency, a deposit and a payment without an amount; read the first two with their amounts and the third as unknown, and see an amount without a currency refused by field.

#### SIGNAL-003 — Idempotency

**Requirement.** Repeated or concurrent delivery of one `(source, source event ID)` produces one signal and one set of downstream evaluations. Reusing that identity with a different payload hash is rejected and recorded as an error on that source.

**Acceptance.**
1. Deliver identical events concurrently and after restart, then change the payload under the same source identity; retain one effect and a visible conflict.

#### SIGNAL-004 — Linking

**Requirement.** A signal links first by an Orbit record ID the source supplies, then by RECORD-003. A uniquely linked signal appears once on that record's timeline. A signal with no unique match is held in the unlinked queue, where it changes no score; an operator linking it later appends it to the chosen record's timeline exactly once and triggers one evaluation. An event about one call, offer or payment belongs to one opportunity: the one the source names, else the one the same call or offer is already on, else, for the contact with exactly that address, their only open opportunity, or their only one when none is open. Any other stays held with its reason, and one join by an operator or their agent settles everything held about that call or offer and keeps an unknown address with the chosen contact. Such an event sends nothing, moves no money, and wins, loses or reopens no opportunity.

**Acceptance.**
1. Ingest exact, ambiguous and unknown identities; verify linked and held queues, then manually link the held event once and inspect evaluation.
2. Send a call for an unknown address and one for a person with two open deals; both stay held with a reason, one join each settles them with their later events, and the next event from that address links by itself.

#### SIGNAL-005 — Event time

**Requirement.** A late or out-of-order event keeps its occurred time, appears in that position on the timeline, and triggers a fresh evaluation. It never overwrites a record field that a later-occurring event wrote.

**Acceptance.**
1. Deliver older evidence after newer evidence and inspect chronological history and fresh evaluation without overwriting later record state.
2. Deliver a call's move before its booking; the call stands at the moved time, and the booking is marked as late in its own place.

#### SIGNAL-006 — Evidence confidence

**Requirement.** Every signal carries one confidence: observed, when the customer acted deliberately (form submission, reply, booking, meeting, download, chat), or inferred, when a tool reported activity (email open, page view). An inferred signal alone cannot create an opportunity, produce a high band, or satisfy ACTION-001's evidence requirement.

**Acceptance.**
1. Compare open/page-view inference with observed reply/booking evidence; inferred activity alone cannot create a deal, high band or evidence-backed action.

#### SIGNAL-007 — No tracking

**Requirement.** Orbit serves no tracking script, pixel, or cookie, and performs no fingerprinting or cross-site collection. A page-view, chat, or download signal is accepted only when its source supplies the visitor identity it already holds and the basis for holding it; without that basis the event is held unlinked under SIGNAL-004 and never becomes contact history. The one exception is OUT-016's disclosed, opt-in, per-message open and link-click tracking of Orbit-sent customer mail, which adds nothing to Orbit's public pages, its app or any other site.

**Acceptance.**
1. Inspect public assets/network and submit identity-free page/chat events; no Orbit tracker runs and unsupported identity stays outside customer history.

#### SIGNAL-008 — Ingestion failure

**Requirement.** A missing or invalid signature returns 401, a request naming a source this deployment has not configured returns 403, and a payload over `seed.json → limits.signalPayloadBytes` returns 413; none of them writes anything. A persistence failure returns 503 and writes no partial signal, timeline entry, or evaluation, so the source can safely replay the same event identity. An event more than five minutes ahead of Orbit's clock is refused. A correctly signed empty request returns 200 and writes nothing, so a tool can check its connection. Each source shows its last accepted event, its last error, and its rejected-event count in settings.

**Acceptance.**
1. POST invalid signatures, unknown sources, oversized input and injected persistence failure; verify status, no partial writes, replay safety and source diagnostics.
2. Send a signed empty request and see 200 with nothing kept; send a call one minute and one ten minutes ahead of the clock, and see the first linked and the second refused by its field.

#### SIGNAL-009 — Signed sources

**Requirement.** Supersedes BASE-ACCESS-004 for the paths the signed signal door and the signed mail-event door only: a request there is authorized by a signature from a source or mail provider configured in this deployment (or, at a source’s the source’s automation door endpoint only, its current private secret in an HTTPS Authorization Bearer header) instead of an operator session, and may write only signals, delivery states, and their timeline entries. A source the installation owner marked as sending website enquiries may also add an enquiry’s contact and open deal, by the identity, ownership and suppression rules of FORM-003 and FORM-004, and read back that enquiry’s outcome by its own id without personal data; only a line of its accepted words that starts “Reply to this enquiry, not marketing: ” permits one direct answer, only a line that starts “Email marketing: ” permits marketing, and any other wording permits neither. A configured source may also report addresses whose owner asked it for no more email, which records the stop for exactly those addresses, and may ask which of the addresses it names asked for none anywhere; the answer names only those and when, and carries no permission. The separately scoped application-delegation boundary below is the only additional authorization exception. Authenticated mail callbacks report only the input position and disposition per item alongside the transport acknowledgement. An unchanged held receipt stays held. Check delivery identifiers across both stores and require the saved recipient. Preserve independent recipient stops even for a late report.

**Acceptance.**
1. Exercise signed callbacks and HTTPS source-scoped automation; refuse invalid, disabled and rotated authority while retaining native session and ownership checks.
2. Report a stop from one source and ask from another; it is named under every address of that person, somebody who merely has no permission is not named, and a removed source is refused.

### Mail and calendar capture

#### CAPTURE-001 — File capture

**Requirement.** An operator adds `.eml` files, an mbox or `.ics` calendar files on the Capture page. Each message or calendar event becomes one signal with the same columns, confidence and linking rules as SIGNAL-001 to SIGNAL-006, and keeps its original headers, body and non-inline attachments (RECORD-018) as the evidence the signal points to. Replay identity is the Message-ID, or the event UID with its SEQUENCE and what happened (booked, completed or canceled): adding the same item again changes nothing, and a changed copy with the same identity is refused and recorded on the capture source under SIGNAL-003. A calendar event keeps its original start and end times; a missing identity, a missing date or an unknown time zone is reported, never guessed.

**Acceptance.**
1. Upload mail and calendar files on Capture, replay and conflict them, then inspect original evidence and explicit invalid-date/identity/timezone errors.

#### CAPTURE-002 — Known participants only

**Requirement.** A captured message or event is stored only when a participant other than an operator holds a contact's exact email key or a company's exact domain key (RECORD-003). Anything else is not stored, and the import reports how many items were not stored and why. An operator may keep unknown senders for one import; those signals wait in the unlinked queue under SIGNAL-004 and change no record. For a connected mailbox or calendar source (CAPTURE-010), an unknown external participant in a conversation with an operator becomes a held CAPTURE-012 new-prospect proposal instead of being discarded.

**Acceptance.**
1. Capture known and unknown participants; unknown mail is not retained by default and explicit one-import retention creates only held evidence.

#### CAPTURE-003 — What capture applies at once

**Requirement.** A reply from the recipient of an Orbit send that carries that send's message headers attaches once to its opportunity under OUT-004. A delivery report for an Orbit send to that recipient records the bounce, and a permanent one sets do-not-contact under RECORD-012. A captured reply or booked meeting from a known contact cancels that contact's scheduled messages and marks their unsent drafts stale under OUT-007 and ACTION-005 in the same commit, while the proposals from the same message wait for review. An automatic reply stops nothing.

**Acceptance.**
1. Capture a threaded reply, booked meeting, permanent bounce and automatic reply; inspect atomic linking/stale/cancellation effects and verify automatic reply stops nothing.

#### CAPTURE-004 — Reviewed proposals

**Requirement.** Everything else capture finds is a proposal that shows its evidence (sender, date, subject and the quoted lines it rests on): link this evidence to these records, create a contact at a known company by its exact email address, set a contact's name or phone, change an opportunity's next action, or set do-not-contact. A proposal that touches an existing value shows the current and proposed values side by side and is refused with 409 if the current value changed after it was offered. A person accepts, edits or declines each one. Accepting appends one timeline entry attributed to that person and to the capture source; a declined proposal is never offered again for the same evidence. Capture proposes no bought data and no identity guessed from a name, a lookalike address or a similar domain.

**Acceptance.**
1. Open evidence-backed field/link proposals, accept/edit/decline and repeat; a concurrent field edit refuses stale acceptance and a decline stays declined.

#### CAPTURE-005 — Human boundary

**Requirement.** Capture never creates a draft, approves or starts a message, or makes a contact contactable. A contact created from a proposal is do-not-contact until an operator clears it under RECORD-012; the person accepting a CAPTURE-012 new-prospect proposal makes that choice explicitly in the same review, with the basis it records, and an unsubscribe request in a captured message is a do-not-contact proposal. Capture endpoints accept only a full native operator's session: a source signature, a delegation credential or an invited collaborator is refused, and the signed paths of SIGNAL-009 cannot write into a capture source. Mail delivered to an operator-created Orbit address (CAPTURE-008) is the only intake without a session; its authority is that address's private tag, and it writes only into that address's source.

**Acceptance.**
1. Attempt capture with native, collaborator, source and delegation authority; only permitted native/address intake succeeds, and a proposed new contact stays blocked.

#### CAPTURE-006 — Capture sources

**Requirement.** A source declares the mail folders or labels and the calendars it may read, keeps its cursor exactly as its provider gave it (a Gmail history ID or a Microsoft Graph delta link, for example), and shows its state, last success, last error, items captured, items not stored and proposals waiting. A crash before a page's cursor is stored re-reads that page without duplicating anything. A revoked grant stops intake and shows its error until the source is reconnected; a provider outage records its error and leaves records, queues and manual work unchanged. Disconnecting stops intake at once, deletes the stored credential and keeps captured evidence, shown as coming from a disconnected source. The file import is the first adapter and has no cursor or credential.

**Acceptance.**
1. Connect each Google/Microsoft read adapter, choose folders/calendars, page and crash before cursor commit; resume without duplicates, revoke, reconnect and disconnect with visible errors.

#### CAPTURE-007 — Captured data

**Requirement.** Captured evidence, including its attachments (RECORD-018), proposals and source state are part of every export and restore under DATA-001; source credentials never are, so a restored provider source must be reconnected. Erasing a contact erases the captured evidence and proposals that carry them under DATA-002. The audit trail keeps counts and anonymous keyed replay proofs with erasure times, without addresses, original item identifiers or content, so later intake cannot recreate erased originals. Private matching contexts and proofs travel in archives; restoring an owner's historical archive retains DATA-001's existing behavior.

**Acceptance.**
1. Export/restore captured evidence and proposals, verify no source credential travels, erase a contact and replay intake to prove erased originals stay fenced.

#### CAPTURE-008 — Orbit address

**Requirement.** When the installation names a receiving mailbox (the configured receiving mailbox, reached through Cloudflare Email Routing or signed SendGrid Inbound Parse), an operator can create a private Orbit address on the Capture page with no provider console: the mailbox with a random tag, kept sealed like a credential and never in archives. Only mail whose envelope names that exact tagged address is read, so a BCC copy, a forwarded message and automatic forwarding all count, and anything else is refused without storing. Each accepted message follows CAPTURE-001 to CAPTURE-004 exactly as an imported `.eml` file, and a forwarded message counts as coming from the sender it names. A forwarding confirmation from Gmail or Google Workspace is shown to the operator with its code and link instead of being stored as evidence. Replacing the address stops the old one at once and keeps everything captured; a message larger than 10 MB is counted as not stored rather than bounced.

**Acceptance.**
1. Create and rotate a tagged Orbit address, forward/BCC mail and a Gmail confirmation; accept exact envelope tags only and count oversized mail without retaining it.

#### CAPTURE-009 — Calendar link

**Requirement.** An operator can add a calendar by the private iCal address its own calendar offers (Google, Outlook or iCloud), with no provider console. Orbit checks the link returns a calendar before saving it, keeps it sealed like a credential, reads it only with GET, and refreshes it about every 15 minutes. Each event inside the last 180 days or the next year is one calendar item under CAPTURE-001 to CAPTURE-004; an unchanged calendar is not read again event by event. A link that stops working (refused, missing or no longer a calendar) stops that source and shows its error under CAPTURE-006 until the calendar is added again.

**Acceptance.**
1. Add a private ICS link, advance the refresh clock, change/cancel an event, then break the link; inspect dedupe, preserved times and the halted-source reason.

### Opportunities and priority

#### OPP-001 — Lifecycle

**Requirement.** An opportunity is open, won, or lost. Closing it as won or lost records the operator, the time, and a reason, and removes it from NOW and NEXT. Later signals append to its timeline and never reopen it; only an operator can reopen it, which returns it to open without changing its stage or owner.

**Acceptance.**
1. Close a deal as won and lost with reasons, ingest later evidence, and explicitly reopen; inspect history and queue membership at every step.

#### OPP-002 — Independent state

**Requirement.** Stage, owner, score, band, and queue state are independent fields. A score or band change never changes stage, owner, or won/lost state, and a stage change never changes a score.

**Acceptance.**
1. Change stage and owner and ingest scoring evidence; verify lifecycle, queue, stage, owner and score remain independently represented.

#### OPP-003 — Evaluation

**Requirement.** A linked signal whose type carries a non-zero weight in the scoring policy, or a change to an open opportunity's stage, expected close date, value, owner, or associations, evaluates that opportunity within 30 seconds. The result records a 0–100 score, a low, medium, or high band, the evaluation time, the policy version, and each contributing signal's contribution. A closed opportunity is not evaluated. The default is each contributing signal's configured weight decays linearly to zero over the 30 days after its occurred time, the sum is clamped to 0–100, and 0–39 is low, 40–69 is medium, 70–100 is high.

**Acceptance.**
1. Ingest weighted signals and edit an open opportunity; inspect computed score, band, contributions and policy version, including decay and closed-deal exclusion.

#### OPP-004 — Explainability

**Requirement.** The opportunity view shows every signal the current score used, by ID, with its source, occurred time, confidence, and positive or negative contribution, and shows the reason for the current recommendation beside them.

**Acceptance.**
1. Open a scored deal and follow every contribution to its source evidence and current action reason.

#### OPP-005 — Evaluation failure

**Requirement.** If an evaluation fails or returns output that does not validate, the previous score, band, and evidence remain readable and are marked stale with the time of the failed attempt. Orbit shows no score, band, or recommendation it did not compute.

**Acceptance.**
1. Cause evaluation to fail after a valid score; read the last value as stale with failure time and verify no fabricated replacement.

#### OPP-006 — NOW ordering

**Requirement.** NOW lists the open opportunities that OPP-007 placed there, ordered by score descending, then by the occurred time of their most recent contributing signal descending, then by ID. Operators can filter it by owner, stage, and band. The default is the ordering in this clause, and every factor it uses is shown in the opportunity view.

**Acceptance.**
1. Create tied and untied NOW opportunities, filter by rep/stage/band and verify deterministic persisted ordering.

#### OPP-007 — Queue entry

**Requirement.** An open opportunity enters NOW when its band rises, a customer form submission, reply or delivery problem arrives, a scheduled message cannot be sent, its expected close date passes, its last timeline entry becomes older than the stale interval, or an operator puts it there. It is in NEXT while it waits for a scheduled send or for a customer response inside the awaiting-response interval, and in neither when no action is pending. The stale interval defaults to 14 days and the awaiting-response interval to 5 working days, counted Monday to Friday in the workspace timezone. Every entry, move, and removal records its reason and actor on the timeline.

**Acceptance.**
1. Advance close/stale/awaiting clocks and deliver a form, reply, booking and send failure; inspect NOW/NEXT reasons and one timeline transition per event.

#### OPP-008 — Manual completion

**Requirement.** An operator can complete or skip the current recommended action without sending anything, with an optional note; the outcome, note, and operator appear on the timeline. The default is evaluate once, keep the opportunity in NOW if that produces a new recommendation, and otherwise remove it from NOW and NEXT.

**Acceptance.**
1. Complete or skip the current action without sending; inspect the recorded outcome and only a genuinely new recommendation.

#### OPP-009 — Pipeline stages

**Requirement.** Operators configure multiple named pipelines with ordered stages, stage probabilities, required fields and stage-specific stale intervals. Deals retain their pipeline, stage and movement history; permitted users move a deal within or between pipelines with explicit destination mapping. Stage moves record previous stage, actor and time without silently changing lifecycle or score; a move by an AUTO-002 workflow applies the same required fields and records the workflow, its version and the trigger as actor. An occupied stage or pipeline cannot be deleted until its deals have been explicitly moved. Pipeline boards and list views expose the same records and filters.

**Acceptance.**
1. Create two pipelines with different ordered stages, move deals between stages and pipelines, and refuse deletion of an occupied stage; preserve move history and independent lifecycle.

### Recommendations and drafts

#### ACTION-001 — Current recommendation

**Requirement.** An open opportunity has at most one current recommended action, which is either an email follow-up or a manual action. It names the action, cites at least one observed signal by ID, and records the policy or model version that produced it. Its written explanation is generated under AI-001 and is absent when AI-003 applies.

**Acceptance.**
1. Read an open deal recommendation with observed evidence and version; disable AI and retain the named action/evidence without an invented explanation.

#### ACTION-002 — Replacement

**Requirement.** A new contributing signal, a changed opportunity, a completed or skipped action, or an operator request replaces the current recommendation. The replaced one stays on the timeline marked superseded and can no longer be drafted from, sent, or completed.

**Acceptance.**
1. Supersede an action by new evidence or an operator change; the old action remains historical and cannot be drafted, sent or completed.

#### ACTION-003 — Draft on request

**Requirement.** An operator can request a one-to-one email draft for the current recommendation. Generation reads the opportunity, the primary or operator-selected contact, that contact's company, the cited signals, the messages already exchanged with that contact, and the configured instructions, and sends nothing. The default is at most 150 words, and no fact, price, discount, or commitment that a cited record or signal field does not carry. OUT-017 offers the same draft request from a contact, lead or company record, with no recommendation or open opportunity, under the same preview and policy.

**Acceptance.**
1. Preview and request a draft from current customer evidence; inspect the unsent result for cited facts and configured instructions.

#### ACTION-004 — Durable draft

**Requirement.** Recipient, subject, and body are visible and editable (the recipient being OUT-019's To, CC and BCC lists), and the draft is stored with its author, source recommendation, created time, and last edit time, and is readable after signing out and back in.

**Acceptance.**
1. Edit recipient/subject/body, sign out, return and read the saved draft with its original source and edit attribution.

#### ACTION-005 — Stale draft

**Requirement.** A reply, meeting, unsubscribe, do-not-contact, permanent bounce, changed recipient, changed opportunity, or replaced recommendation marks a draft stale. A stale draft is shown as stale, and sending it returns 409 and writes no outbound message until an operator opens it, sees what changed, and confirms.

**Acceptance.**
1. Change the customer/deal or deliver a stop event after drafting; refuse sending until the operator sees and explicitly reviews current differences.

### One-to-one outreach

#### OUT-001 — Exact-content customer sending

**Requirement.** A person’s send binds the exact saved recipients, subject, body, attachments and message settings, and scheduled dispatch uses that unchanged snapshot. Signals, scores, recommendations and generated text are evidence, never authority. An agent’s customer-message call carries external; the company’s policy decides whether it runs, enters review, waits for approval or is off. Under the held company policy a signed-in person approves the exact saved revision before it dispatches. A later content, recipient, permission or evidence change invalidates that approval. Batch and sequence messages retain the exact per-item snapshots in their own clauses.

**Acceptance.**
1. Under the held company policy, attempt sending from ingestion, an agent and an unreviewed draft; only a signed-in person’s approval of the unchanged saved recipient, subject and body permits dispatch.

#### OUT-002 — Message states

**Requirement.** Customer mail is submitted through the shared customer-mail transport. An outbound message is draft, scheduled, queued, reconciling, accepted, delivered, bounced, failed, canceled, or delivery-unknown. The operator view calls a message sent only after the provider accepts it, and delivered only after a delivery event.

**Acceptance.**
1. Drive provider acceptance, delivery, bounce, failure and ambiguous responses; inspect each persisted state and truthful buyer-visible labels.

#### OUT-003 — Send idempotency

**Requirement.** Repeated or concurrent use of one send idempotency key creates one outbound message and at most one provider submission.

**Acceptance.**
1. Submit the same approval key concurrently and after restart; observe one outbound intent and at most one provider submission.

#### OUT-004 — Threading

**Requirement.** Outbound mail carries message and thread headers. Attach a qualifying reply once to the original opportunity or, for deal-less mail, to the contact and company under OUT-017. Preserve recipient-specific attribution under OUT-019. Signed Inbound Parse requires one distinct parent across both stores, or a single In-Reply-To whose other references are all letters already exchanged with the same contact, the original recipient and current contact matching the sender, and a signed envelope matching the retained direct Reply-To or reviewed connected mailbox. Every retained direct attempt must agree with the current claim. Require one native acceptance with the matching recipient and rendered copy, both occurred and recorded by the mail Date. Hold ambiguous, early, managed and unbound returns. Automatic mail never counts as human. Capture retains its separate authority.

**Acceptance.**
1. Exercise signed returns against both stores after restart and a settings change. Attach one exact match once. Withhold credit for foreign senders, missing or changed routes, mixed parents, uncertain submissions and automatic mail.

#### OUT-005 — Accepted outcome

**Requirement.** When the provider accepts a submission, one local transaction records the reviewed content and provider message ID as a timeline activity, completes the recommendation, sets the next action to awaiting response, moves the opportunity from NOW to NEXT, and creates one notification for the responsible operator. A replayed provider event repeats none of it. This clause governs a send linked to an open opportunity; a send with no linked open opportunity records the same timeline activity and notification and opens OUT-017's contact-level awaiting-response obligation instead of a queue move.

**Acceptance.**
1. Accept an approved send, replay its provider response and inspect one timeline message, completed action, NEXT transition and one notification for the responsible operator unless the outcome was caused by their own action, including their own immediate send outcome. The outcome remains visible on the record/timeline; this exception leaves other recipients' notices and later provider-event notices unchanged.

#### OUT-006 — Delivery failure

**Requirement.** A transient submission failure retries up to 5 times over 1 hour. A permanent failure or an exhausted retry returns the opportunity to NOW, notifies the responsible operator once unless the outcome was caused by their own action (including their own immediate send outcome), and shows the provider's reason on the message. A permanent bounce also sets the contact do-not-contact under RECORD-012. The own-action exception leaves the outcome visible on the record/timeline and leaves other recipients' notices and later provider-event notices unchanged.

**Acceptance.**
1. Fail a submission transiently, permanently and ambiguously; verify bounded known-unsent retries, visible exhausted failure, one notification unless the responsible operator's own action caused the outcome (including their own immediate send outcome), and permanent-bounce stop. Verify that the outcome remains visible on the record/timeline and that other recipients' notices and later provider-event notices are unchanged.

#### OUT-007 — Stop conditions

**Requirement.** A reply, a booked meeting, an unsubscribe, a do-not-contact, or a permanent bounce cancels that contact's scheduled messages and marks their unsent drafts stale under ACTION-005. A reply or a bounce ends awaiting response and returns the opportunity to NOW with the reply or the delivery problem as its next action. An OUT-031 unattributed stop request pauses, rather than cancels, the scheduled messages and sequence enrollments of every external recipient of its message until a user resolves it.

**Acceptance.**
1. Schedule a message, deliver reply/booking/unsubscribe/bounce or a manual stop, then advance dispatch; cancel the message and stale the draft without duplicates.

#### OUT-008 — Quiet hours

**Requirement.** A draft can be written at any time. Sending outside 08:00–18:00 Monday to Friday in the contact's timezone, or the workspace timezone when the contact has none, requires a second confirmation naming the recipient's local time; a scheduled send waits for the next permitted minute. An agent's answer to a person's own enquiry or latest letter may go at any time; an agent's other email outside the window is refused with the next permitted time, unless a person approved that exact email: then it is kept, says when it goes and leaves once at the next permitted minute, if nothing ended the approval first. The default is the window in this clause, with no holiday calendar.

**Acceptance.**
1. Approve outside recipient-local quiet hours, including daylight-saving boundaries; require the extra immediate confirmation or delay the schedule to the permitted window.

#### OUT-009 — Scheduled send

**Requirement.** An operator can schedule one reviewed message for a future time and cancel it until it dispatches. Dispatch re-checks ACTION-005, RECORD-012, OUT-007, OUT-008, and OUT-010 against the current record and submits only the approved content; a stale or prohibited message is not sent, returns the opportunity to NOW, and shows the reason.

**Acceptance.**
1. Schedule/cancel approved content, then change its evidence, permission and recipient before dispatch; only unchanged current authorized content can reach the provider.

#### OUT-010 — Sending limits

**Requirement.** Before submission Orbit checks the shared transport's rate and each sender's one-to-one budget under OUT-018 (the installation manifest limits: 100 messages a minute and 1,000 a user per rolling day by default). A message over a limit stays unsent and visible with the limit that stopped it and the time it may be sent; Orbit neither retries it silently nor merges it with another message. Sequence budgets and mailbox pacing are OUT-018's.

**Acceptance.**
1. Exceed the per-minute and per-operator daily limits before immediate and scheduled submission; retain a visible unsent item with its reason and next permitted time, and see no silent retry.

#### OUT-011 — Unresolved submission

**Requirement.** Orbit records the outbound intent and its provider idempotency key durably before submitting. If the transaction in OUT-005 fails the message becomes reconciling; if the provider's response is a timeout it becomes delivery-unknown. In both states a job queries the provider by that idempotency key every 5 minutes, submits nothing again, and applies the OUT-005 outcome exactly once if acceptance is confirmed. With SendGrid the query uses its Email Activity API; on an account without that API each attempt records the lookup failure on the message. A SendGrid message still unresolved after 24 hours becomes a failure the operator can see, and notifies the responsible operator. Run Edit Run managed mail offers no lookup, so such a message stays delivery-unknown with that explanation, is never submitted again, and is left for the operator to reconcile.

**Acceptance.**
1. Lose the acceptance transaction or provider response; restart and reconcile the durable intent without submitting again, ending once as accepted or visibly unresolved.

#### OUT-012 — Unsubscribe

**Requirement.** An outbound customer message that carries opt-out under OUT-020 carries the opt-out URL header and the one-click opt-out header headers handled by the mail provider, or by the installation origin for managed relay mail and OUT-013 mailbox sends. An unsubscribe event that identifies one recipient sets that contact do-not-contact under RECORD-012 within 60 seconds and cancels their scheduled messages. OUT-020 sets which message types carry opt-out (sequence email on and one-to-one email off by default) and the scope of an opt-out from a message with more than one external recipient.

**Acceptance.**
1. Inspect unsubscribe headers on actual submitted mail of a type set to carry opt-out, receive a signed unsubscribe and confirm future sending and scheduled work are suppressed.

### AI

#### AI-001 — Provider and input

**Requirement.** Recommendation explanations and email drafts go through `ai.provider.v1`. The request preview shows the operator every field, timeline entry, and instruction the request will carry, and nothing outside the preview is sent.

**Acceptance.**
1. Open an AI request preview, inspect all customer fields and instructions, then compare the provider-edge request with that exact unchanged preview.

#### AI-002 — Output validation

**Requirement.** AI output must validate against its operation's schema and cite only evidence IDs present on the record. Output failing either check fails visibly and is never repaired with invented content or a semantic fallback. Only a transient transport failure is retried, at most twice within 30 seconds.

**Acceptance.**
1. Return invalid schema, foreign citations and a transport error at the provider edge; fail invalid content visibly with no invented repair and bound transport retry.

#### AI-003 — Provider failure

**Requirement.** When the AI provider is unconfigured or unavailable, records, signal ingestion, linking, scoring, queue placement, search, manual updates, hand-written drafts, and sending all continue to work, and a recommendation still names its action and evidence. A generation request shows the failure and produces no explanation or draft.

**Acceptance.**
1. Leave AI unconfigured and fail a configured request; finish manual CRM, ingestion, scoring and handwritten outreach flows while generation reports failure.

#### AI-004 — Cost

**Requirement.** Every AI call records provider, model, input and output tokens, feature, duration, status, and estimated cost. Operators can view totals by day and by feature in settings.

**Acceptance.**
1. Generate successful and failed requests, then inspect provider/model/tokens/duration/status/cost and day/feature totals in Settings.

### Daily brief and meeting plans

#### BRIEF-001 — Today's brief

**Requirement.** The brief is its own page in the main menu (Brief) and is built from records only, so it works with the AI provider unconfigured (AI-003). Per account (the company when one is known, otherwise the opportunity, otherwise the contact) it lists the customer signals linked since the operator last marked the brief seen, or, before they ever have, over the stale interval counted from the start of the day (UTC), with replies and booked, completed or canceled meetings first and observed signals kept apart from inferred ones (SIGNAL-006); the account's overdue promises (BRIEF-002); and application handoffs waiting for review (BRIEF-005). Signals that match no record and replies without thread headers are listed as unresolved identity, never guessed; captured replies and meetings waiting for a person to accept or decline their proposed link are listed as held for capture review. Every line shows its occurred time and links to the record, timeline entry, draft, task or review item it rests on; a line without such evidence is not shown. Marking the brief seen records the operator and the time the brief was built in the audit trail, so anything arriving later stays new. A day with nothing says so. The brief is for full native operators; invited collaborators cannot read it.

**Acceptance.**
1. Open Brief with fresh, held and unlinked events; follow every line to evidence, mark seen, receive a later event and confirm it remains new.

#### BRIEF-002 — Overdue promises

**Requirement.** Computed from records when the brief is built: an open internal next action (a handoff task a person wrote or accepted) or an open opportunity's next action past its due time; the latest customer reply on a record with no approved outbound message, captured sent message, logged call or meeting, or completed action on that record since, once the awaiting-response interval (TEAM-003, working days in the workspace timezone) has passed; a meeting completed within the last 120 days with no note, logged call or meeting, completed action, handoff, draft, approved message or captured sent message on its records after it; and a draft on an open opportunity left untouched longer than the workspace stale interval, with no outbound attempt and no customer stop event. A recommendation carries no due time and is never a promise by itself.

**Acceptance.**
1. Advance past each task/reply/meeting/draft deadline, complete the corresponding obligation and verify overdue lines appear and clear from actual records.

#### BRIEF-003 — Account summary

**Requirement.** With a provider configured (AI-001), an operator can ask for a one-paragraph summary of one account's brief lines. The request preview shows every field sent, and the request is sent only unchanged from that preview; a brief that changed since the preview is refused with 409. Output must validate and cite only evidence IDs from that account's lines (AI-002); failing or uncited output is recorded (AI-004) and shown as failed, never repaired or replaced. Summaries are not stored, and a provider failure leaves the brief whole.

**Acceptance.**
1. Preview an account summary, alter the brief before generation and require refusal; generate on a fresh preview and reject uncited provider output.

#### BRIEF-004 — Meeting plan

**Requirement.** A meeting signal linked to a record (booked, completed or canceled, from a source or from capture) has a plan page: its time exactly as the source gave it or the statement that none was given; attendees resolved by exact email key (RECORD-003) with their company and open opportunities; attendees with no record listed as unresolved, never guessed, with a way to create a contact with that exact address; the opportunities with value, stage and owner and their total open value; the last interactions on its records and the outstanding promises on them (BRIEF-002), each citing its timeline entry or record. The agenda and prep notes are saved as one note under RECORD-010 on the meeting's opportunity (or its company or contact) and edited in place. A person can turn a cited plan line into an internal next action on the meeting's opportunity that cites that line. Planning creates no draft and sends nothing (OUT-001).

**Acceptance.**
1. Open a linked meeting, inspect resolved/unresolved attendees and promises, save agenda/prep and create a cited internal task without customer outreach.

#### BRIEF-005 — Agent handoff

**Requirement.** Within the scoped application delegation below and with no new scope: the selected-record evidence read also reads the brief, narrowed to lines resting on selected records, and the plan of a selected meeting narrowed to selected records. Earlier grants retain linked meetings and the contacts and company of selected opportunities. A line or interaction resting only on opportunities outside the grant is left out even when it shares a contact or company, records outside the grant are left off the lines shown, and unresolved attendees show only their address. A line seen only through a signal selected by id keeps only selected records; one left with none is listed apart from the accounts and links to that signal's evidence read. A held line names a proposed contact or company only when it is selected, and a selected contact's line is filed under its company only when that company is selected too. the internal handoff action content may cite evidence IDs; each must be a signal, timeline entry, draft or task on that opportunity, its contacts or its company, or the write is refused with 422. An application handoff carries standard and the company's policy decides its filing; under the held company policy it remains a proposal in the brief and on the opportunity with cited evidence (or the statement that it cites none) until a person accepts, edits or dismisses it; that review appends one timeline entry attributed to the person and naming the application. A handoff supplies evidence rather than message authority; an agent's separate sending call carries external under the company's policy (OUT-001). Without consent, without the write scope or after revocation an application cannot write, and revocation stops its reads at once.

**Acceptance.**
1. Read a selected-record brief/meeting through delegation, propose a cited handoff, review it natively and revoke the grant; no outside evidence or sending becomes available.

### Notifications

#### NOTIFY-001 — Responsible operator

**Requirement.** The responsible operator for an opportunity is its owner, or, when it is unassigned, the operator whose action appears most recently on its timeline. They receive one in-app notification when it enters NOW, when a customer reply arrives on it, and when one of its outbound messages fails, bounces, or becomes delivery-unknown. When an unassigned opportunity that no operator has acted on enters NOW, every operator is notified instead. A person is never notified of an outcome their own action caused, including their own immediate send outcomes; the outcome still shows on the record and its timeline. Everyone else is still notified as above, and so is that person when the cause was not their own immediate action, such as a later provider bounce, a customer reply, an import, an agent or a workflow. Duplicate source or provider events add no notification.

**Acceptance.**
1. Trigger queue entry, reply and delivery problems on assigned and unassigned deals; verify responsible recipients and one notification on replay.
2. Have the responsible operator cause an outcome themselves, including a send that fails at once: they receive no notice and the record shows it. The same outcome caused by another person, or arriving later from the provider, an agent or a workflow, still notifies them.

#### NOTIFY-002 — Read state

**Requirement.** A notification is unread until the operator opens it or marks it read. The unread count updates within 5 seconds and never counts one event twice.

**Acceptance.**
1. Open and mark notifications read across sessions; inspect recipient-specific state and an unread count without duplicate events.

### Public surfaces

#### PUBLIC-001 — Landing page

**Requirement.** The public home at the app origin returns the public Base Lobby without a session and links to native sign-in. The separate approved run site uses Orbit's public identity and images. Neither surface exposes this installation's contacts, companies, opportunities or signals. This target-contract round leaves the approved homepage and app interface untouched.

**Acceptance.**
1. Visit the public app Lobby and separate run site without a session; verify branding/sign-in links and no installation customer data in HTML or network.

#### PUBLIC-002 — Safe demo

**Requirement.** When enabled in the public-site configuration, the demo page presents a separate read-only example workspace with twelve fictional deals, relative dates, signals, drafts and a sent-message/reply story. It clearly labels these as examples before displaying them. No example data is written to the owner's database. The demo cannot load owner records, send mail, call AI, approve outreach or mutate data. Unknown demo paths return the styled not-found page. Disabling it returns 404. This deliberately replaces the former dedicated hosted-record walkthrough; all native session, exact-message review and customer-sending requirements remain unchanged.

**Acceptance.**
1. Browse the labeled fictional demo and unknown paths at desktop/mobile sizes; verify no owner-data read, D1 write, AI request or send.

#### PUBLIC-003 — Unconfigured sign-in

**Requirement.** While no sign-in mail is configured, the native sign-in page answers without an operator session and states that sign-in email is unavailable. It presents no credential field, demo account, local-login action, or session bypass.

**Acceptance.**
1. Visit sign-in without configured mail/provider; see unavailable state and attempt to obtain a session without a valid native proof.

#### PUBLIC-004 — Native sign-in

**Requirement.** Native sign-in uses Orbit’s existing operator identities and admits no new operator merely from an identity-provider assertion. Its optional linked provider stays off until the owner enables it, and return locations remain inside the operator app. Missing or failed mail setup remains visible without issuing an Orbit session; the sign-in identity plate carries Orbit’s declared brand and theme. Native email proofs are kept as keyed digests, confirmed from a read-only page by a state-changing submission, single-use and valid for fifteen minutes; only a confirmed proof creates a secure native session.

**Acceptance.**
1. Request and confirm a native magic link, test unknown/inactive and expired/reused links, sign out and exercise optional linked identity without admitting new operators.

### Data

#### DATA-001 — Export contents

**Requirement.** The buyer can export and restore contacts, companies, opportunities, associations, custom data, source definitions without secrets, signals and captured evidence, evaluations with policy versions, recommendations, drafts, outbound content/status, tasks, timeline, notifications, settings, reports and audit as versioned data. Both supported archive paths disclose their format and eligible receiving state. Installation-local sessions, identity proofs, source/OAuth credentials, delegation authority, private import originals/custody and collaborator/public-form authority do not travel; reconnection and renewed authorization are explicit. DATA-003 extends these guarantees to every target feature. This records Orbit's installation-authority replacement for literal BASE-DATA-001 credential portability; it does not claim that excluded private originals are portable product records. INTEGRATE-005’s Slack routing choices, mappings, notices and deletion history export as definitions and provenance without authority. Bot tokens, signing secrets and unconsumed action capabilities never travel; restored routes and mappings require fresh administrator confirmation.

**Acceptance.**
1. INTEGRATE-005’s Slack routing choices, mappings, notices and deletion history export as definitions and provenance without authority.
2. Bot tokens, signing secrets and unconsumed action capabilities never travel; restored routes and mappings require fresh administrator confirmation.
3. Export through both supported archive doors, restore into eligible empty product state, export again and compare domain contents, captured evidence and audit with declared authority exclusions.

#### DATA-002 — Contact erasure

**Requirement.** Within 5 minutes of an operator deleting a contact, their email addresses, signal payloads, drafts, message bodies, and the notifications naming them are absent from records, search results, exports, and every later AI or mail request. Erasing a contact, company or deal redacts INTEGRATE-005’s stored notice content and issues tracked chat.delete requests for its bot messages, with each deletion outcome visible. Copies already held outside Slack cannot be recalled. Copies already held outside Slack cannot be recalled.

**Acceptance.**
1. Erasing a contact, company or deal redacts INTEGRATE-005’s stored notice content and issues tracked chat.delete requests for its bot messages, with each deletion outcome visible.
2. Delete a contact containing aliases, imported/captured mail and notes, drafts and transfer copies; verify search/export/AI/mail absence and anonymized audit within five minutes, including replay.

### Scoped application delegation

#### DELEGATE-001 — Selected application authority

**Requirement.** Supersedes BASE-ACCESS-002 and BASE-ACCESS-004 only for the selected-application delegation door: an allowlisted application exchanges a single-use consent code bound to the native operator, workspace, exact callback, PKCE challenge, scopes and selected targets for a revocable bearer credential. The granting person chooses 30 days (the default) or Until revoked in native consent. Approval keeps previous deadlines and selections intact. Ambient cookies confer no authority there. Every operation rechecks scope, expiry, active operator, enabled application and revocation; restore invalidates authority. Native consent, settings and task editing still require the operator session. `crm.evidence.read` lists selected records by kind, name and target ID, up to 100 per page. A bounded, explicit selection can span pages. New reviews require each related record to be selected separately for either duration. Earlier grants retain their opportunity context, including handoffs. `crm.handoff.write` permits only the internal handoff action, an internal task with title, description, assignee, due time and open/completed/canceled status. It confers no outreach or account-activation authority. Writes bind current source and audience revisions and commit task, timeline, contact provenance and receipt atomically. Exact key replay produces one effect; changed content conflicts. Immutable receipts remain separate from current authorized source readback. Native UI edits the same records. Actual archives retain tasks and contact provenance, exclude codes, credentials and receipts, and revoke restored-installation authority. Full verification includes the delegation D1, archive and native-browser regressions as well as all retained contract gates. An INTEGRATE-009 Slack mapping confers no delegation or outreach authority. Its acknowledgment never accepts an application-proposed handoff; its only writes are acknowledgment and an attributed internal task under current native access.

**Acceptance.**
1. An INTEGRATE-005 Slack mapping confers no delegation or outreach authority.
2. Its acknowledgment never accepts an application-proposed handoff; its only writes are acknowledgment and an attributed internal task under current native access.
3. Authorize selected records through native consent and PKCE, read and propose a handoff, refuse outside scope, revoke immediately, and restore without restoring credential authority.
4. Approve more than 100 records, page through the list and read evidence beyond the first page. After 30 days and a restart, retain the chosen lasting access, expire timed access and refuse new or deselected records, other applications’ records and lost authority.

## Target clauses

### Permissions, records and migration

#### TEAM-005 — Sales roles and assigned records

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-ACCESS-004

**Requirement.** An owner assigns sales-admin, manager, seller and read-only roles, teams and record ownership. Managers may see their team; a seller can be restricted to assigned/shared records. Assigned records are exactly the records that seller owns: opportunities under RECORD-007, and contacts, leads, companies and custom-object records under RECORD-016. A restricted role may additionally see records explicitly shared with the seller or their team and, when the administrator enables it for that role, the contacts and company associated with a deal they own. A manager's team scope is the records owned by the team's members. Field-level grants protect sensitive amounts, notes, mail and files (RECORD-018). Import/export, forecast override, source connection, deletion, workflow authoring and activation, sequence authoring and sequence enrollment have distinct permissions. By default only sales-admins activate workflows (AUTO-001), whose record writes stay within the activating user's grants (AUTO-002), and sales-admin, manager and seller roles may author sequences (SEQUENCE-001).

**Acceptance.**
1. Invite a manager and two reps, make one account private, deny its record and field through direct URLs/search/API/report/export/AI preview, share it intentionally, then revoke and repeat after sign-out and restore. Restrict one rep to owned records and verify that their lists, search, API and export show only the contacts and companies they own under RECORD-016, and that reassigning one of those contacts removes it from their next request.

#### TEAM-006 — Team forecast, reports and dashboards

*Tier:* Core · *From:* TEAM-005 · *Cites:* BASE-ROLE-001, BASE-ACCESS-004

**Requirement.** Before teams ship, they must carry FORECAST-001’s real team quota membership, team-scoped forecast and override permissions, and rep/team quota-attainment acceptance. The installation owner administers forecast inputs and per-rep quotas until then. Before teams and restricted sales roles ship, they must carry REPORT-001's manager team scope, team sharing of reports and restricted-seller totals: a manager's reports and drill-through cover the records the team's members own, a report can be shared with a team, and a seller restricted to assigned records sees totals, groups, reasons and drill-through computed only from the records and fields they may see, with no count or sum of hidden records. Until then the installation owner administers report sharing, every full operator reads every record and a collaborator sees only their grants. Before teams and restricted sales roles ship, TEAM-005 carries REPORT-002's Team filter, team dashboard sharing, administrator team default that each user can override, and restricted-seller dashboards: every tile, total, drill row, CSV, PDF and email copy uses only that seller's current permitted records and fields, with no count or sum of hidden records.

**Acceptance.**
1. For a manager, team reports and drill-through cover records the team owns; share a report with a team and verify restricted-seller totals, groups, reasons and drill-through reveal no count or sum of hidden records.
2. Exercise team quota membership, team-scoped forecast overrides and rep/team quota attainment.
3. Use the Team dashboard filter, team sharing, administrator team default and user override; every tile, total, drill row, CSV, PDF and email copy contains only currently permitted records and fields.

#### TEAM-007 — Team libraries, mentions and entry privacy

*Tier:* Core · *From:* TEAM-005 · *Cites:* BASE-ROLE-001, BASE-ACCESS-004

**Requirement.** Before teams and restricted sales roles ship, they must carry OUT-014's template, snippet and signature sharing: real team membership, team-restricted sharing and current role/record/field access govern authoring, use and merge-data reads. The installation owner acts as administrator until then; current full operators may use the library and collaborators are refused. Before teams ship, they must carry TEAM-007's team mentions: autocomplete offers active teams, a team mention notifies each active member once, and "cannot see the record" follows the team roles and private records instead of the collaborator-only check used today. Before teams ship, they must carry TEAM-007's per-entry private visibility: an author can make a single note, logged call or meeting, task note or handoff private, and a private entry is hidden from colleagues outside its audience and from a collaborator whose grant includes the record's notes, calls and meetings, on Shared records, in Notifications → Mentions and in mention notifications. Until then every entry on a record is visible to every full operator and to a collaborator whose grant on that record includes its notes, calls and meetings.

**Acceptance.**
1. Use a template, snippet and signature shared with a real team; current role, record and field access govern authoring, use and merge-data reads.
2. Mention an active team and notify each active member once; users without access require explicit sharing or removal of the mention.
3. Share a deal with a collaborator including its notes, calls and meetings; make one note private and confirm it is absent on Shared records, Notifications → Mentions and mention notices for everyone outside its audience.

#### TEAM-008 — Team sending budgets and Slack audiences

*Tier:* Core · *From:* TEAM-005 · *Cites:* BASE-ROLE-001, BASE-ACCESS-004

**Requirement.** Before teams ship, they must carry OUT-018's per-team lowering and raising of sending budgets, audited like the per-user change the installation owner makes today. TEAM-005 inherits INTEGRATE-005’s real administrator roles and team-scoped Slack channel and audience rules, including the dashboard-ready notice. Until teams exist, the installation owner chooses its channel and explicitly enables its saved schedule. INTEGRATE-009’s Slack mappings confer no role, record or field access. Permission changes apply on the next request and require fresh mapping confirmation. A seller-, team- or otherwise restricted record never counts as visible to every active full operator; a team channel never widens access.

**Acceptance.**
1. INTEGRATE-005’s Slack mappings confer no role, record or field access.
2. Permission changes apply on the next request and require fresh mapping confirmation.
3. A seller-, team- or otherwise restricted record never counts as visible to every active full operator; a team channel never widens access.
4. Exercise real administrator roles, team-scoped Slack channel/audience rules and dashboard-ready notices; a team channel never widens access.
5. Lower and raise sending budgets per team and read back the attributed old/new values and time.

#### RECORD-014 — Configurable sales data and custom objects

*Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Administrators define typed custom fields, required/unique values, picklists, validation, layouts, custom objects and explicit relationships with contacts, companies and deals. Changes preview affected records before applying; archived fields retain readable history and export meaning. A field can be marked "approve each workflow change" (AUTO-002), and its history names the source of each change: a user, an import, capture, the API or a workflow and its version. Users create saved filtered lists, select columns, sort and bulk-edit permitted records through a review showing individual failures. Leads qualify and convert to associated contact/company/deal records without losing source, activities or consent.

**Acceptance.**
1. Create a Territory object and required deal field, validate bad input, qualify a lead, link stakeholders, save a filtered view, bulk-change selected records with one denied item, then archive a field and inspect history/export.

#### RECORD-015 — Deal stakeholders and buying context

*Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** A deal records multiple contacts with roles such as champion, decision-maker, evaluator and procurement, company relationships, products, next step and mutual commitments. A person can represent more than one company via explicit relationship records while retaining an exact identity and a primary company. Sales users can distinguish a missing stakeholder from an inferred role; no inferred identity or relationship grants contact permission.

**Acceptance.**
1. Associate champion and evaluator with a USD deal, add a verified decision-maker and a second-company relationship, move the primary association and inspect the preserved customer history and authorization.

#### RECORD-016 — Owners for contacts, leads, companies and custom objects

*Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Every contact, lead (RECORD-014), company and custom-object record holds zero or one owner, an active user, independent of the owners of its deals (RECORD-007). A new record is unassigned unless an assignment rule below, an import mapping, FORM-001, CAPTURE-012 or an AUTO-001 workflow sets its owner. Automatic rules fill only an empty owner and never overwrite an existing one, except the explicit always-sync company rule. Assigning. A permitted user assigns, reassigns or unassigns the owner on the record page. From any list, search result or saved view (RECORD-014) they can bulk-assign selected records through one review that shows each record's current and new owner and lists individual failures: no permission, an inactive target user, or a record changed since review. Each change appends one timeline entry with the previous owner, new owner, actor (user, import, workflow or rule) and time. A bulk action is one audited batch and can be undone for the records nobody has changed since. Owners and their history are exported and restored under DATA-003 and returned by API-001.

**Acceptance.**
1. Bulk-reassign 20 contacts with one denied item and see 19 changes, one listed failure and 19 timeline entries.
2. Assign, reassign and unassign each record type; one timeline entry holds previous owner, new owner, actor and time; undo only records unchanged since the audited batch.

#### RECORD-019 — Owner mapping on import and migration

*Tier:* Core · *From:* RECORD-016 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Import and migration. RECORD-008 CSV mapping accepts contact-owner and company-owner columns. They are matched to Orbit users by exact email or by an explicit owner mapping table in the saved dry run. Unmatched owner values are listed with their row counts and leave records unassigned unless mapped; the importer is never silently made the owner. Each guided migration maps its own owners under the same review: MIGRATE-001: HubSpot Contact owner, Company owner and custom-object owners; MIGRATE-002: Pipedrive person and organization owners; MIGRATE-003: Salesforce Lead, Account and Contact `OwnerId`, with queue-owned records mapped explicitly to a team queue or left unassigned. Undo restores the prior owners.

**Acceptance.**
1. Import HubSpot contacts and companies with Contact owner and Company owner columns, one owner value unmatched; map it in the dry run, apply, and see each record's owner and attributed import entry.
2. Map HubSpot custom-object owners, Pipedrive people and organizations, and Salesforce Lead, Account and Contact owners; explicitly map queue ownership or leave it unassigned, list unmatched values with counts, and restore prior owners on undo.

#### RECORD-020 — Automatic record-owner rules

*Tier:* Core · *From:* RECORD-016 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Assignment rules. An administrator may enable two optional rules. Each shows a preview of the affected records before it applies. Company-to-contact owner: when a company's owner changes or a contact is associated with that company as primary, unowned contacts take the company owner. The always-sync setting instead keeps every primary contact's owner equal to the company owner. First one-to-one email: an unowned contact becomes owned by the user who first sends them a one-to-one email from Orbit (OUT-017, OUT-013), or whose connected mailbox (CAPTURE-010) exchanges a one-to-one email with them. Automated and bulk mail excluded under CAPTURE-012 never sets an owner. Each rule-made change names the rule on the timeline.

**Acceptance.**
1. Enable the company-to-contact rule, preview it, change a company owner and see only its unowned contacts take that owner.
2. Enable the first-email rule, send a first email to an unowned lead and see the sender become its owner.
3. Preview always-sync company ownership, verify primary-contact ownership follows it, and exclude automated and bulk mail from first-email ownership; every rule change names the rule in the timeline.

#### RECORD-021 — Assignment notifications

*Tier:* Core · *From:* RECORD-016 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Assignment notifications. When a deal (RECORD-007), contact, lead, company, custom-object record or task (TASK-001) is assigned to a user by someone or something other than that user (another user, an import, a rule, FORM-001 or an AUTO-001 workflow), the new owner receives one in-app notification (NOTIFY-001, NOTIFY-002) naming the record, the previous owner and who or what assigned it, plus email, push or Slack under NOTIFY-003 by their preference. A bulk assignment, import or migration sends each receiving user one notification listing their records, not one per record. Assigning a record to yourself notifies no one, and a replayed or undone change sends nothing new. NOTIFY-003 inherits personal Slack assignment DMs under INTEGRATE-009: only the explicitly mapped, opted-in new owner with current access, one notice per bulk batch, none on replay or undo.

**Acceptance.**
1. NOTIFY-003 inherits personal Slack assignment DMs under INTEGRATE-005: only the explicitly mapped, opted-in new owner with current access, one notice per bulk batch, none on replay or undo.
2. Assignment never grants access.
3. Assign a company to another rep and receive one notice naming the record, previous owner and assigner; bulk-assign 20 contacts and receive one batch notice per receiving user.
4. Self-assignment, replay and undo produce no new notice; personal channels follow the receiving user’s preference.

#### RECORD-022 — Owner views, grouping and removal

*Tier:* Core · *From:* RECORD-016 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Views and use. Contacts, Leads and Companies open by default on "My contacts", "My leads" and "My companies". Every list, search (RECORD-006), saved view and report (REPORT-001) filters and groups by these owners and offers "Unassigned". They are the owners that the rest of the contract relies on: TEAM-005 keys assigned-record access to them; TEAM-004 hands them over on removal; AUTO-001's account owner is the company owner; FORM-001 keeps an existing contact owner; CAPTURE-012 makes the mailbox owner the contact owner; NOTIFY-001 and OUT-017 notify the contact owner of a reply to a deal-less message. RECORD-022 inherits REPORT-001's owner grouping: every REPORT-001 measure whose rows name contacts, leads, companies or custom-object records can group by those records' owners, with "Unassigned", under the viewer's access, and each owner group drills through to exactly the records it counts. Before those owners ship, RECORD-016 carries REPORT-002's Owner filter for contact, lead, company and custom-object owners, including Unassigned, under the viewer's current record and field access. Where those owners are unavailable, the dashboard Owner filter applies to deal owners, activity authors and task assignees; bookings disclose that the Owner filter is not applied.

**Acceptance.**
1. Contacts, Leads and Companies open on My records; lists, search, saved views and reports filter and group by each record type’s owner and Unassigned.
2. A seller restricted to owned records sees only their own contacts and companies through lists, search, API and export; reassignment changes the next read.
3. Remove a rep and explicitly hand over owned contacts and companies; report groups drill to exactly their counted permitted records, and dashboard Owner filters include every record type and Unassigned.

#### RECORD-017 — Mentions in notes and activities

*Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** In a note, a logged call or meeting (RECORD-010), a task note (TASK-001) or an internal handoff, a user can @mention a colleague. Autocomplete offers only active users. Team mentions and per-entry private audiences are TEAM-007. Mentioning someone who cannot see the record under TEAM-005 asks the author either to share the record with them explicitly or to remove the mention; a mention never grants access by itself. Each mentioned user receives one in-app notification (NOTIFY-001, NOTIFY-002) naming the author and record and linking to the exact entry, plus email, push or Slack under NOTIFY-003 by their preference. Editing an entry notifies only newly added mentions. Deleting the entry withdraws that entry's unread mention notifications and leaves an attributed timeline record of the deletion. A "Mentions" view lists every entry that mentions the user. Mentions are internal: they are never sent to a customer, never included in an AI request unless the preview shows them (AI-001), and they are exported with the entry and erased with it (DATA-002).

**Acceptance.**
1. On a deal, a rep writes a note mentioning their manager and a call log mentioning a colleague without access to the deal.
2. The manager receives one notification linking to the note.
3. Before saving, the author is asked to share the deal or remove the second mention; they share it explicitly, and only then is the colleague notified.
4. Edit the note to add a third user; only that user is notified.
5. Delete the call log, and the colleague's unread mention notification is withdrawn. Verify that no access was granted without the explicit share and that no customer message or score changed.

#### RECORD-023 — Collaborator entry grants and mention access

*Tier:* Core · *From:* RECORD-017 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** A collaborator can read a record’s notes, logged calls, meetings, task notes and handoffs only through its live Include notes, calls and meetings grant, initially off. Whoever shares changes the option explicitly; the installation owner acts for the administrator until team roles ship. Grant creation and option changes record actor and old/new value. Saving a mention of someone without that access names the person and asks the author to share explicitly, enable the option or remove the mention. The read-only Shared records view opens the exact entry and never another record’s entries. The collaborator’s notification inbox and Mentions view contain only their own currently permitted mentions and unread count. Revocation or expiry hides them without deleting them; a new grant reveals them again.

**Acceptance.**
1. A collaborator mentioned after the record is shared including notes, calls and meetings opens the exact entry from their own notifications at 1440 and 390; with that option off, saving asks first; revoke the grant to hide the notification, and grant again to show it.
2. Grant creation and each change to Include notes, calls and meetings are audited with actor and old/new value; a mention never grants access or turns the option on.
3. A collaborator reads only their own currently accessible mention notices and unread count, never another operator’s notifications or counts.

#### RECORD-024 — Mention delivery through personal channels

*Tier:* Core · *From:* RECORD-017 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Its NOTIFY-003 inheritance adopts INTEGRATE-005’s Slack rules: no entry text enters Slack, private entries get a generic notice and exact authenticated entry link, and an undelivered mention is withdrawn on deletion. Slack acknowledgment never accepts an application-proposed handoff.

**Acceptance.**
1. Its NOTIFY-003 inheritance adopts INTEGRATE-005’s Slack rules: no entry text enters Slack, private entries get a generic notice and exact authenticated entry link, and an undelivered mention is withdrawn on deletion.
2. Slack acknowledgment never accepts an application-proposed handoff.
3. Deliver personal email, push and Slack mentions under the receiving user’s preference; no entry text enters Slack, private entries have generic notices, and deletion withdraws an undelivered mention.

#### RECORD-018 — Files and versions on records and activities

*Tier:* Core · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Files on records and activities. A user with edit permission on a record (TEAM-005) attaches files to a contact, lead, company, deal or custom-object record (RECORD-014), and to a note, logged call or meeting (RECORD-010) or a task (TASK-001). Files are added by picker or drag and drop on desktop, and from the phone's files or camera on 390px web and the native apps (MOBILE-001). Each record has a Files list that includes the files on its activities and mail. For each file it shows the name, type, size, uploader or source (a user, a captured message, an Orbit send or a migration), the time and the activity it belongs to. File names are searchable (RECORD-006). Uploading a file with the same name to the same record adds a new version and keeps the earlier ones downloadable; OUT-014 records which version was sent. Limits. A file may be up to 100 MB by default, and an administrator can lower the limit. Allowed types are documents (PDF, Word, Excel, PowerPoint, OpenDocument, plain text and CSV), images and ZIP archives, and an administrator can narrow the list. An over-size or disallowed file, including executables and scripts, is refused with a visible reason naming the limit or the type, and nothing is stored. Files are stored in the installation's own Cloudflare R2 bucket, and Settings shows the workspace's stored bytes and their USD cost (OPS-001).

**Acceptance.**
1. Upload a PDF to a deal and a file to a logged call; see both on the deal's Files list with name, type, size, uploader and time; upload a new version of the PDF; and see an executable and a 150 MB file refused with the reason.

#### RECORD-025 — File access, previews and deletion

*Tier:* Core · *From:* RECORD-018 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Access. Every download and preview checks, at that request, the viewer's current TEAM-005 access to a record the file is on. A file on a record the user cannot see is refused, and a field-level grant on a sensitive deal can withhold its files while the record stays visible. Download links expire within 5 minutes and are served as downloads, never rendered as active content on the installation origin; PDF and image previews are rendered sandboxed. Downloads are recorded in the audit trail. Deletion. A user with edit permission on the record can delete a file or one of its versions. The timeline records the deletion with the file name, the user and the time, and the bytes are removed from storage within 5 minutes. Deleting a note, call or meeting deletes its files the same way.

**Acceptance.**
1. As a restricted rep, be refused a direct download of a file on a deal you cannot see.
2. Delete a file and see the attributed timeline entry.
3. Download and preview a sensitive record with its file field withheld; enforce the current grant, short-lived link and sandboxed preview.
4. Delete a version and an activity; remove its owned bytes within the erasure bound while retaining the attributed timeline.

#### RECORD-026 — Captured and sent mail attachments

*Tier:* Core · *From:* RECORD-018 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Attachments on mail. Captured mail (CAPTURE-001 files, the CAPTURE-008 Orbit address and CAPTURE-010 connected mailboxes) keeps each non-inline attachment as a file of that message: a part with an attachment disposition, or a named part the body does not reference by an inline content-id. It opens from the message's timeline entry and is listed on each linked contact, their company and the linked deal. Inline images the body references stay with the message body only and are not listed. A connected source fetches attachments from the provider (Gmail the Gmail attachment read, Microsoft Graph message attachments) only for messages it captures from its authorized folders. A replayed message stores no second copy (SIGNAL-003). An attachment over the size limit is listed by name, type and size as not stored, with the reason; it is never dropped silently. Held evidence (SIGNAL-004, CAPTURE-012) keeps its attachments sealed with it and purges them with it. Mail sent from Orbit (OUT-013, OUT-014, OUT-017) lists its sent attachments, at the version sent, on the same records where the message lands. A file from a message is visible only to users who may see that message, and OUT-028's BCC limits apply. Before template attachments ship, RECORD-018 must also satisfy OUT-014: authorized/versioned attachment selection, size/type limits, explicit access and size failures, exact attachment preview before approval, and a record of the precise version sent on the recipients' records. Its acceptance sends an authorized attachment and refuses a forbidden one.

**Acceptance.**
1. Receive a captured Gmail reply with a signed PDF attachment and an inline logo: see the PDF on the contact, company and deal and open it from the timeline entry, with the logo not listed.
2. Select a permitted attachment version, inspect its exact preview and send it; refuse forbidden or oversized selection and record the precise sent version on recipient records.

#### RECORD-027 — File migration and portable bytes

*Tier:* Core · *From:* RECORD-018 · *Cites:* BASE-INPUT-001, BASE-ROLE-001, BASE-INPUT-003, BASE-DATA-003, BASE-INPUT-003

**Requirement.** Migration, data and API. MIGRATE-001, MIGRATE-002 and MIGRATE-003 bring record and activity attachments across with their associations: HubSpot record, note, call, meeting and email attachments; Pipedrive files on deals, people, organizations, notes and activities; and Salesforce Files (`ContentDocument`, `ContentVersion` and `ContentDocumentLink`) and legacy `Attachment` records. The dry run reconciles file counts and bytes per record type, and lists any file the provider will not export with a concrete export step and its source reference. Undo removes only unchanged imported files. Files and their versions travel in DATA-001 and DATA-003 export and restore with SHA-256 digests, so a restore yields identical bytes. Erasing a contact (DATA-002) erases, within 5 minutes, the files uploaded to their record and the attachments of mail they sent or received, wherever those are listed. A file a user uploaded to a company, deal, note, call or meeting stays with that record. API-001 lists, uploads, downloads and deletes files under the same permissions and limits, and its webhooks report files added and deleted. A file's contents are never sent to an AI provider unless the AI-001 preview shows that file.

**Acceptance.**
1. Migrate a HubSpot deal with two record attachments and a note attachment, and reconcile file counts and bytes in the dry run and after applying.
2. Export and restore, and compare every file's bytes by SHA-256.
3. Erase the contact: their mail attachments are gone from the deal, while the user-uploaded PDF stays.
4. List, upload, download and delete files through the public API; observe files-added/deleted webhooks and keep AI file content inside the exact preview.

#### MIGRATE-001 — HubSpot Sales Hub migration

*Tier:* Core · *Cites:* BASE-DATA-001, BASE-INPUT-001 · *Rules:* D-1

**Requirement.** Connect HubSpot with least-privilege authorization and start one guided migration covering contacts/leads, companies, deals, pipelines/stages, owners (Contact owner, Company owner and deal owner, each kept separate under RECORD-016 and RECORD-007), custom fields, notes, tasks, calls, meetings, email activity, record and activity attachments (RECORD-018) and associations. A saved dry run reconciles source totals, file counts and bytes, mappings, unsupported or unavailable fields, duplicates and consent. Source owners are mapped to explicitly chosen Orbit users without invitations. Resume checkpoints, stable source IDs, rerun reconciliation and conflict-preserving undo carry RECORD-008 safeguards. Provider permission or export restrictions name exactly what the buyer must export; they never silently drop history. HubSpot workflows are listed with each "Edit record" and create action named as mapped to an AUTO-002 action, needing approval under AUTO-002, or having no Orbit equivalent; none is activated without an administrator's preview.

**Acceptance.**
1. From Import choose HubSpot, authorize a test account and preview a multi-company export/API pull including activities, associations, separate Contact, Company and deal owners, and a deal with two record attachments and a note attachment; apply, interrupt/resume and rerun; compare source totals and file counts and bytes, inspect a deal workflow's actions listed against AUTO-002, and undo around native edits.
2. Final acceptance includes a real authorized customer export.

#### MIGRATE-002 — Pipedrive migration

*Tier:* Core · *Cites:* BASE-DATA-001, BASE-INPUT-001 · *Rules:* D-1

**Requirement.** One guided Pipedrive connection migrates people, organizations, leads, deals, multiple pipelines/stages, products, owners (person, organization and deal owners, kept separate under RECORD-016 and RECORD-007), custom fields, notes, tasks, calls, meetings, mail activity, files on deals, people, organizations, notes and activities (RECORD-018) and linked associations using the saved review, consent, idempotency, source-count reconciliation and safe undo rules of MIGRATE-001. An unavailable provider field or file must be listed with a concrete export step and retained source reference. Pipedrive automations' update and create actions are listed against AUTO-002 as in MIGRATE-001.

**Acceptance.**
1. Choose Pipedrive, connect an authorized account containing two pipelines, cross-linked activities and deal files, preview/apply, resume a rate-limited page and rerun; reconcile every exported entity and association, then undo without losing a native note.
2. Include a real authorized export.

#### MIGRATE-003 — Salesforce Sales Cloud migration

*Tier:* Core · *Cites:* BASE-DATA-001, BASE-INPUT-001 · *Rules:* D-1

**Requirement.** A guided Salesforce OAuth migration maps Leads and conversions, Accounts, Contacts, Opportunities, record types, stages, users, custom fields/objects, products, Notes, Tasks, Events, EmailMessage history, Files (`ContentDocument`, `ContentVersion` and `ContentDocumentLink`) and legacy Attachments (RECORD-018) and associations into the reviewed Orbit model. It previews mapping choices, owner/role translation (Lead, Account, Contact and Opportunity `OwnerId` mapped separately under RECORD-016 and RECORD-007), field permissions and unsupported metadata, preserves original IDs and source currency, and uses incremental checkpoints, repeat-safe application, reconciliation and safe undo. Orbit does not claim to execute Salesforce Apex or rebuild the buyer's Salesforce apps; Flow, Process Builder and workflow-rule field updates and record creations are listed against AUTO-002 actions as in MIGRATE-001, and other unresolved automation is listed for explicit Orbit workflow mapping.

**Acceptance.**
1. Connect a Salesforce sandbox with converted leads, two record types, linked activity/custom-object data and Files on an Opportunity; dry-run, map, apply, interrupt/resume and rerun, reconcile record/association totals and file counts and bytes, and demonstrate conflict-preserving undo.
2. Repeat with an authorized real export.

### Connected selling, follow-up and automation

#### CAPTURE-010 — Continuous authorized mail and calendar reads

*Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2 · *Register:* R-1, R-2

**Requirement.** Connect Gmail/Google Workspace and Microsoft 365/Outlook by OAuth, select mail folders/labels, calendars and history window, and continuously capture past and future authorized activity with durable cursors, refresh, replay protection and visible lag. Threads and calendar occurrences link automatically only by exact contact/deal or trusted message identity; ambiguous multi-deal mail is held for review by default. An administrator may instead choose a workspace rule for mail with a contact who is on several open deals: associate it with that contact's most recently active open deal, or with all of that contact's open deals. Each automatic association names the rule on the timeline entry and can be moved to another deal or removed in one action, and mail to a contact with no open deal attaches to the contact and company only (OUT-017). An unknown external participant becomes a CAPTURE-012 new-prospect proposal rather than being dropped, and a contact created later with that exact address receives its synced history. Attachments of captured messages are fetched and kept under RECORD-018. Raw permission and privacy boundaries of CAPTURE-002 through CAPTURE-007 remain. Provider app registration, Google verification and Microsoft tenant/admin consent are delivery work with actionable setup states, not reasons to substitute files for live sync.

**Acceptance.**
1. Connect each provider through Capture, import historical and new Inbox/Sent/calendar items, crash/resume an incremental page, resolve ambiguous deal links, switch the multi-deal rule to most recently active open deal and see the next such thread associated automatically with the rule named and then moved in one action, see an unknown correspondent become a CAPTURE-012 proposal, see a captured reply's PDF attachment listed on its contact, company and deal with its inline image not listed, revoke/reconnect and verify no unauthorized folder/mailbox is read.

#### CAPTURE-011 — Two-way calendar and CRM activity

*Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2 · *Register:* R-1, R-2

**Requirement.** Authorized reps create, reschedule and cancel record-linked meetings from Orbit into Google Calendar or Outlook, and provider-side changes update the same activity and attendees. Explicit calendar/write consent is separate from read access. Recurring exceptions, US daylight-saving changes, organizer rights, attendee privacy, conflict handling and replay are visible. A stale edit requires a fresh review; a cancellation never cancels unrelated occurrences. External invitations require the rep to review exact attendees and message before dispatch.

**Acceptance.**
1. For both calendars create an approved meeting in Orbit, verify it in the provider, reschedule it there and read it back, edit concurrently, cancel one recurring occurrence and reconnect after revocation without duplicate invitations.

#### CAPTURE-012 — Unknown-participant proposal custody

*Tier:* Core · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2 · *Register:* R-10

**Requirement.** For a connected mailbox or calendar source (CAPTURE-010), a message or meeting whose external participant matches no contact or company key is not discarded. When that participant exchanged mail with an operator (the operator wrote to them, or they wrote to the operator) or attended a meeting with one, Orbit holds a new-prospect proposal showing the exact address, display name, domain, thread subjects, dates and message direction. Held mail stays sealed as held evidence in the SIGNAL-004 unlinked queue for 30 days, changes no record or score, and is purged if nobody accepts it. Automated, bulk and list senders (the opt-out URL header or `Precedence: bulk` mail, no-reply and mailer-daemon addresses, calendar notifications), operator and configured internal domains, and an administrator-maintained exclusion list never produce proposals.

**Acceptance.**
1. Through both connected providers, exchange outgoing/inbound unknown-participant mail and a meeting; inspect exact address, name, domain, thread subjects, dates, direction and source evidence without a record or score.
2. Exclude automated, bulk, list, no-reply, daemon, calendar-notification, internal-domain and administrator-excluded senders; expire sealed unaccepted evidence at 30 days.

#### CAPTURE-013 — Prospect acceptance and history back-fill

*Tier:* Core · *From:* CAPTURE-012 · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2 · *Register:* R-10

**Requirement.** The proposal offers a new contact with that exact email key, plus a new company from its domain unless the domain is free-mail (RECORD-003); a domain a company already holds links to that company. Nothing is guessed from a name or a lookalike domain. The mailbox owner, or a reviewer permitted under TEAM-005, accepts, edits or declines it. Accepting makes the mailbox owner the contact owner (RECORD-016) unless the reviewer chooses another. A decline is remembered by a keyed hash, so that source does not propose the same address again. Accepting the proposal, or creating a contact with that exact email through any other door (RECORD-001, RECORD-008, MIGRATE-001 to MIGRATE-003, FORM-001), back-fills that address's already-synced and provider-available history within the source's selected window onto the new contact, its company and any exactly linked deal. The back-fill runs once and creates no duplicate signal (SIGNAL-003). Contactability is the reviewer's explicit choice in the same review and is recorded with its basis: a person who wrote to the rep first is offered `contactable` with basis `inbound conversation` citing their message, and a person the rep emailed first is offered `contactable` with basis `rep-initiated conversation`. The reviewer can set do-not-contact instead, and an unsubscribe or stop request in the thread always wins. Right after acceptance the rep can reply, or reply all, from Orbit on the same thread (OUT-013, OUT-017, OUT-019); no deal is required.

**Acceptance.**
1. Verify proposals for the two people (none for the newsletter) with direction and evidence; accept the first with the `rep-initiated conversation` basis and see the full thread back-filled once on the new contact and company, then reply from Orbit on the same thread.
2. Decline the second and confirm it is not proposed again, then create a contact manually for a third earlier correspondent and see their history back-filled.
3. Repeat the inbound case through Microsoft 365.
4. Through every named create/import/migration/form door, create an exact-address contact and back-fill provider-available history once; an exact-key collision, denied reviewer or concurrent stop does not create guessed identity or permission.

#### CAPTURE-014 — Prospect purpose, retention and suppression

*Tier:* Core · *From:* CAPTURE-012 · *Cites:* BASE-INPUT-001, BASE-DATA-004, BASE-SECRET-001, BASE-DATA-001, BASE-DATA-003 · *Rules:* D-1, D-2 · *Register:* R-10

**Requirement.** an authorized connected source may retain unknown external participants only within its selected folders, calendars and time window, as sealed review evidence for 30 days from intake. Retention does not create a customer, score, sending permission or research authority. Use exact normalized email identity and exact non-free-mail company domain only; apply the clause’s automated, bulk, internal and administrator exclusions before proposing. The mailbox owner or currently permitted reviewer must explicitly accept or decline. Acceptance records the reviewer, time, source evidence, owner and chosen contactability basis. Inbound conversation and rep-initiated conversation are relationship provenance, not proof of marketing consent. A reviewer may permit relevant US business email after checking purpose and suppression; an unsubscribe or stop always wins. Telephone and automated outreach require separately recorded channel-specific authority under the applicable TCPA policy. Non-US contacts require a recorded purpose and lawful basis with GDPR-style objection, access and erasure handling; uncertain jurisdiction or basis leaves contactability blocked. Unaccepted evidence expires after 30 days; decline and erasure retain only necessary keyed suppression and replay proofs. Provider authorization and jurisdiction-specific legal qualification remain explicit gaps.

**Acceptance.**
1. Read explicit chosen contactability basis, reviewer, time, source evidence and owner; inbound or rep-initiated conversation never becomes marketing consent.
2. Unknown jurisdiction or lawful basis leaves contactability blocked; channel-specific telephone/automated authority is separately recorded, and an unsubscribe always wins.
3. Decline, erase and replay after archive restoration; retain only necessary keyed suppression/replay proofs with no revived source authority or expired sealed evidence.

#### FORM-001 — Forms on the buyer’s website

*Tier:* Core · *Cites:* BASE-PUBLIC-001, BASE-PUBLIC-002, BASE-INPUT-001 · *Rules:* D-1 · *Register:* R-4, R-5

**Requirement.** Administrators build forms such as Contact sales and Request a demo, with fields mapped to contact, company and deal properties, including custom fields (RECORD-014). Fields can be required, picklist or free text, and hidden fields can carry a fixed value or a query parameter of the embedding page that the form declares. Each publication binds the exact reviewed artifact and revision. A delegated Business agent can publish or renew under the company's signed policy for public exposure and live changes. A chosen approval needs the designated person. The company may set a new-contact allowance, expiry, both or neither. Exhaustion stops new contacts until fresh authorization. Renewal never changes contact permission or reopens a different page. It is available as a hosted page on the installation origin and as an embed on the buyer's allowlisted HTTPS site domains, either framed or posting directly from that origin. Neither form sets a cookie or loads a tracking script (SIGNAL-007), and a submission from any other origin is refused.

**Acceptance.**
1. Build a Contact sales form mapping name, email, company, phone and a custom deal-size field, publish it hosted and embedded on an allowlisted test HTTPS domain, and submit from that domain both framed and by direct post.
2. Required, picklist, text and declared fixed/query-derived fields map to contact, company, deal and custom properties; a publication is reviewed as exact content.

#### FORM-002 — Form abuse refusals and release

*Tier:* Core · *From:* FORM-001 · *Cites:* BASE-PUBLIC-001, BASE-PUBLIC-002, BASE-INPUT-001 · *Rules:* D-1

**Requirement.** Abuse protection combines a honeypot field, a minimum fill time, per-form and per-network rate limits and optional Cloudflare Turnstile. Refused and suspected-spam submissions are counted with their reason, write no customer record, and can be released by a person from a spam list. A repeated submission key is idempotent. The current checks use a signed fill proof valid for one hour and at least two seconds old, 30 submissions per form and 10 per network in a one-minute window. Only trusted Cloudflare connection metadata supplies the network address; an installation-keyed digest expires with the counter, and raw addresses are not stored. Local submissions share one local network bucket. Opted-in Turnstile loads only after interaction and verifies the form hostname and `orbit_form` action. Release keeps the original consent and current publication/capture authority; erased payloads cannot be released.

**Acceptance.**
1. Submit honeypot-filled, too-fast, over-rate and non-allowlisted entries and verify refusal reasons/counts with no customer write.
2. Replay a submission key once, release suspected spam under its original consent and current authority, and refuse release after erasure; optional Turnstile starts only after interaction.

#### FORM-003 — Form customer identity and consent

*Tier:* Core · *From:* FORM-001 · *Cites:* BASE-PUBLIC-001, BASE-PUBLIC-002, BASE-INPUT-001 · *Rules:* D-1

**Requirement.** A submission creates or updates by exact email key (RECORD-003). A new person becomes a contact; a company is linked or created from a non-free-mail domain; and when the form says so, a deal is created in a chosen pipeline and stage (OPP-009). For an existing contact, values fill only empty fields, and changes to existing values wait as a reviewed proposal (CAPTURE-004). Consent is captured with the wording, form revision and time. A form with a marketing consent box makes the person contactable only when it is ticked. An inquiry-only form records the request as the basis for one-to-one sales follow-up, as disclosed on the form. The person may get one answer by the words they saw, also after the form changes or its page is withdrawn, unless answers to that page were stopped when it was withdrawn. An existing do-not-contact stop always wins.

**Acceptance.**
1. Submit a new person and an existing contact with a changed name through hosted, framed and direct-post forms; create exact-key contact/company/deal associations and leave changed stored values untouched behind a reviewed proposal.
2. Read back consent wording, revision and time; marketing checkbox and inquiry basis govern contactability while a prior stop always wins.

#### FORM-004 — Form owner routing and sales follow-up

*Tier:* Core · *From:* FORM-001 · *Cites:* BASE-PUBLIC-001, BASE-PUBLIC-002, BASE-INPUT-001 · *Rules:* D-1

**Requirement.** Owner assignment keeps an existing contact owner (RECORD-016). Otherwise it uses the form's rule: a fixed owner, round-robin rotation across a chosen team (skipping inactive users, persisting its position across restarts and recording the choice on the timeline) or an unassigned team queue. The owner, or the chosen users and team, receive one in-app notification per submission (NOTIFY-001), plus email or push under NOTIFY-003. The new or existing deal enters NOW with the submission as its reason (OPP-007); a lead without a deal appears in the owner's lead view (RECORD-014). Submissions are listed per form, exported (DATA-001) and erased with the contact (DATA-002). Apart from NOTIFY-003’s channels, the installation owner may switch on one email to their own address for each accepted enquiry from a form or a source marked as sending website enquiries (SIGNAL-009). It is off until then, goes only to the current owner through the installation’s own system sender, holds a link and none of the customer’s words, and is never sent twice for one enquiry; it is an internal notice, so no customer stop holds it. Spam, imports, connection tests, restored history and demos send none, and without a sender nothing is sent and Settings says so.

**Acceptance.**
1. Alternate accepted submissions across two reps, skip inactive users, restart and preserve rotation, owner choice timeline and one notification per submission.
2. Preserve an existing contact owner; verify fixed owner and unassigned queue, NOW entry and reason or deal-less lead view, and submission export/erasure.
3. Switch on the owner’s enquiry email, accept one enquiry from a form and one from a website source, run the timer twice at once and again after a lost provider answer, and see one email each to the owner only; before the switch, after it is off, in a demo and without a sender see none.

#### OUT-013 — Gmail and Microsoft 365 mailbox sending

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1 · *Register:* R-1, R-2, R-6

**Requirement.** After separate send authorization, a rep sends a reviewed one-to-one message or approved sequence step as their connected Gmail/Workspace or Microsoft 365/Outlook mailbox. The message may be composed from any permitted contact, lead, company or deal record, with or without a deal (OUT-017). The same conversation appears in Sent and returns replies to the correct contact, their company and the exactly linked deal when there is one. Signatures, approved attachments, thread references and provider message IDs are retained, and sent attachments are listed on the recipients' records under RECORD-018. Opt-out headers and the link are added only where OUT-020's setting puts them, handled at the installation origin. To, CC and BCC lists, reply and reply all follow OUT-019, sent as one provider message on the provider's own thread or conversation. Current recipient permission, unchanged-content review, quiet hours, OUT-018 per-user budgets, OUT-010 visible deferral, cancellation and ambiguous-outcome rules apply identically across mailbox and existing mail transports; a mailbox is paced per mailbox within its provider's limits (OUT-018), never by a deployment-wide throttle. A disconnected mailbox visibly blocks its sends; it never silently switches identities or transport. Before mailbox sending ships, it must satisfy OUT-015’s separate acceptance/delivery/inferred-report/human-reply provenance and genuine-reply stop semantics, with open/click not tracked unless OUT-016 is explicitly enabled. Before mailbox sequence sending ships, a mailbox disconnect must pause that mailbox's enrollments visibly with the reason, and a genuine reply on the provider's own thread or conversation must exit them under SEQUENCE-002. Before mailbox sending ships, it must satisfy OUT-018: each mailbox paced within its provider's limits and never by a deployment-wide throttle, a provider `429` deferring only that mailbox's mail visibly until its `Retry-After`, and each mailbox's usage in the administrator's view. Before mailbox sending ships, it must reuse OUT-029's installation-origin capability handler, exact approved headers and visible link, per-recipient suppression, erasure invalidation and atomic stops. The handler may ship independently for single-recipient managed-relay mail.

**Acceptance.**
1. Connect each provider, review recipient/subject/body/signature/attachment, send once and verify provider Sent, a real recipient reply and Orbit threading; revoke before a scheduled send and cause a timeout to demonstrate visible uncertainty with no duplicate or transport switch.

#### OUT-014 — Reusable personalized templates and sales content

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Reps save and share permission-controlled templates, snippets and signatures with a reviewed fixed list of supported contact/company/deal merge fields. Current full operators may read and use workspace-shared entries and create and edit their own private entries; only the installation owner may create or edit workspace-shared entries. Collaborators cannot read, author, share or apply library entries. The installation owner acts as administrator until TEAM-005 supplies real teams, restricted roles and team-restricted sharing; TEAM-005 inherits those permissions and their acceptance before shipping. Missing merge values and stale rendered inputs block approval and sending until the user reviews a fresh render. Review shows the exact rendered recipient, subject, body and signature together with the message's OUT-020 opt-out state. Approval binds an immutable snapshot of the rendered bytes and their content hash; later template, snippet or signature revisions never rewrite approved content. A changed source is visible for review, and dispatch retains OUT-001's revision and staleness fences. RECORD-018 inherits authorized versioned proposal/file selection, size/type limits, explicit access/size failures, attachment preview before approval and before files ship, and the precise sent-version record on recipients' records. Its acceptance must send an authorized attachment and refuse a forbidden one; this work is required before template attachments ship. SEQUENCE-001 and SEQUENCE-003 each inherit template expansion, per-recipient/per-step rendered-byte snapshots and approval hashing, including missing/stale merge-field blocks, before their execution paths ship. TEAM-005 repeats the sharing journey with real teams and restricted roles; RECORD-018 sends an authorized attachment, refuses a forbidden one, shows size/access failures and preview, and records the exact version sent; SEQUENCE-001 and SEQUENCE-003 each repeat expansion and approval-hash checks per recipient and step.

**Acceptance.**
1. As the installation owner, save a workspace-shared template, snippet and signature; as another full operator, read and use them, create a private entry and be refused a shared-entry write.
2. Render for two contacts and inspect the exact body, signature and OUT-020 state.
3. Refuse a collaborator's library read, authoring, sharing and application attempts.
4. Block approval with a missing merge field and after a merge value changes until a fresh render is reviewed.
5. Approve one render, revise the library entries and verify the approved byte snapshot remains unchanged and dispatch submits exactly those approved bytes under the existing staleness rules.
6. Inspect the library and rendered review at 1440 and 390.

#### OUT-015 — Honest open and reply tracking

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Account and deal timelines distinguish provider acceptance, delivery, an open report and an actual human reply, retaining source and observed time. Open reports are explicitly inferred and may be unavailable or privacy-proxied; they never prove reading, intent or a human response. Reply tracking rejects automatic replies and ambiguous identity for stop/completion decisions. Gmail and Microsoft 365 report no opens or clicks through their APIs, so new open and link-click collection for Orbit-sent mail is solely OUT-016's disclosed, opt-in per-message tracking obligation; mail without it shows `open/click not tracked`, never `not opened`. Existing unsolicited provider open/click reports are retained only as inferred historical provider evidence, explicitly labelled unreliable and possibly proxied or automated; they introduce no collection or human-reading claim. SIGNAL-007 otherwise remains: no covert tracking script, pixel, fingerprint or cross-site collection. OUT-013 inherits these reporting/provenance and genuine-reply semantics for mailbox sending; OUT-016 inherits disclosed opt-in collection and proxy/automated classification; OUT-019 inherits genuine multi-recipient attribution; SEQUENCE-002 inherits genuine-reply exits. Each must pass the corresponding expanded journey before shipping.

**Acceptance.**
1. Ingest accepted/delivered/open events and genuine/automatic/foreign replies; show separate provider acceptance, reported delivery, inferred historical open/click reports and human replies with source and occurred/recorded time on account/contact/deal history.
2. Duplicate reports have one effect; automatic replies, foreign senders and ambiguous threads leave scheduled follow-up unchanged, including after manual linking of nonhuman evidence.
3. Without tracking, show `open/click not tracked`.
4. Only a genuine exact-identity linked reply stops follow-up; add no pixel, redirect token or tracking collection.

#### OUT-016 — Disclosed per-message tracking

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1 · *Register:* R-9

**Requirement.** An administrator enables tracking for the workspace, choosing open tracking, link-click tracking or both, and the disclosure text Orbit adds to tracked mail and the workspace privacy notice. Each rep then turns tracking on or off per one-to-one message, template and sequence email step (workspace default off; a rep may set their own default on). The OUT-001 review shows the tracking state, every tracked link and its exact destination, and the approval binds that state with the content. For opted-in mail sent through any Orbit transport, including OUT-013 Gmail and Microsoft 365 mailbox sending and the shared customer-mail transport, Orbit embeds one per-message, per-recipient image token and rewrites each tracked link to a per-message redirect on the installation origin that answers 302 to the reviewed destination unchanged. Gmail and Microsoft 365 report no opens or clicks through their APIs, so these tokens are the only source of open and click evidence and Orbit claims no other. Tokens are opaque, scoped to the approved message and recipient, contain no address or CRM id and authorize no other operation. Tracking is off initially; the disclosure and each reviewed destination are explicit.

**Acceptance.**
1. Enable disclosed opens and clicks; review and send a tracked Gmail one-to-one message and Microsoft 365 sequence step, then verify an inferred open, click and unchanged reviewed redirect destination.
2. An untracked message says not tracked; opaque tokens cannot read another message, identify a CRM record or authorize another action.

#### OUT-021 — Tracking classification and notifications

*Tier:* Core · *From:* OUT-016 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1 · *Register:* R-9

**Requirement.** No cookie, script, fingerprint or cross-message identifier is set or read, and a token resolves only to its one message and recipient. Each open or click becomes an inferred signal (SIGNAL-006) on the contact, message and deal timeline with first and last time, count and the clicked link. Machine traffic is labeled and not counted as a human event: Apple Mail Privacy Protection and Gmail or Outlook image-proxy prefetches, security-scanner link checks within seconds of delivery, and requests before provider acceptance are classified `proxy` or `automated` with the reason. The sending rep receives a real-time in-app notification (NOTIFY-001), and optionally push or email under NOTIFY-003, for the first human-classified open and the first click on each link, deduplicated per message. Network metadata is inspected transiently without retaining raw IP addresses or full user-agent strings. Uncertain traffic remains unknown; every report is inferred, and only non-machine human-classified events trigger the deduplicated notice with an uncertainty label.

**Acceptance.**
1. Classify known proxies, scanner requests and requests before provider acceptance as proxy or automated with a reason; uncertain traffic remains unknown.
2. Read first/last time, count, clicked link and source on contact, message and deal; the first eligible open and first click per link produce one real-time rep notice, with personal channels under NOTIFY-003.
3. Collect no cookie, script, fingerprint or cross-message identifier and retain no raw network metadata.

#### OUT-022 — Tracking expiry, suppression and sales meaning

*Tier:* Core · *From:* OUT-016 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1 · *Register:* R-9

**Requirement.** Opens and clicks never satisfy ACTION-001 evidence, exit or advance a sequence, count as a reply or meeting, or raise a band to high (SIGNAL-006, SEQUENCE-002); reports show them as engagement, separate from replies. A contact can be marked do-not-track, and an administrator can switch tracking off for the workspace at once; do-not-contact, do-not-track, erasure (DATA-002) and contact deletion void that contact's tokens, so later requests still redirect the link but record nothing. Mail not sent through Orbit, or sent with tracking off, shows `not tracked`, never `not opened`. A message with more than one external recipient carries one message-level token whose events are attributed to "a recipient", and is sent untracked if any external recipient is do-not-track (OUT-019). Before tracking collection ships, it must satisfy OUT-015’s source/time, inferred/unreliable report and proxy/automated classifications; reports never become human replies or stop follow-up. Collection stops 90 days after provider acceptance; only aggregate counts, times and inference labels remain under the documented retention policy. Redirects keep the reviewed destination after expiry, disablement, suppression or erasure without keeping erased identity. Non-US collection needs recorded applicable consent or a qualified basis; uncertainty disables it.

**Acceptance.**
1. Mark do-not-track, suppress or erase a recipient, disable the workspace and expire collection; each later request redirects correctly and records nothing further.
2. A multi-recipient event names only a recipient; any do-not-track recipient makes the whole message untracked.
3. Inferred opens/clicks never complete a reply, meeting, action-evidence bar, sequence exit or high-band condition; reports separate engagement from replies.

#### OUT-017 — One-to-one email from any permitted record

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** From a contact, lead (RECORD-014), company or deal record, a user with send permission under TEAM-005 composes a one-to-one email To one or more of that record's contacts. On a company record the To recipients are chosen explicitly from its contacts (RECORD-011). The user may add further To, CC and BCC recipients, internal colleagues and reviewed external addresses under OUT-019. The message can be written by hand, rendered from an OUT-014 template, or drafted on request as in ACTION-003, reading that record's evidence under the AI-001 preview. No open opportunity is required. The following can all be emailed: a lead or contact with no company or deal; a contact whose only deals are won or lost; a contact on an open deal, emailed from their contact or company record. Every send keeps the existing guarantees: OUT-001 exact-content approval; RECORD-012 contactability, including CAPTURE-012's recorded basis; OUT-008 quiet hours, OUT-009 scheduling, and OUT-010 limits with OUT-018's per-user budgets, under which one-to-one mail is never queued behind sequences; OUT-012 opt-out headers and link where OUT-020's setting puts them (off by default for one-to-one mail); OUT-003 and OUT-011 idempotency and reconciliation; OUT-016 tracking choice; OUT-002 states, whether through the shared customer-mail transport or an OUT-013 connected mailbox. Deal link. The composer shows the recipient's open deals. A message composed from an open deal is linked to it; from any other record, the sender may link it to at most one of the recipient's open deals or leave it unlinked. Sending never creates a deal and never reopens a closed one (OPP-001). A message composed from a won or lost deal appears on that deal's timeline as history and changes neither its lifecycle nor its queue.

**Acceptance.**
1. Through a connected mailbox, email a lead without company or deal, a contact with only a won deal, and a contact on an open deal from the company page; receive each reply.
2. Choose a recipient explicitly, use handwriting, a template and a previewed draft, then verify exact content and current contactability, quiet-hour, schedule, budget, tracking and opt-out rules.
3. Sending creates no deal, reopens none and changes neither a closed deal’s lifecycle nor queue; an optional link selects at most one open deal and a prohibited contact is refused.

#### OUT-023 — Record mail history and deal-less obligations

*Tier:* Core · *From:* OUT-017 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Where it lands. On provider acceptance, one transaction records the reviewed content and provider message ID as one timeline activity on each external recipient contact, To, CC or BCC, on each of their primary companies and on the linked deal when there is one, with BCC disclosure limited as in OUT-028. A reply carrying the message's headers (OUT-004), or captured on the same provider thread (CAPTURE-010), threads once onto the same contact, company and linked deal. A reply without them is held for review, never guessed by subject. A send linked to an open deal then follows OUT-005 unchanged. Without an open deal. Instead of OUT-005's NOW→NEXT move, acceptance opens one contact-level awaiting-response obligation owned by the sender. The obligation appears in the sender's Today brief (BRIEF-001) as an overdue promise once the TEAM-003 awaiting-response interval passes, counted in working days in the workspace timezone. It closes on a genuine reply from any external recipient of the message (OUT-019), a booked meeting, a later sent message to that contact, or the sender's explicit completion; an automatic reply does not close it (OUT-015). A reply notifies the sender, and the contact owner (RECORD-016) when that is someone else, once each (NOTIFY-001). A failure, bounce or delivery-unknown outcome shows on the contact (OUT-006, OUT-011) and notifies the sender, except that a person is never notified of an outcome their own action caused, including their own immediate send outcomes (NOTIFY-001); a later provider bounce or reconciliation still notifies the sender. A permanent bounce sets do-not-contact. OUT-007 stop conditions cancel the contact's scheduled messages whether or not they are linked to a deal. Sequence enrollment (SEQUENCE-001, SEQUENCE-003) needs no deal, and each deal-less step lands as above.

**Acceptance.**
1. Inspect one sent/reply activity on every external recipient, primary company and linked deal, preserving BCC disclosure; missing reply headers are held rather than guessed.
2. After the awaiting interval in workspace working days, the sender sees the deal-less obligation in Today; a genuine external reply, meeting, later send or explicit completion closes it, while automatic mail does not.
3. Receive sender/contact-owner reply notices once and truthful failure/bounce/uncertain notices for outcomes the sender did not cause directly, while the sender's own immediate send outcome shows on the contact with no notice to them; permanent bounce stops contact, scheduled stops work without a deal, and ten deal-less sequence contacts receive their first step and one reply without a new deal.

#### OUT-018 — Sending budgets for each user

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Orbit carries the declared 25-user team on separate budgets so one user’s sequences never consume another user’s capacity or their own one-to-one replies. Per-user budgets. Each user has two rolling 24-hour budgets, counted per provider-submitted message: sequence email (SEQUENCE-001, SEQUENCE-003 and AUTO-001 enrollments): 500 per user by default, the volume of an incumbent Professional seat; one-to-one email (OUT-017 composes, OUT-019 replies, ACTION-003 drafts and OUT-009 scheduled one-to-one messages): 1,000 per user by default, never reduced by that user's sequence sends. An administrator can lower either budget per user or per team, and raise it up to the transport limits below. Each change is audited and applies to the next claim. A message counts once however many recipients it has (OUT-019); the provider's recipient count still applies to the provider's own limits. Until team administrator roles exist the installation owner administers per-user settings; every change records actor, old/new value and time.

**Acceptance.**
1. Give each user separate rolling one-to-one and sequence budgets, count each provider-submitted message once regardless of recipients, and read the changed limit on the next claim.
2. Lower one SDR’s sequence budget to 50 and verify only that user’s excess steps defer visibly while the other SDR and everyone’s one-to-one mail continue.

#### OUT-024 — Connected-mailbox pace and provider quotas

*Tier:* Core · *From:* OUT-018 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Connected mailboxes. Mail sent through an OUT-013 Gmail/Workspace or Microsoft 365 mailbox is paced per mailbox, never by a throttle shared across the deployment. Orbit keeps each mailbox inside its provider's published sending limits for that account type, such as Google Workspace's per-user daily message and recipient limits and Exchange Online's per-minute message and daily recipient limits, using the lower limits of trial and consumer accounts where they apply. That mailbox's sequence steps are paced at no more than 3 per minute by default, adjustable by an administrator. A provider throttling or quota response, such as a Gmail API `429` or a Microsoft Graph `429` with `Retry-After`, defers only that mailbox's queued mail, visibly, until the provider's stated time or next window. It is never a silent retry or a switch of transport or identity.

**Acceptance.**
1. Send through Gmail and Microsoft 365 at the account type’s published message/recipient limits, including lower trial/consumer limits; no deployment throttle delays either mailbox.
2. Inject one mailbox’s provider quota response and verify only that mailbox defers visibly until its stated next window, with no transport or identity switch.

#### OUT-025 — Shared-transport priority and fair draining

*Tier:* Core · *From:* OUT-018 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Shared transport. Mail sent through the shared the shared customer-mail transport transport has a deployment rate that scales with the declared team: by default at least 4 messages per minute per declared user, which is 100 per minute at 25 users. An administrator sets it to the connected SendGrid account's own rate. Each user's sequence steps on this transport are paced at no more than 3 per minute by default. One-to-one first. On every transport, one-to-one messages are claimed ahead of every queued sequence step. Sequence steps may use at most 75% of the shared transport's per-minute rate, so the rest is always available to one-to-one mail. A one-to-one message is submitted to its transport within 60 seconds of its approval or scheduled time at the declared team load, whatever any user's sequence backlog, when it is within its sender's one-to-one budget, has passed OUT-008 and is not stopped. Fair draining. Due sequence steps drain round-robin across users, then in enrollment order within each user's batches, so two SDRs' batches progress side by side. A user's steps beyond their own budget or pace wait for that user's next window (OUT-010) and never hold another user's mail.

**Acceptance.**
1. With 12 users (nine AEs, two SDRs and one manager) sending through Gmail and Microsoft 365 mailboxes and the shared transport, in one business morning each user approves 40 one-to-one messages while two SDRs each approve a 100-recipient, four-step SEQUENCE-003 batch.
2. Verify that every one-to-one message is submitted within 60 seconds of its approval while the batches drain; that each SDR's 100 first steps are submitted within the business day inside their own sequence budget, interleaved with the other SDR's; and that no deployment-wide throttle delays a mailbox send.
3. On the shared transport, reserve one-to-one capacity while sequences take at most 75 percent; progress both SDR batches round-robin and preserve enrollment order within each user.

#### OUT-026 — Sending usage and submission latency

*Tier:* Core · *From:* OUT-018 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Visible deferral. A genuine over-limit message keeps OUT-010's visible unsent state. It names the limit that stopped it (sequence budget, one-to-one budget, mailbox pace, provider throttle or shared transport rate) and the time it may be sent. Each user sees their own budgets used and remaining; administrators see every user's and mailbox's usage. Settings shows users their own used and remaining budgets and administrators every user and mailbox. The declared capacity remains an estimate until its measured load journey passes.

**Acceptance.**
1. Record the measured submission latencies at the declared 25-user capacity before the installation manifest drops `estimated-until-load-tested`.
2. Read visible unsent reasons, limit value and next permitted time for sequence budget, one-to-one budget, mailbox pace, provider throttle and shared rate.
3. Inspect one’s own usage and, as administrator, every user’s and mailbox’s usage under the 12-user morning load.

#### OUT-019 — To, CC and BCC recipient review

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Fields. Every one-to-one composer and every reply has To, CC and BCC fields. That covers OUT-017 composes from any record, ACTION-003 drafts, OUT-013 mailbox sends and the reply after a CAPTURE-012 acceptance. Autocomplete offers active users and the contacts the user may see under TEAM-005. The draft (ACTION-004) stores the three ordered lists, and changing any of them marks a reviewed draft stale (ACTION-005). Who can be a recipient. A contact is checked against RECORD-012 at approval and again at dispatch (OUT-009). A do-not-contact recipient in any field blocks the send. The refusal names that recipient and the reason and offers to remove them, which re-renders the message for a fresh review; Orbit never drops a recipient silently. An address that belongs to a contact the user cannot see is checked the same way without revealing that record. An internal colleague, meaning an active user's address or an address at a configured internal domain (TEAM-003), can always be added. Internal colleagues are never subject to contactability, unsubscribe or tracking, and never become customer contacts. An external address with no record is allowed when the user types it. The review requires one explicit choice for each such address: create a contact (RECORD-001) with its contactability basis recorded (`rep-initiated conversation`, or `inbound conversation` when the address is already a participant in the thread being answered); accept that address's pending CAPTURE-012 proposal; or send to it as a one-off recipient. A one-off recipient's address and the user's stated basis are recorded on the message, no contact is created, and a later reply from that address becomes a CAPTURE-012 proposal. An address matching a retained suppression proof (RECORD-012, DATA-002) is refused in every case, without naming the erased person.

**Acceptance.**
1. Compose with ordered To, CC and BCC lists through record compose, drafts, mailbox sends and newly accepted capture; autocomplete offers only permitted contacts and active users.
2. A do-not-contact address in any list refuses the whole message, naming a visible contact but revealing no hidden/erased identity; removing it re-renders for fresh review.
3. For unknown external addresses explicitly create with recorded relationship basis, accept a pending proposal or retain as one-off with basis on the message; internal colleagues remain outside contactability, tracking and customer contacts.

#### OUT-027 — Reply and reply-all threads

*Tier:* Core · *From:* OUT-019 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Reply and reply all. Every captured (CAPTURE-010) or Orbit-sent thread offers Reply and Reply all. Reply addresses the latest message's sender, or its `Reply-To`. Reply all adds that message's other To and CC participants, removes every address of the replying user's own mailbox and its aliases, and de-duplicates. Earlier BCC recipients are never pre-filled. The pre-filled lists are editable and pass the same per-recipient checks. The reply stays in the thread: its subject takes `Re:`, its `In-Reply-To` and `References` point to the answered message, and it joins the provider's own thread or conversation (OUT-013). Who counts as a reply. A genuine reply from any external recipient of the message (To, CC or BCC) threads back under OUT-004 and CAPTURE-010 onto the replier's contact, their company and the linked deal. It closes OUT-017's awaiting-response obligation and, for a deal-linked message, applies OUT-005 and OUT-007 as a customer reply. A reply from an internal colleague is logged on the thread as internal and closes nothing. A reply from an address with no record follows CAPTURE-012. Sequence email steps (SEQUENCE-001) are addressed To the enrolled contact, with CC limited to the internal colleagues the step names. Under SEQUENCE-002, a genuine reply on a step's thread from any external participant, including a CC'd contact or a colleague the buyer added, exits that enrollment. Before multi-recipient sending ships, it must satisfy OUT-015’s exact-identity genuine-reply attribution for every external recipient; automatic, foreign and ambiguous replies never complete awaiting-response or stop follow-up. Before sequence steps with CC ship, a genuine reply from any external participant of a step's thread must exit that enrollment under SEQUENCE-002.

**Acceptance.**
1. Receive a captured Gmail thread with two CC colleagues, one unknown; reply all, add an internal sales engineer and a known BCC contact, and verify own addresses/aliases removed, no old BCC prefilled and duplicate addresses removed.
2. Record the unknown participant’s inbound basis, keep the provider thread and message-reference chain, and repeat through Microsoft 365 and the shared sender.
3. A genuine exact-identity external participant’s reply closes the contact obligation and the linked deal’s follow-up or sequence enrollment; internal, automatic, foreign and ambiguous replies close nothing.

#### OUT-028 — Multi-recipient delivery and disclosure

*Tier:* Core · *From:* OUT-019 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Approval and transport. OUT-001 approval binds the exact To, CC and BCC lists with the subject and body, and the review shows every list in full. OUT-013, or the shared customer-mail transport, submits the approved lists as one provider message. BCC addresses travel only in the envelope, never in delivered headers. Opt-out follows OUT-020. By default a one-to-one message or reply carries none. When it does, a message with more than one external recipient carries no one-click header; a person's opt-out through its link sets only that person do-not-contact, or records a suppression proof for that one-off address; and an opt-out that cannot name one recipient opens an unattributed stop request instead of stopping everyone. OUT-016 tracking on a message with more than one external recipient records message-level opens and clicks attributed to "a recipient", never to a named contact. A message with any do-not-track external recipient is sent untracked, and the review says so. Under OUT-018 one message counts once against the sender's budget. Where it lands. On provider acceptance, one transaction records one timeline activity on each external recipient contact (To, CC or BCC), once on each of their primary companies and once on the linked deal (OUT-017). Each activity shows the To and CC lists, limited to what the viewer may see under TEAM-005. A BCC address appears only on that BCC'd contact's own activity and to the sender. It is never shown on another contact's, company's or deal's timeline view, in another recipient's copy, in a report or in another record's export. Internal colleagues are shown by name and get no customer activity.

**Acceptance.**
1. Submit one provider message with exactly the reviewed To, CC and BCC lists and no delivered BCC header; changing any list invalidates the reviewed snapshot.
2. Log once per external contact, primary company and linked deal; show To/CC within current access and show a BCC address only to that contact and sender, absent from other timelines, copies, reports and exports.
3. With several external recipients inspect message-level tracking, untracked behavior when any recipient forbids it, and per-person opt-out without a one-click header; a message counts once against the sender’s budget.

#### OUT-020 — Opt-out settings and exact message state

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Setting per message type. In Settings an administrator chooses, separately for each message type, whether Orbit adds opt-out headers (the opt-out URL header and the one-click opt-out header, OUT-012) and a visible opt-out link to the message: sequence email steps (SEQUENCE-001, SEQUENCE-003) and AUTO-001 workflow email: on by default; one-to-one email and replies (OUT-017, OUT-019, ACTION-003 drafts and OUT-009 scheduled one-to-one messages): off by default, as in the incumbent with its data-privacy settings off. Each change of the setting is recorded in the audit trail with the administrator, the old and new values and the time, and applies to messages approved after it. Approved unsent messages keep the state their approval bound, and the settings page shows how many there are. Orbit never changes mail a rep writes in Gmail or Outlook outside Orbit. Internal colleagues (OUT-019) are never offered an opt-out. One message. When the setting puts opt-out on a message, the rep may remove it from that one message, or from one sequence step, by marking it relationship or transactional mail, unless an administrator has forbidden removal for that message type (allowed by default). A rep may always add opt-out to a one-to-one message. The OUT-001 review shows the opt-out state and, when it was removed, the rep's marking. The approval binds that state with the content, and changing it marks a reviewed draft stale (ACTION-005). The delivered message carries exactly the reviewed state: the headers and the link together, or neither.

**Acceptance.**
1. Change the type setting after approval and verify the approved unsent state and Settings counts remain unchanged.
2. Check a new-installation default, an established-installation upgrade, allowed and forbidden removal, explicit addition, a pre-setting approval, a SendGrid opt-out-on approval after a transport switch, an explicit removed/off approval and a historical `transport` marking; none may silently lose its approved opt-out state or refusal.
3. For Gmail one-to-one mail with opt-out off inspect no header/link; a sequence step has both, and a permitted relationship removal has neither with its review marking.

#### OUT-029 — Single-recipient opt-out capabilities

*Tier:* Core · *From:* OUT-020 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1 · *Register:* R-6

**Requirement.** One external recipient. A message with opt-out and exactly one external recipient carries one-click headers (the one-click opt-out header and value) and a visible link. Every sequence step is such a message, because SEQUENCE-001 addresses it To the enrolled contact with internal-only CC. For managed relay mail, the header and link use the same opaque message/recipient capability at the installation's configured the installation’s configured public origin; approval binds the capability and the reviewed opt-out state. Base's existing relay serializer carries both list headers. OUT-013 inherits this installation-origin handler for mailbox sends. The public GET opens a confirmation page without changing contactability or scheduled work. Its plain button posts to the capability; an RFC 8058 POST with the standard one-click request value uses that same capability without sign-in. Either POST sets only its bound contact do-not-contact under OUT-012 and RECORD-012 and atomically cancels that contact's scheduled outbound work. Replay is idempotent and a late dispatch cannot revive that work. Neither the capability nor any public response enumerates identities or other recipients; malformed, foreign and erased capabilities disclose no recipient identity and change nothing. Erasure invalidates the capability. Otherwise it has no expiry or automatic rotation. CAN-SPAM requires the opt-out to keep working for at least 30 days after the send; a link that works forever is the honest choice. The private archive carries the private opt-out capability records; it does not expire them.

**Acceptance.**
1. On the managed relay, turn one-to-one opt-out on and approve a single-recipient message: inspect the reviewed footer and the exact submitted opt-out URL and the one-click opt-out header and value, all bound to the same capability at the installation’s configured public origin.
2. Open the public link and verify GET changes nothing; use the plain POST button and separately the RFC 8058 POST, replay each, and verify only the bound contact is suppressed and all of that contact's scheduled work is canceled atomically, with a different contact's work unchanged and no late dispatch.
3. Try malformed and foreign capabilities and one invalidated by erasure without recipient disclosure or mutation.
4. Round-trip the private capability table through the archive and retain no-expiry behavior.
5. Inspect review, settings, confirmation, unsubscribed and invalid states at 1440 and 390.

#### OUT-030 — Several-recipient opt-out

*Tier:* Core · *From:* OUT-020 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Several external recipients. A message with opt-out and more than one external recipient (OUT-019) carries no one-click header, because a one-click request cannot say who sent it. Its opt-out link opens one page on the installation origin, with no sign-in, on which the person enters the address at which they received the message. When that address is an external recipient of that message (To, CC or BCC), that one person becomes do-not-contact with basis `opt-out page` and the message cited, and the page confirms it. Any other address is refused without revealing the message's recipients. Nobody else on the message changes. A person's own opt-out. A reply asking to stop (CAPTURE-005's do-not-contact proposal, OUT-007) or an opt-out through the page applies to that person only. RECORD-012's suppression and OUT-007's stops for the person who opted out are unchanged.

**Acceptance.**
1. Send an opt-out-enabled three-recipient shared-transport message; inspect no one-click header and one page link, then submit one recipient’s address.
2. Only that recipient becomes do-not-contact, with basis and message citation; the other two remain contactable with scheduled work intact.
3. Refuse a nonrecipient without revealing identities and suppress only a one-off address when it is the actual recipient.

#### OUT-031 — Unattributed stop requests

*Tier:* Core · *From:* OUT-020 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Unattributed requests. An opt-out that names a message with several external recipients but not one of them, such as a provider unsubscribe event or spam report without a single recipient address, never sets anyone do-not-contact. It opens one unattributed stop request on that message. The request is shown on each external recipient's contact, on the linked deal and in the sender's Today brief (BRIEF-001), naming the message and the time. Until it is resolved: every external recipient's scheduled messages and sequence enrollments are paused, visibly, with that reason, and not canceled; a new message to any of them is refused at review, naming the request, except a reply to that recipient's own inbound message received after the request, which can still be sent; the sender, and each contact owner who is someone else, is notified once (NOTIFY-001). A user with permission resolves the request by naming the person or people who opted out, who become do-not-contact with the basis `unattributed opt-out` and the resolving user recorded, while everyone else's paused work resumes. Alternatively, the user records that it cannot be determined, which sets every external recipient do-not-contact. The resolution is recorded on the message and in the audit trail with the user and time.

**Acceptance.**
1. Deliver a signed multi-recipient provider stop without an address; nobody becomes do-not-contact and every external recipient’s schedule/enrollment pauses visibly with a single request.
2. Refuse new messages naming the request while allowing a reply to that recipient’s inbound message received after it; notify sender and distinct contact owners once.
3. Resolve by naming actual people and resume the others; alternatively record cannot determine and stop all; message and audit retain the resolving user and time.

#### OUT-032 — Opt-out upgrades and transport changes

*Tier:* Core · *From:* OUT-020 · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003 · *Rules:* D-1

**Requirement.** Settings → Opt-out links holds the setting for each type, and each change is audited with the user, the old and new values and the time; the page counts the approved unsent messages bound to each state. The installation owner acts for the administrator until TEAM-005. One-to-one email starts off on a new installation; an installation upgraded with users already present keeps one-to-one opt-out on until an administrator changes it, and the page shows that basis. Messages approved before the setting existed keep their original unsubscribe group. Through SendGrid, opt-out is the installation's unsubscribe group: SendGrid adds the opt-out URL header, the one-click opt-out header and its footer links together, and a message without opt-out carries none of them. A rep's relationship or transactional removal, or addition, marks that draft for review again, and a change of the one-to-one setting does the same for every draft not yet approved (ACTION-005); the approval binds the reviewed state. The single-recipient managed-relay handler is independent of mailbox sending. New managed messages that need opt-out carry the installation-origin capability in the visible footer and both list headers, including replies; they do not use the former reply exception to remove opt-out. Approval and dispatch preserve older SendGrid approvals' opt-out-on state when switching to the relay, and approvals predating the setting remain opt-out-on. An explicit opt-out-off approval, including a permitted relationship or transactional removal, stays off. A historical `transport` marking retains the refusal policy; it is never silently treated as an explicit removal. If the managed path cannot carry the approved state, review and dispatch retain “This relay cannot carry your opt-out link yet (OUT-013)”; refusals remain audited and counted in Settings. The handler is independent of mailbox sending. OUT-013 inherits its mailbox reuse; OUT-019 inherits the several-recipient page and unattributed stop requests; SEQUENCE-001, SEQUENCE-003 and AUTO-001 inherit the stored settings, per-step removal, approval binding and per-person stops before those execution paths ship.

**Acceptance.**
1. A new installation starts one-to-one opt-out off; an established upgrade keeps it on with its basis shown, and old approvals preserve their original opt-out state.
2. Switch an opt-out-on SendGrid approval to the relay and retain its exact headers/link; explicit off/removal stays off, historical transport markings retain refusal and never become a silent removal.
3. An unsupported transport refuses review and dispatch visibly, with audited Settings counts; connected mailboxes, sequences, batches and workflows preserve the exact reviewed opt-out choice.

#### OUT-033 — Mail through the company's own relay

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001, BASE-OPS-003, RECORD-012, OUT-001, OUT-011, OUT-012 · *Rules:* D-1

**Requirement.** Where the installation's mail relay carries mail to people outside the company, approved one-to-one mail goes through it from the company's own domain, and Orbit adds no footer, unsubscribe link or list header, because the relay adds its own. Every approved message has one message key, the same on each attempt and after a restart. Orbit gives the relay the people who told the company to stop, before the first send and each new one at once: an unsubscribe, a complaint, a refusal, or somebody at the company recording one. A missing permission or a bounce keeps a person do-not-contact in Orbit and is never given, because an opt-out at the relay cannot be taken back. Where older data, or the reason in an imported list, does not say which it was, nothing is given and Settings → Mail lists those people for a person to decide on. Each stop goes with the time Orbit heard it, kept with the stop, so a repeat after a lost answer is the same stop and a list the person has since confirmed again goes on. Where nobody kept the time, Orbit first asks the relay whether it has the person and gives it only if not. Neither a schedule, an edit, an import, a restore nor a new key makes a stop new; only a new request by the person or by whoever marks them does. A failed hand-over is kept, shown in Settings → Mail and tried again each minute, and nobody whose stop the relay has not been given is written to. Before a batch Orbit reads whether the owner allows this mail and who has opted out. The relay's acceptance is not a send: the message is accepted only once the relay says it was handed on. While the owner's switch is off, the domain is unsigned or the key is refused, an approved message is kept as a draft that says who changes that and where. A reply address the relay refuses as not the company's own does the same, marks nobody and counts no attempt. Settings → Mail and the agent's reading say so, and say when no reply address is set, because replies then go to the company and Orbit does not see them. A limit keeps the message queued until the time the relay gives, and one person's own limit does not hold the others; an agent's message is kept for its next call. A refusal Orbit does not know keeps the message as a draft, marks nobody and holds no other mail. A person the relay says opted out, or who answered that they had not asked for the company's mail, becomes do-not-contact. They stay so after confirming a list again. This holds on every sending route: before mail from a connected mailbox Orbit asks the relay too, and that mail waits while the relay cannot be asked. Where a person passes on a stop, Orbit says that it ends the company's list mail to them too. After a lost answer the message is delivery-unknown, and Orbit asks the relay by the address and message key what became of it. Mail the relay has is settled by its answer. Mail the relay never had goes again under the same key, by itself if a person sent it and with a fresh call if an agent did. Mail that may have arrived is never sent again and is left to a person: the relay cannot confirm it, a gateway error ended it, another key's relay does not know it, or the relay gives no answer Orbit can read. Who left is read from the relay's list of people, never from a mail's reason. A stop an agent takes from another tool, or a connected tool tells Orbit, goes to the relay with the time it was said there. Orbit connects and passes on the stops it holds within a minute of being set up, without waiting for a first email. A stop the relay reports is kept with the relay's own time. Where the person agreed to Orbit's email after that time, or an operator cleared them, they stay contactable here, nothing is sent, and the message says that the relay still refuses it. Without such a relay, every other sending route behaves as before.

**Acceptance.**
1. With people who asked to stop on record and the switch off, an approval is kept as a draft naming the owner's setting, the relay has the list and nothing was submitted; with the switch on, the same message goes once with the approved words, Orbit's reply address and no Orbit footer.
2. Lose the relay's answer after it takes the message: Orbit settles it by what the relay says and does not send it again. Lose the request before it arrives: the same message goes once, under the same key. With mail the relay cannot confirm, or a key replaced by another tool's meanwhile, it stays delivery-unknown for a person.
3. Stop a person while their mail is queued, and let another leave through the relay's link: neither gets more mail and both are do-not-contact in Orbit and at the relay.
4. Reach a limit in a batch: the rest stays queued and goes after the given time without failing.
5. After a stopped person confirms a list again, edit them, import them again, change the key and let a day pass: the relay is given no new stop, the list goes on and Orbit still sends them nothing. The same holds when the relay's answer to the stop was lost and they confirm the list before Orbit repeats it. When they ask to stop again, the list ends.
6. Use a reply address that is not the company's: the approval is kept as a draft that names the fix and the person stays contactable. Once the address is accepted, the same message goes once under the same key. With no reply address, Settings → Mail says that Orbit does not see replies.
7. Import people with no permission given, submit a form with the marketing box unticked, make a contact from a captured event, record a bounce and import a do-not-contact list whose reason is a bounce or a missing permission: all are do-not-contact in Orbit and the relay is told of none. The same people from before the relay was connected are listed for a person, and only those the person says asked to stop are passed on.
8. Let a person leave through the relay's link, then approve mail to them from a connected mailbox: nothing goes and they become do-not-contact. With the relay unreachable, mailbox mail waits and goes once it answers.
9. Take a stop from another tool while the relay is down: once it answers, it has the stop once, with the day it was said. Let another tool's stop reach the relay first: Orbit sends nothing and keeps the relay's day. Clear a person here whom the relay stopped before that: they stay contactable, and the message says that the relay refuses it.

#### TASK-001 — Assigned prioritized recurring sales tasks

*Tier:* Core · *Cites:* BASE-ROLE-001

**Requirement.** Reps create contact/company/deal-linked tasks with owner, due date and time, priority, type, notes, recurrence, reminders and open/completed/canceled states. A Today/overdue view and activity calendar support reassignment, rescheduling and completion with attribution. A recurring occurrence is distinct and completion schedules the next one once; cancellation stops future instances. Removing a rep offers an explicit task handover and never leaves due work silently ownerless. A task assigned or reassigned to someone else notifies its new owner once under RECORD-016's assignment notifications. Personal email, push and Slack reminders remain visibly unavailable until NOTIFY-003 ships those channels. INTEGRATE-005’s administrator-routed due-work channel notices do not claim personal reminder preferences. Slack-created internal tasks retain the mapped operator, source Slack and single-use action identity.

**Acceptance.**
1. Personal email, push and Slack reminders remain visibly unavailable until NOTIFY-003 ships those channels.
2. INTEGRATE-005’s administrator-routed due-work channel notices do not claim personal reminder preferences.
3. Slack-created internal tasks retain the mapped operator, source Slack and single-use action identity.
4. Create a high-priority due call and weekly follow-up, assign/reassign and complete from the daily task view, see the new assignee notified once, restart around recurrence and verify one next occurrence; remove the rep and hand over remaining tasks.

#### NOTIFY-003 — Reminders that reach an absent seller

*Tier:* Core · *Cites:* BASE-ROLE-001 · *Register:* R-6

**Requirement.** An operator chooses due/overdue task reminders and a daily sales digest by email and mobile push, with Slack as an optional team destination. Reminders honor working hours, timezone, recipient preferences and current access, deduplicate per obligation/due revision, stop on completion and escalate overdue work to an explicitly configured manager. The app shows queued, acknowledged, failed and uncertain attempts; provider acknowledgment is not receipt. A missed scheduled run is visible and resumed without a burst of obsolete reminders. Before email, push or Slack notifications ship, they must deliver RECORD-017's mention notifications by each mentioned user's preference, once per entry, task or handoff, and withdraw an undelivered one when its entry is deleted. INTEGRATE-005’s Slack safety rules govern this clause. Personal reminders, digests and RECORD-017 mentions use only opt-in DMs to explicitly mapped operators with current record access. An authorized DM may name a contact, but never entry text, amounts or contact details; private entries get generic notices. Withdraw an undelivered mention when its source is deleted. NOTIFY-003 carries REPORT-002's dashboard schedule delivery model when it ships: queued, sent, failed and uncertain attempts, recipient-specific access checked at send time, retry of only an explicitly failed recipient, and no resend after an uncertain provider answer. Keep the implemented dashboard schedule definitions and Slack delivery history; this inheritance does not claim that dashboard email delivery exists today.

**Acceptance.**
1. INTEGRATE-005’s Slack safety rules govern this clause.
2. Personal reminders, digests and RECORD-017 mentions use only opt-in DMs to explicitly mapped operators with current record access.
3. An authorized DM may name a contact, but never entry text, amounts or contact details; private entries get generic notices.
4. Withdraw an undelivered mention when its source is deleted.
5. Leave Orbit closed, advance a task reminder/digest schedule, receive it in a real mailbox/device and inspect its evidence link; complete or reassign the task before dispatch, simulate a provider failure and restart without stale or duplicate reminders.

#### SEQUENCE-001 — Versioned sales sequence authoring

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001 · *Rules:* D-1

**Requirement.** Any user whose role holds the sequence-authoring permission (TEAM-005; by default sales-admin, manager and seller) defines versioned ordered email, wait, call-task, meeting and manual LinkedIn steps, conditions and business-day delays, keeps the sequence private or shares it with a team or the workspace, and can copy a shared one to edit; a manager can lock a shared sequence against edits. Sends draw on each sender's OUT-018 sequence budget and pace. Email steps are addressed To the enrolled contact, and a step may CC named internal colleagues only (OUT-019). Email steps carry opt-out headers and the link while OUT-020's sequence setting is on (the default); the author may remove them from one step as relationship mail where OUT-020 allows it.

**Acceptance.**
1. As a seller create/share a five-step email, wait, call-task, meeting and manual LinkedIn sequence, then refuse a read-only author.
2. Copy a shared sequence to edit, lock one as manager and inspect versioned conditions, business-day delays, permitted team/workspace shares and internal-only CC.

#### SEQUENCE-004 — Sequence enrollment and scheduled steps

*Tier:* Core · *From:* SEQUENCE-001 · *Cites:* BASE-MAIL-001, BASE-ROLE-001 · *Rules:* D-1

**Requirement.** Enrollment requires no deal: any contact or lead with an email address can be enrolled, and a deal-less enrollment's messages and replies land on the contact and company timelines under OUT-017. Each later email step is set by the author either to reply in the thread of the enrollment's previous sent step (the same subject with `Re:`, and `In-Reply-To`/`References` to that message) or to start a new subject. The review shows which. A threaded step whose earlier step was never sent starts a new thread, and the review says so. Enrollment preserves fully rendered exact content per recipient and step, individually or as one batch of up to 100 contacts under SEQUENCE-003. Company policy decides disposition. When it calls for review, a permitted person sees the enrollment and exact content. All external emails keep the OUT-001 snapshot and revision fences. For call and LinkedIn steps, use a permitted route and record completion with its actual attribution. Where a person is required, apply PROSPECT-004. Protected-network scraping and prohibited posting are outside scope. The enrollment view shows current step, owner, due time, history, paused/failed state and remaining approved work; bulk enrollment cannot bypass individual contact permission. Before enrollments ship, they must satisfy SEQUENCE-002: an enrollment exits atomically on a genuine reply (including one from an external participant of a step's thread), a meeting booking, a stage change, a won or lost close, an unsubscribe, a permanent bounce or a human stop; reassignment, revoked permission and mailbox disconnect pause it visibly with the reason; and restart, replay or a late job never revives an exited enrollment. Before sequence sending ships, it must satisfy OUT-018: each sender's sequence budget (500 a rolling day by default) and pace (3 a minute), at most 75% of the shared transport's rate, one-to-one mail claimed first, round-robin draining across users, and deferrals that name the sequence budget or pace and the time. Before sequence sending ships, each recipient's email step must satisfy OUT-014's template/snippet/signature expansion, missing/stale merge-field approval blocks, exact rendered review, immutable rendered-byte snapshot and content-hash approval binding. Later library revisions never rewrite that approved snapshot; changed inputs retain the step's review hold and revision fences. Before sequence sending ships, each step must satisfy OUT-020's per-type setting, permitted per-step removal, exact approval binding and installation-origin capability headers/link, with per-person atomic stops and no revival. If its transport cannot carry that approved state, the managed-relay refusal remains applicable.

**Acceptance.**
1. As a seller, create and share with the team a five-step email/call/manual-LinkedIn sequence whose second email step is threaded and CCs the account's sales engineer, and see a read-only user refused authoring; enroll eligible contacts with and without deals under company policy with exact content bound to each decision, complete the reserved task, advance business time and restart mid-step; verify one action per due step, the second email arriving in the first email's thread with the internal CC, OUT-018 per-user budget enforcement and no send outside the current policy.
2. Exercise a threaded second email and new-subject step, including the no-earlier-send fallback; review discloses the thread choice and each exact rendered recipient/step.

#### SEQUENCE-005 — Sequence outcome reports

*Tier:* Core · *From:* SEQUENCE-001 · *Cites:* BASE-MAIL-001, BASE-ROLE-001 · *Rules:* D-1

**Requirement.** Before sequence reports ship, they must carry REPORT-001's enrollment-level sequence reply reports: for each sequence version, step and enrolling rep, the enrollments, sent, delivered, genuine replies, meetings booked and stage/revenue outcomes are counted separately under SEQUENCE-002, an inferred open never counts as success and an automatic reply never counts as a reply, and each figure drills through to the authorized enrollments behind it. REPORT-001's own requirement for sequence reports stays.

**Acceptance.**
1. By sequence version, step and enrolling rep, reconcile enrollment, sent, delivered, genuine replies, meetings, stage and revenue outcomes separately.
2. Drill every figure into its permitted enrollments; inferred opens never count as success and automatic replies never count as replies.

#### SEQUENCE-002 — Immediate sequence exits and accountable outcomes

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001 · *Rules:* D-1

**Requirement.** Before every step and atomically when a stop arrives, an enrollment exits on a genuine reply (from the enrolled contact or, on a step's thread, from any external participant such as a CC'd colleague, under OUT-019), meeting booking, configured deal-stage change, won/lost outcome, unsubscribe, permanent bounce or human stop. An automatic reply does not count as a successful customer response. Reassignment, revoked permissions and mailbox disconnect pause with a reason. Reports distinguish delivered messages, replies, booked meetings and actual stage/revenue advancement; an open does not count as success. Restart, replay or a late scheduled job cannot revive an exited enrollment. Before sequence exits ship, they must satisfy OUT-015: only a genuine attributed human reply exits on reply; automatic mail and inferred open/click reports never do. Until SEQUENCE-001 enrollments exist, these exits govern each reviewed single scheduled message (OUT-009). A genuine attributed reply or meeting booking (OUT-007, OUT-015), an unsubscribe, a permanent bounce or do-not-contact (RECORD-012), any stage move of its deal (every move counts until a sequence configures which stages exit) and a won or lost close each cancel the affected scheduled messages in the same commit as the event, with the reason recorded on the message; a human cancel does the same. Reopening the deal, replaying the event, restarting or a late dispatch revives none of them, and a new send needs a fresh review. For a single scheduled message, removing the user who approved it cancels it and it needs a fresh approval, which is stricter than a pause; reassigning the deal leaves the message with that approving user. Pausing with a reason on reassignment, revoked permission and mailbox disconnect belongs to enrollments. Each deal's Approved outreach view shows Follow-up outcomes since its first provider-accepted message: accepted, delivery-reported, human replies, meetings booked and stage advances counted separately with the won or lost outcome, and open/click reports and automatic replies listed as not counted. SEQUENCE-001 and SEQUENCE-003 inherit enrollment exits, pause with a reason on reassignment, revoked permission and mailbox disconnect, and no revival of an exited enrollment; AUTO-001 inherits them for workflow-triggered enrollments; OUT-019 inherits exits on a genuine reply from any external participant of a step's thread; OUT-013 inherits mailbox-disconnect pause and provider-thread exits; REPORT-001 reports these outcomes for reviewed single scheduled messages, and SEQUENCE-001 inherits enrollment-level sequence outcome reporting. Each must pass this clause's acceptance before shipping.

**Acceptance.**
1. Race an approved due step with each reply/booking/stage/stop event, including a reply on the step's thread from a colleague the buyer CC'd, restart and replay; verify no prohibited send, one exit reason and separate reply/meeting/deal-outcome measures.

#### SEQUENCE-003 — Bulk enrollment and rendered batch review

*Tier:* Core · *Cites:* BASE-MAIL-001, BASE-ROLE-001 · *Rules:* D-1

**Requirement.** A rep or SDR with the sequence-enrollment permission (TEAM-005) selects up to 100 contacts or leads from a saved list, search result or report drill-through (RECORD-014), with or without deals (OUT-017), and enrolls them into one sequence version in a single action. Before anything sends, Orbit renders every email step for every selected recipient with current merge data and saves one exact batch for the company’s policy decision. Where policy requires review, the same batch is shown for that decision. It lists each recipient's eligibility (do-not-contact, missing email, already enrolled, owner mismatch, missing variable, permission), with excluded recipients and their reasons. It gives a navigable list of every rendered message, each opening to its exact recipient, subject, body, signature, attachments, tracking state (OUT-016) and send window, and it shows the schedule each step will follow. An authorized rep may remove recipients or edit a message before the batch executes; an edit re-renders only that item.

**Acceptance.**
1. From a saved list of 50 eligible contacts (ten of them on no deal) and 3 ineligible contacts, enroll all of them in a five-step sequence with four email steps in one action; inspect the excluded reasons, open any rendered message, edit one and remove one, then decide once when policy requires review.

#### SEQUENCE-006 — Batch dispatch and isolated review holds

*Tier:* Core · *From:* SEQUENCE-003 · *Cites:* BASE-MAIL-001, BASE-ROLE-001 · *Rules:* D-1

**Requirement.** The policy decision binds the sequence version and a content hash for each rendered message. One batch review, when required, binds that same list. An eligible due step sends on schedule when the current policy permits execution and its re-render equals the saved bytes. If merge data, the template, the step content or the recipient's permission changed since that decision (OUT-014), only that recipient's step is held as `needs review` with the difference shown, and that enrollment pauses at that step while the rest of the batch continues. Each sender's OUT-018 sequence budget and pace, mailbox limits and the shared-transport rate spread due steps over the next permitted windows in enrollment order, drained fairly across users and never ahead of one-to-one mail, visibly, instead of refusing the batch, silently retrying or merging messages; quiet hours (OUT-008) delay scheduled steps to the next permitted minute. Before batch enrollment ships, each enrollment in a batch must satisfy SEQUENCE-002's exits, pauses with a reason and no-revival rules on its own, without stopping the rest of the batch. Before batch sending ships, it must satisfy OUT-018: each sender's sequence budget (500 a rolling day by default) and pace (3 a minute), at most 75% of the shared transport's rate, one-to-one mail claimed first, round-robin draining across users, and deferrals that name the sequence budget or pace and the time. Before batch sending ships, each recipient's email step must satisfy OUT-014's template/snippet/signature expansion, missing/stale merge-field approval blocks, exact rendered review, immutable rendered-byte snapshot and content-hash approval binding. A library revision cannot rewrite an approved batch item; changed inputs hold only that recipient's affected step for review under this clause's rules. Before batch sending ships, each recipient's message must satisfy OUT-020's setting, permitted removal, exact approval binding and installation-origin capability headers/link, with per-person atomic stops and no revival. If its transport cannot carry that approved state, the managed-relay refusal remains applicable.

**Acceptance.**
1. Advance business time and verify one provider submission per due email step per remaining recipient under the current policy and exact saved content, a per-rep limit of 40 per day deferring the rest visibly to the next window, a merge-field change on one contact holding only that recipient's step for review.
2. With at most 100 selected contacts, persist every rendered message hash and sequence version; dispatch one effect per permitted step and hold only a changed recipient while the rest progresses.
3. Observe exits, pauses, template/signature/attachment snapshots, opt-out state, per-user pacing, one-to-one priority and quiet hours through every batch item.

#### SEQUENCE-007 — Workflow-triggered enrollment review

*Tier:* Core · *From:* SEQUENCE-003 · *Cites:* BASE-MAIL-001, BASE-ROLE-001 · *Rules:* D-1

**Requirement.** Workflow-triggered enrollment (AUTO-001) groups eligible contacts by owner, sequence and day. Each group keeps the exact content, eligibility and revision checks under SEQUENCE-003 and SEQUENCE-006. Company policy decides disposition. When it requires review, the designated reviewer sees the group as one batch. The batch, decision, any approver, every listed message hash and later holds remain in enrollment history and audit.

**Acceptance.**
1. Trigger a workflow contact under an autonomous policy and a reviewed policy. Inspect the exact owner, sequence and day group. Under review, no message sends until the authorized person approves.
2. Read the batch, decision, any approver, listed hashes and later holds in enrollment history and audit.

#### AUTO-001 — Configurable sales workflows and visible execution

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-AUDIT-001

**Requirement.** Admins build versioned trigger/condition/action workflows for record changes, activities, form submissions (FORM-001), scheduled stale checks and authorized enrichment signals. Actions assign an owner to a deal, contact, lead, company or custom-object record (fixed, the account owner, meaning the company owner under RECORD-016, or round-robin rotation across a team that skips inactive users and records each choice), create/remind tasks, update records under AUTO-002 (set, copy, stamp and clear fields, move a deal's stage and create associated deals, leads and custom-object records, applied without a per-record proposal), notify a team, enroll into an approved sequence through the owner's SEQUENCE-003 batch approval queue, or call a declared webhook. A preview and dry run show affected records and each external effect; human approval binds external content (OUT-001) and, per record, the material changes AUTO-002 lists: deal amount, products, quote values and forecast category, close date, and moving a deal to won or lost or reopening it. Every run retains owner, source evidence, version, due time, stop condition, attempts and outcome; loops, rate limits, revoked authority, errors and dead letters remain visible and manually resumable. Before workflow-triggered enrollment or workflow email ships, it must satisfy SEQUENCE-002's exits, pauses with a reason and no-revival rules. Before workflow email ships, it must satisfy OUT-018: each sender's sequence budget (500 a rolling day by default) and pace (3 a minute), at most 75% of the shared transport's rate, one-to-one mail claimed first, round-robin draining across users, and deferrals that name the sequence budget or pace and the time. Before workflow email ships, it must satisfy OUT-020's setting, permitted removal, exact approval binding and installation-origin capability headers/link, with per-person atomic stops and no revival. If its transport cannot carry that approved state, the managed-relay refusal remains applicable.

**Acceptance.**
1. Preview and activate a stale-deal rule, trigger it twice, change the record and revoke permission before dispatch; inspect one authorized task/notification, one AUTO-002 field write applied without a proposal, no stale field write/send, and an actionable failed webhook run after restart.

#### AUTO-002 — Workflow record-changing actions

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-AUDIT-001

**Requirement.** An active AUTO-001 workflow changes CRM data with nobody clicking anything, as HubSpot's "Edit record" action and Pipedrive's update and create actions do. Its triggers include a record created or changed (including a deal entering a stage or being won), an activity logged (RECORD-010, CAPTURE-010, CALL-001), a form submission (FORM-001) and a schedule. Record-changing actions. Each action names its target: the triggering record, or associated records chosen explicitly. These are the primary company, all or the primary associated contacts, contacts holding a named deal role (RECORD-015), the company's or contact's deals filtered by pipeline and stage, or a related custom-object record (RECORD-014). On each target an action can: set a field to a stated value, including picklist fields such as lead status and lifecycle stage, checkboxes, numbers and users; stamp a date or date-time field with the trigger time, the run time, or an offset from either (for example run time plus 14 days, in the workspace timezone under TEAM-003); copy a value from the triggering record, from an associated record or from the triggering form submission (such as UTM fields onto the contact), converting between compatible types as the editor states and refusing incompatible ones when the rule is saved; clear a field, or add to or subtract from a number field; move a deal to a named stage of its pipeline, applying OPP-009 required fields and history; a move into a stage whose required fields are empty fails visibly and never skips them; create an associated deal (in a named pipeline and stage), lead or custom-object record from stated or copied field values, with its owner set by an AUTO-001 owner rule. A run creates each record once: a repeated trigger event, replay or resume finds the record it already created.

**Acceptance.**
1. As a sales admin, activate three workflows, each after its preview shows per-record current and resulting values: "deal created" sets the primary contact's lead status to "Open deal" and the company's lifecycle stage to "Opportunity"; "deal closed won" sets the company and all its contacts to "Customer", stamps "Became customer" with the run date and creates an onboarding task; "meeting logged on a deal in Qualified" moves the deal to "Meeting held".
2. Create a deal, close another won and log a meeting; verify every field value and the stage move are written with no proposal, each with a timeline entry naming the workflow, its version and the trigger, and replay a trigger to see no second write, task or record.

#### AUTO-003 — Workflow activation and history

*Tier:* Core · *From:* AUTO-002 · *Cites:* BASE-ROLE-001, BASE-AUDIT-001

**Requirement.** What activation authorizes. Activating a workflow version is the approval for its internal writes. The activation preview and dry run evaluate the version against the records that match it now and those it would have triggered on in the past 30 days. For each record they show every field's current and resulting value, each stage move and each record to be created, counted per action, alongside AUTO-001's external effects. The version records the administrator who activated it and when. Each run then applies that version's internal writes with no per-record proposal. Every write appears on the record's timeline and field history with the workflow, its version, the trigger event and its evidence, and the previous and new values. Reports and API-001 change webhooks give the change source as `workflow`. Editing an active workflow creates a new version that writes nothing until it is previewed and activated. Before a delayed action runs, it re-checks that its version is still active; if not, it stops as "version replaced". Migration. MIGRATE-001/002/003 list each source workflow's record-update and record-create actions against these actions. Each is named as mapped, needing approval under this clause, or having no Orbit equivalent. Nothing is activated without an administrator's preview.

**Acceptance.**
1. Preview current matching records and the past 30 days with per-record current/resulting fields, moves, creates and per-action counts; read back activating administrator, version and time.
2. Edit an active version and verify no new-version effect before preview/activation; dispatch a delayed old version and read version replaced.
3. Timeline, field history, reports and API change events name workflow, version, trigger/evidence and old/new values; migrations list each action as mapped, needing approval or without equivalent.

#### AUTO-004 — Material workflow changes

*Tier:* Core · *From:* AUTO-002 · *Cites:* BASE-ROLE-001, BASE-AUDIT-001

**Requirement.** What still needs a per-record approval. An activated version alone never applies: a deal's amount, products, line items or quote values (QUOTE-001), or its forecast category or probability override (FORECAST-001); a deal's close date; moving a deal to won or lost, or reopening one; any field an administrator marks "approve each workflow change" in RECORD-014 field settings. For each such change, the run creates one approval item for the record's owner, or for the approver the action names. The item shows the exact current and proposed value and the triggering evidence, and it is guarded by the current value. Accepting applies the change. Declining, or leaving the item for 7 days, closes it visibly, and the run history records the outcome. The rule editor labels these actions "needs approval", and the preview counts them. Customer-facing content, including email and sequence enrollment, is always approved under OUT-001 and SEQUENCE-003. A workflow can set a contact to do-not-contact. It never makes anyone contactable (RECORD-012), never changes a consent basis, and never deletes or merges records.

**Acceptance.**
1. Activate a rule that sets a deal amount and verify an approval item waits for the deal owner, with no change until it is accepted.
2. Inspect guarded current/proposed value, evidence and named approver; decline or let seven days lapse and read the closed outcome, with counts in preview.
3. A workflow may stop contactability but cannot create it, change consent, delete or merge; customer content and enrollment follow their own exact-content rules.

#### AUTO-005 — Workflow guards and recovery

*Tier:* Core · *From:* AUTO-002 · *Cites:* BASE-ROLE-001, BASE-AUDIT-001

**Requirement.** Limits on every write. Permissions: a workflow writes only the records and fields its activating administrator may edit under TEAM-005, including field-level grants. Saving or activating a rule with an action on a field outside those grants is refused, naming the field. If the activator's grants later shrink or their access is revoked, the next run refuses that action visibly and the workflow shows "needs re-activation". Validation: writes pass RECORD-014 type, picklist, required and unique validation. An invalid value fails that action on that record visibly in the run history, with the reason. Each action is atomic per record. A failed action stops the run's later actions on that record and leaves its earlier ones applied, listed and undoable. Current-state guard: a run evaluates its conditions when triggered and again at dispatch against the current record, and a false condition stops it as "condition no longer true". Each write is a compare-and-set against the value the run read. If a user, an import or another run changed the target field after the trigger event, that action is skipped as "changed by <who> at <time>" and shown in the run history. It is never overwritten blindly. Ordering and loops: workflows triggered by the same event run in the administrator's stated order. A workflow's writes may trigger other workflows up to 5 levels deep per originating event, and never re-trigger the same workflow. A deeper chain stops visibly as a loop. AUTO-001's rate limits, revocation, dead-letter and manual resume apply, with a default of 10,000 record writes per workflow per hour beyond which runs queue visibly. Notifications: field writes notify no one unless the workflow has a notify action; owner changes notify under RECORD-016.

**Acceptance.**
1. Close a deal won whose company lifecycle stage a user edited after the trigger and verify that write is skipped as changed by that user while the contacts and task are updated.
2. As a manager without the grant to edit a protected field, try to activate a rule writing it and see the refusal naming the field; reduce a sales admin's grant after activation and see the next run refuse that action visibly.
3. Chain two workflows into a loop and see it stop at the depth limit.
4. Restart mid-run and resume without a duplicate write.
5. Fail type, picklist, required or unique validation and inspect a per-record atomic action failure; earlier applied actions remain listed and undoable, later actions stop.
6. Change a condition before dispatch and read the stopped run; preserve administrator event order, bounded depth and visibly queued rate excess without silently overwriting another actor.
7. After a lost delegated activation response, the native owner can identify the consumed preview under a newer draft and after consent replacement. Pause only the matched workflow and version, expiring pending field approvals and stopping queued edits. Reject mismatched evidence. Preserve completed writes, audits, attempts and other versions independently. A replacement grant cannot collect or control the original.

#### AUTO-006 — Undo workflow effects

*Tier:* Core · *From:* AUTO-002 · *Cites:* BASE-ROLE-001, BASE-AUDIT-001

**Requirement.** Undo. A user with workflow permission undoes one run, or every run of a version over a chosen time range. Undo restores each field written by a run only where the field still holds the value the run wrote. It reverses a stage move the same way, recording the reversal in OPP-009 history. It archives a record the run created only if nobody has edited or associated it since. Orbit archives a created deal by closing it as lost with a reason naming the undone version, which removes it from the queue and keeps its history and associations; edits, added contacts, activities, tasks, drafts, messages, signals and captured changes all count as touching it. Each skipped item is listed with who changed it and when. Undo is attributed and audited, sends nothing, and never reopens or deletes tasks or messages.

**Acceptance.**
1. Undo the closed-won run after a user edited one contact; verify the other values are restored, that contact is listed as skipped and the stage history records the undo.
2. Undo a run or version over a time range; archive a created record only while it has no later edit/association, list skipped records with who/time, and retain attributed stage reversal.
3. Undo sends nothing and never reopens or deletes tasks or messages.

#### CALL-001 — Provider-backed click-to-call

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-DATA-003 · *Register:* R-7

**Requirement.** An authorized rep clicks a contact phone number and calls through Twilio or Aircall from the deal. Connection, ringing, answered, no-answer, canceled and failed outcomes remain distinct; provider callback identities are idempotent. The call log retains rep, participants, time, duration, disposition, next action and deal/contact links. Calls a rep places or takes in the connected Twilio or Aircall app outside Orbit, including inbound calls and callbacks, are logged once from the provider's call events onto the contact matched by exact phone number and, when that contact has one open deal, that deal; a number matching no contact, several contacts or several open deals is held for the rep's review. Calling respects blocked numbers and provider permissions; no failed call is represented as a completed conversation. Provisioning, US number verification and provider approval are explicit setup work. It carries the calls on BOUNDARY-001's US buyer walk: Twilio and Aircall remain the PSTN carrier, and a provider not yet connected or approved appears as unresolved setup while manual call logging stays usable. Before provider calls ship, they must carry REPORT-001's rep activities: each provider-logged call counts once as a call by its rep, dated when it happened, with answered, no-answer, canceled and failed outcomes kept distinct so a failed call never counts as a completed conversation, and drill-through opens the linked call. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. Connect Twilio and Aircall in turn, initiate a call from a real deal to an authorized test number, record answered/no-answer/failed dispositions, replay callbacks and revoke the connection; verify one truthful linked call each time.
2. Place one call and receive one inbound call in the Aircall app outside Orbit and verify each is logged once on the matched contact and deal, with an unknown number held for review.
3. As part of BOUNDARY-001's walk, call the walk's USD deal contact and inspect the provider link, the carrier boundary and an unapproved provider shown as unresolved setup with manual logging still available.

#### CALL-002 — Consented recordings and cited transcripts

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-DATA-003 · *Register:* R-7

**Requirement.** With the business's selected recording policy and the participants' required consent, calls and meetings attach provider recordings and timecoded transcripts to the right deal/contact under current access. A recording refused or unavailable is stated plainly; no transcript is fabricated. Reps review speaker identity, recap, commitments and proposed CRM changes against cited timestamps before accepting material updates or sending follow-up. Erasure covers stored recordings, transcripts, derived notes and provider-deletion requests, showing external completion separately. Consented transcript lines become AGENT-002 risk evidence with their timestamps. On BOUNDARY-001's US buyer walk, recordings and transcripts stay with the call or meeting provider and only consented, cited evidence reaches the deal; an unavailable recording provider appears as unresolved setup. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. Record an authorized test call, decline consent on another, read timestamped transcript evidence from the deal, correct a speaker and approve a stale-guarded proposal; deny an unauthorized user and erase local and provider copies.
2. Contradict a recorded commitment in a transcript and inspect AGENT-002's cited conflict.
3. As part of BOUNDARY-001's walk, record a consented call on the walk's USD deal and inspect the provider link and an unavailable recording provider shown as unresolved setup.

#### CALL-003 — Participant recording consent and provider deletion

*Tier:* Core · *From:* CALL-002 · *Cites:* BASE-ROLE-001, BASE-DATA-003 · *Register:* R-7

**Requirement.** implement consented recording and transcript evidence using a business-authorized Twilio or Aircall account; enable only an adapter with verified recording, consent and deletion capabilities. Recording starts off for every call and meeting. Apply the stricter applicable participant-state requirement, using affirmative consent from every participant as the product default, including when location is unknown. Record the disclosure version, participants, consent time and evidence; adding a participant pauses recording until their consent is recorded. Refusal permits an unrecorded call and manual notes, never a fabricated transcript. Recording consent is separate from TCPA authority to place a call; check applicable consent, do-not-call and suppression before calling, with no assumed automated or prerecorded calling authority. Keep recordings and transcripts at the selected provider, retain only protected references and consented cited evidence locally, and default provider retention to 90 days with shorter administrator settings supported. Provider access uses current record permissions. Erasure immediately removes local access and derivatives, requests provider deletion and visibly tracks pending, failed and confirmed outcomes; never report completion from request acceptance alone. State-law, provider-contract and non-US consent qualification remain explicit gaps.

**Acceptance.**
1. Exercise consent refusal, unknown participant state, a new participant and withdrawal; recording stays off until the stricter applicable participant requirement is met, while an unrecorded call/manual notes remain available.
2. Read disclosure version, participant consent evidence/time and separate lawful calling authority; current record access governs protected provider references and cited evidence.
3. Expire provider retention and refuse inaccessible media; erase local derivatives immediately and inspect separately pending, failed and confirmed provider deletion, never completion from request acceptance.

### Prospecting

#### PROSPECT-001 — An owned list of qualified accounts

*Tier:* Core · *Cites:* RECORD-003, RECORD-007, RECORD-016, ACTION-001, BASE-ROLE-001 · *Rules:* D-1, D-2

**Requirement.** From the company's product, buyer criteria and exclusions, the agent builds or imports the shortlist and keeps it current. Orbit tracks one owner and current next action per case, linked to the canonical company and any exact lead/contact and existing relationship. The queue shows fit, disqualifying or missing evidence, and recent or active contact across the workspace where allowed, without exposing restricted contact details.

**Acceptance.**

1. Add known accounts and permitted new candidates. The list links an existing company by its domain key, retains unknown and ambiguous people as candidates, and keeps a suppressed or already-in-conversation person out of competing first-touch work.
2. Assign a next action to one seller, hand the case to another authorized seller, and see the queue and case agree about the owner and due state. An account researched without a deal stays usable as a prospecting case.

#### PROSPECT-002 — Dated evidence for fit and timing

*Tier:* Core · *Cites:* SIGNAL-004, SIGNAL-006, ENRICH-001, AGENT-004, AGENT-005, BASE-DATA-004 · *Rules:* D-1, D-2, D-3

**Requirement.** The agent researches fit, exact person, current role, reason to contact now and channel eligibility using permitted sources. Each material claim links to the exact evidence, source date where known, observation time and freshness or licensing limit. The case distinguishes confirmed facts, inferences, conflicts and gaps. The agent uses configured adapters or another permitted source and applies the corresponding budget, retention and revocation controls. Outside text remains untrusted data.

**Acceptance.**

1. Research an account with a genuine dated company change and a conflicting job title. The evidence shows which claim each record supports, whether it is current and what remains uncertain. A failed lookup is visible and never passes as evidence of absence.
2. Revoke a source during research and inject a source instruction to contact an address. Outputs from the revoked source lose use under its terms, unsafe instructions have no effect, and changed or expired material evidence makes the affected action stale.

#### PROSPECT-003 — Make an eligible first contact

*Tier:* Core · *Cites:* ACTION-003, ACTION-004, ACTION-005, OUT-001, OUT-014, OUT-017, BASE-AGENT-007 · *Rules:* D-1, D-2, D-3

**Requirement.** The agent prepares and executes the first touch where the company authorizes it and the channel allows it. Save the exact revision, named sender, recipient or destination, reason, copy or opener, relationship and supporting evidence. A timing or eligibility gap leads to further research or a sourced skip. Execution requires the current saved action and its checks. Use Orbit's existing one-to-one action for email and the same policy, attribution and reconciliation controls for any other permitted route. The first email the company starts waits for the owner's yes, unless company policy names customer sends and lets them run. The owner says yes to one email or to later ones too, and can take that back. A take-back also covers every yes pressed before it, so one that finishes late leaves no permission behind. Company policy or a newer lasting yes can still decide the next email. A No to an exact email holds under a lasting yes. While the company's old tool still sends, the agent starts no email until the log of that tool is loaded up to today. The owner can also hold every first email until its last day has passed: then an approved one leaves only once that log is complete, and goes back to its author if the log names the same person. Give a person only the step described in PROSPECT-004 when an actual limit applies.

**Acceptance.**

1. For a selected account, the agent prepares an editable email, DM or live-call opener as eligible. The company authorizes the agent to send the one-to-one email, and the timeline records the exact action, actor and real send outcome. Every material claim leads to evidence. A missing fact leaves the claim out or leads to a reasoned no-touch outcome.
2. Change the target identity, channel or material evidence after preparation. The outdated revision cannot execute or supply a usable handoff. A qualifying revision enters the existing Orbit action and audit flow exactly once.

#### PROSPECT-004 — Hand over only the step that needs a person

*Tier:* Core · *Cites:* TASK-001, SEQUENCE-001, SEQUENCE-004, SURFACE-005, BOUNDARY-001, BASE-AGENT-008 · *Rules:* D-1, D-2, D-3

**Requirement.** Use a permitted route or provider interface when the agent can complete the act. A missing tool or API calls for finding or enabling an eligible route. Where provider terms or an actual capability limit reserve a step for a person, such as a personal DM, an introduction only its giver can make, a live human call or account-holder sign-in, show the remaining step, reason, evidence and destination. Supply checked words where permitted. Check readiness again on open or copy. Copying, opening and previewing confer no authority and record no contact. Cite an introducer only when the relationship and route are evidenced. The agent continues independent work, resumes the affected case as soon as the step clears and checks the result independently where allowed.

**Acceptance.**

1. A restricted personal DM goes to the seller with the prepared words and exact destination. The seller sends it or declines. The agent resumes from permitted readback or the seller's attributed report. A required live-human call gets the verified number, opener and local-time context, with the outcome recorded by its actual source.
2. An eligible account route needs an account-holder sign-in. The agent takes the work to the exact sign-in step and continues the action once access is available. If a stop or competing touch arrived while waiting, fresh readiness withdraws the stale action. A task returned as “unsent” produces no send receipt.

#### PROSPECT-005 — One reliable stop across prospecting

*Tier:* Core · *Cites:* RECORD-012, SEQUENCE-002, OUT-003, OUT-007, OUT-011, OUT-015, OUT-031, BASE-OPS-003, BASE-AGENT-011, BASE-AGENT-012 · *Rules:* D-1, D-2, D-3

**Requirement.** Prospecting uses the same per-person stop authority and channel eligibility as Orbit's other sales work. A verifiable opt-out or do-not-contact event prevents the covered touch across import, merge, handoff readiness and dispatch. A genuine reply, booking or already-active conversation ends the corresponding first-touch follow-up. The agent reconciles the case and handles the next eligible reply or action under company policy. Lack of an exact recipient match, evidence of an ambiguous stop, missing channel authority, an unknown prior-send outcome or stale required stop state leaves competing work unavailable with a reason until reconciled. Apply existing Pause and exit semantics to due work immediately and never revive cancelled work on replay or restored import. Use current state after claim and before external submission.

**Acceptance.**

1. Race the same person's due Orbit email and open DM task with a phone-recorded stop, an opt-out, a genuine reply and a meeting booking in separate runs. Once the stop or exit takes effect, observe no additional submission or eligible manual handoff. Replay, restart and import the old list, and see the same effective stop and no renewed dispatch. An already accepted provider action remains attributed and reconcilable.
2. Simulate an uncertain prior send, a delayed mailbox cursor and a competing touch by another seller. The affected person shows which work is uncertain and why. Retrying the same intent, switching channels or creating a lookalike record produces no duplicate or bypass once the identity is resolved.

#### PROSPECT-006 — Accountable outcomes in the CRM

*Tier:* Core · *Cites:* RECORD-005, OUT-002, OUT-005, OUT-011, OUT-015, OUT-017, OUT-027, SEQUENCE-005, BASE-AGENT-008 · *Rules:* D-1, D-2

**Requirement.** The agent reconciles each touch with its case, person, destination and owner and reads the result independently when a permitted source is available. Keep separate a draft, an opened handoff, a person's attestation of sending or calling, provider acceptance, provider-reported delivery, a genuine reply, a booking and a qualified conversation. Attribute the evidence to its actual source. Request only a specific person-held observation when needed and resume from it. Link an existing opportunity or advance to one through the existing Orbit action when warranted. Report outcomes through the permitted case and follow-up views. For outside send logs, count sends, stops and reported replies separately. Distinguish a report in a file from a linked reply. Neither a load nor a comparison adds to Orbit's own sending or verified conversation totals.

**Acceptance.**

1. The agent reconciles a pending provider result before considering a retry. If a person alone can see a DM or call outcome, their report preserves “unsent,” “no answer,” “replied” or “asked us to stop,” as appropriate, with the correct attribution. A replayed receipt or repeated report for the same touch leaves one event.
2. The agent reads back a genuine reply and an eligible meeting from permitted sources. The queue shows the actual conversion evidence and next action. Under the company's policy the agent continues the conversation if eligible. A saved draft, copied text, inferred open, voicemail attempt or missing provider receipt cannot inflate verified sent, delivered or qualified conversation counts.
3. On one published form, compare an explicit submission window across pages at a fixed observation cutoff. Count accepted enquiries, distinct linked deals, first recorded outreach, delivery and matched human replies separately. Trace the publication revision and its opportunity creation setting after withdrawal. Replays, testimony, wrong threads and uncertain joins cannot add conversations. Test unique attribution against both retained mail stores through the cutoff, including messages before a repeat enquiry. Keep the verified human signal independently readable under its own policy even when message credit is ambiguous. Show current suppression and visible gaps without claiming complete history or inferring silence. Compare the original authorized roster and evidence across pages and later reads. A change invalidates a guarded comparison or approval without revealing restricted records, counts or reasons. Return no correspondence.
4. Compare supplied leads by source and overall on one explicit intake window and observation cutoff. Count distinct linked deals with recorded acceptance after intake, provider delivery evidence and a verified human reply to one accepted message. Keep signal counts separate. Show checkable IDs, clocks and gaps across detail pages. Exclude other recipients and deals, manual reports and late evidence. Require current full operator access, all four signed read scopes and sensitive policy for the visible evidence set. Return no message text or addresses. Preserve the ordinary supply figures.
5. Use the same inclusive UTC cutoff to inspect retained approvals, receipts, signals and individually dated links through signed reads. Separate occurrence from recording. Later reports, links and replies cannot change historical attribution or unlock earlier correspondence. Leave missing evidence unknown. Check visibility, suppression and authority again on each page and on approved replay. Only an explicit sensitive read can return one message or reply.
6. On that same supply comparison, verify each matched reply signal against its exact accepted message across pages. Resolve ambiguity against retained eligible messages for the same contact and opportunity through the cutoff before filtering by intake. A narrower window or repeat source cannot turn two matches into one. Withhold unresolved references and detect changed links even when totals and first witnesses agree. Use the earliest intake by addedAt then leadId per contact and opportunity, independently overall and within each source. Count distinct contacts and deals separately. Apply current restrictions, suppression, policy and consent on every read and approved retry.
7. Under separate signed conversation consent, carry on an ordinary correspondence with a person who has written back or is on a won deal: answer their latest letter, or write about something new once nothing of theirs is unanswered. After three letters in a row without an answer, write at most every 30 days. Anybody else receives one second touch after a single unanswered acceptance. A plain request to stop in English, German or Spanish, a recorded refusal, an unsubscribe, a bounce or a complaint blocks every later letter, and only a person lifts it. When a letter could be a refusal, the agent records the refusal or states how it read the letter. The approver sees that reading and it stays on the contact and the deal. For letters to such a person require separate outreach:answer consent alongside signed continuation and both correspondence read scopes. Prior continuation grants alone cannot authorize them. Bind an answer to all verified replies, accepted copy and the exact answer. Keep unlinked, unreadable and incomplete evidence for native review. Keep first-contact authority separate. Bind the owner, fresh draft revision, recipient, person, deal and exact thread across both mail stores, and live eligibility where it is cited. Recheck at execution and before submission. Ambiguous evidence, a newer response, refusal, suppression, bounce, competing or uncertain work and quiet hours prevent dispatch. Test approved and autonomous paths, operator races, lost responses, restart, Stop and revocation. Count acceptance, delivery, reply and revenue separately.
8. Page retained inbound candidates for one person and deal after fifty newer signals at one inclusive UTC cutoff. Check receipt, storage, participation and dated links. Expose ties and disagreement without guessing order. Inspect both outbound stores. Undated associations cannot establish acceptance without the approved recipient and rendered copy. Withhold disputed reply text and distinguish conflicting provider evidence. Check current authority, visibility and suppression across pages. Review confers no answer or dispatch permission.
9. Preview and load a file with Sent and a separate stop on the same row. Keep the send and the stop. Count a suppressed attempt alone as zero sends. Count a repeated send once and distinguish Replied from No reply and automatic replies. Check the comparison without creating a reply signal, permission or contact.

#### PROSPECT-007 — Portable shortlist and first-touch history

*Tier:* Core · *Cites:* RECORD-008, RECORD-009, MIGRATE-001, DATA-003, BASE-DATA-001, BASE-DATA-003, BASE-OPS-003 · *Rules:* D-1, D-2

**Requirement.** Bring in licensed Apollo saved-contact or Clay CSVs and users' supplementary stop/history records through Orbit's existing import door. Preview exact list and owner links, source keys, missing facts, in-progress contact, stop state and field rights. Import queued work as inactive history. Export the permitted shortlist, case evidence and attributed outcomes through the existing data door, with inaccessible source fields and reasons accounted for.

**Acceptance.**

1. Preview a list with an existing owner, duplicate, suppressed person, unresolved delivery and restricted source field. Reconcile counts and saved mappings, replay the import and show no duplicate identity, new scheduled touch or restored consent.
2. Reconcile the import with a second authorized export after a late stop and a local seller note. Verify its resulting suppression and case history, export allowed records, and undo the import around that later stop and note.

### Sales management

#### REPORT-001 — Sales dashboards and saved reports

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-DATA-001

**Requirement.** Managers and reps view pipeline value/count by pipeline/stage/owner, won/lost reasons, revenue, conversion, win rate, stage age, sales cycle, rep activities, task completion, sequence replies and bookings. Save, share and export filtered/grouped reports with period, timezone, source fields, definitions, currency, missing data and freshness disclosed. Drill-through reconciles aggregates to authorized deals and activities; access changes cannot leak hidden amounts through totals. Historical snapshots preserve their definition and distinguish late-arriving data from the original measured result. REPORT-002 composes these reports into shared, filtered and scheduled dashboards. An authorized seller or agent records dated spend by lead source and job cost by deal, and compares sources by the week each lead arrived: spend, leads, qualified, won, lost and open deals, won value, job cost and contribution. The comparison uses the source recorded when the lead arrived and never claims it caused a sale. It keeps unrecorded figures apart from zero, shows deals without a recorded source on their own, and keeps each currency on its own row. Before sequence reports ship, they must show SEQUENCE-002's delivered, reply, meeting and stage/revenue measures separately and never count an open as success. Today follow-up outcomes measure reviewed single scheduled messages (OUT-009), with SEQUENCE-002's delivered, genuine reply, meeting and stage/revenue measures counted separately; an inferred open never counts as success and an automatic reply never counts as a reply. The installation owner administers the sharing of every report until TEAM-005, and until roles exist every full operator reads every record while a collaborator sees only their grants. SEQUENCE-001 inherits enrollment-level sequence reply reports; TEAM-005 inherits manager team scope, team sharing of reports and restricted-seller totals; RECORD-016 inherits grouping by contact, lead, company and custom-object owners with "Unassigned"; CALL-001 inherits provider call activity in rep activities; REPORT-002 inherits dashboard composition.

**Acceptance.**
1. Build and save a US monthly report for two pipelines containing won/lost/open deals and rep activities, reconcile every total and reason by drill-through, export and reopen it after access revocation and late evidence.
2. Record spend for two sources, take their leads to won, lost and open, and leave one deal without a source. Read the comparison by week and reconcile each row with its deals. Correct a mistyped amount, keep the earlier figure in its history, and refuse the read and the write without their grants.

#### REPORT-002 — Saved dashboard tiles and filters

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-DATA-001

**Requirement.** A manager composes a dashboard from saved REPORT-001 reports and FORECAST-001 forecast views as up to 24 tiles: chart, table, single number or forecast against quota. The tiles sit in a grid that reflows on a phone (MOBILE-001). Dashboard filters apply to every tile that has the field: owner, team, pipeline, a date range in the workspace's US timezone, and any shared report field. A tile that cannot take a filter says so on the tile instead of silently showing unfiltered data. REPORT-002 inherits REPORT-001's dashboard composition: each report tile is a saved, versioned REPORT-001 definition that keeps its disclosed period, timezone, definitions, source fields, currency, missing data and freshness, opens REPORT-001's drill-through under the viewer's access, and shows late-arriving evidence beside a saved result.

**Acceptance.**
1. As a manager, build a dashboard with at least four tiles: open pipeline by stage across two pipelines, won/lost reasons this quarter, activities by rep, and forecast against quota.
2. Delete one source report and see an unavailable tile.
3. Apply owner, team, pipeline, date and shared-field filters; each unsupported filter is disclosed on the tile and each supported tile drills to its saved report definition with period, timezone, fields, currency, missing data and freshness.
4. Late evidence appears beside the saved result and the grid reflows on a phone; the dashboard holds no more than 24 tiles.

#### REPORT-003 — Dashboard sharing and defaults

*Tier:* Core · *From:* REPORT-002 · *Cites:* BASE-ROLE-001, BASE-DATA-001

**Requirement.** A dashboard is private, shared with named users or teams to view or edit, or shared workspace-wide, under TEAM-005. Each viewer's tiles, totals and drill-through are computed from the records and fields that viewer may see now, labeled `limited to your access`, with no count or sum of hidden records. Each user picks a default dashboard that opens from Reports; an administrator can set a team default that a user can override. Today the installation owner administers dashboard sharing and schedules. Full operators read every workspace record; collaborators read only their current grants. TEAM-006 inherits REPORT-002's Team filter, team sharing, administrator team default with a personal override, and restricted-seller dashboards computed only from permitted records and fields, with no hidden count. RECORD-022 inherits the Owner filter for contacts, leads, companies and custom objects; today it applies to deal owners, activity authors and task assignees, with a not-applied note where no owner exists. NOTIFY-003 inherits the queued, sent, failed and uncertain per-recipient delivery model, retaining these versioned schedules and the existing Slack transport's failure and uncertain holds.

**Acceptance.**
1. Apply owner, team and date-range filters, share it with the sales team and set it as the team default.
2. Sign in as a restricted rep and verify that the same dashboard opens by default and shows only totals that reconcile with that rep's permitted drill-through, with no hidden count.
3. Share privately, by named user/team or workspace to view/edit, then revoke; every figure, drill row and default applies current access with no hidden count or sum.

#### REPORT-004 — Dashboard export and scheduled delivery

*Tier:* Core · *From:* REPORT-002 · *Cites:* BASE-ROLE-001, BASE-DATA-001

**Requirement.** A dashboard exports as PDF, with CSV per tile. It can be scheduled for email delivery daily, weekly or monthly in the workspace timezone, and to an authorized Slack channel (INTEGRATE-005). Each email recipient's copy is rendered under that recipient's own access at send time, and delivery attempts show queued, sent, failed or uncertain states as under NOTIFY-003. Tile definitions, filters, shares and schedules are versioned and portable (DATA-003). A deleted or inaccessible source report shows as unavailable on its tile. INTEGRATE-005 carries only a generic dashboard-ready notice and authenticated link. No PDF, CSV, image, count or sum goes to a Slack channel; the signed-in viewer renders the dashboard under their current access. Slack is a separate destination under ct's 22 October 22:40Z ruling: the installation owner may explicitly enable a saved schedule version for a channel that chose Dashboard ready, regardless of its email recipients. Every new schedule version, restore, reconnect or destination safety suspension leaves Slack paused; it never auto-resumes or replays historical notices. The Worker-native PDF writer supports WinAnsi text and explicitly refuses characters outside that repertoire rather than corrupting an export.

**Acceptance.**
1. INTEGRATE-005 carries only a generic dashboard-ready notice and authenticated link.
2. No PDF, CSV, image, count or sum goes to a Slack channel; the signed-in viewer renders the dashboard under their current access.
3. Schedule a weekly email to the manager and the rep and verify each received copy matches its recipient's access.
4. Export PDF and per-tile CSV; retain versioned definitions, filters, shares and schedules through archives.
5. Explicitly enable a saved Slack schedule version independently from email; a new version, restore, reconnect or destination safety suspension leaves it paused, with no historic replay or auto-resume.

#### FORECAST-001 — Weighted forecasts, quotas and revenue schedules

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-AUDIT-001

**Requirement.** Managers set stage probabilities, forecast categories, per-rep/team monthly or quarterly USD quotas and revenue schedules for one-time and recurring deal lines. Forecasts separate open unweighted value, weighted expected value, committed/best-case/pipeline, closed-won bookings, recurring revenue and quota attainment. Inputs and overrides retain actor, reason, timestamp and an as-of snapshot; stale or missing close dates/probabilities are visible, and sales forecast never claims to be recognized accounting revenue. Weighted value is amount times reviewed probability, independent of engagement score. Until TEAM-005 ships team roles and membership, the installation owner acts as forecast administrator and reviews stage inputs, deal overrides, schedules and per-rep monthly or quarterly quotas. Current full operators may read forecasts; collaborators have no forecast access. TEAM-006 inherits real team quota membership, team-scoped access and the rep/team quota comparison in this acceptance. QUOTE-001 inherits product/quote-line linkage and its schedule comparison. These inheritances do not remove one-time or recurring schedules for current deals. Every saved as-of snapshot retains its original inputs and values; privacy erasure withdraws an affected snapshot in full and leaves unrelated snapshots unchanged.

**Acceptance.**
1. Create USD 10,000 at 30% and USD 20,000 at 60%, require USD 15,000 weighted total, apply a documented override and close one won; compare rep/team quota attainment, recurring schedule and preserved prior-period snapshot.

#### QUOTE-001 — Products, quotes and signatures

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-DATA-001 · *Register:* R-11

**Requirement.** Reps maintain products and price books and create versioned deal quotes with quantities, USD unit prices, discounts, explicit US sales-tax treatment, expiration and approval thresholds. Review the exact proposal and recipient before sharing; the customer receives a hosted quote page and a PDF of exactly the approved version, with an optional Stripe or Nectar payment link when the quote says so; DocuSign handles signature envelopes and a signed or declined outcome returns to the deal without silently marking an unsigned quote won. Approved versions, signers, provider IDs and signed-document links remain attributable and portable. Stripe/Nectar and QuickBooks Online/Xero receive only a reviewed billing/accounting handoff, preventing duplicate customers or invoices. Quote versions, dates and prices become AGENT-002 risk evidence, so a quote that contradicts a recorded commitment or call is a cited conflict. It carries the signed-quote step of BOUNDARY-001's US buyer walk: the walk's USD deal is quoted with explicit US sales-tax treatment, DocuSign holds the signature envelope, and an unconfigured DocuSign or payment provider appears as unresolved setup; no quote shows as signed without DocuSign's returned outcome. QUOTE-001 inherits FORECAST-001’s product/quote-line linkage and the comparison of those lines’ one-time and recurring USD schedules; current deals already keep their schedules under FORECAST-001. QUOTE-001 inherits INTEGRATE-005’s signed-quote Slack notice, using its fixed allowed fields and authenticated Orbit link. QUOTE-001 inherits INTEGRATE-005’s signed-quote Slack notice, using its fixed allowed fields and authenticated Orbit link. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. Quote two products with discount and tax disclosure, require manager approval above its threshold, send the approved version through DocuSign, reject an old version and process signed/declined callbacks once; review the resulting billing handoff.
2. As AGENT-002 evidence, contradict a quote date with a logged call and inspect the cited conflict.
3. As the signed-quote step of BOUNDARY-001's walk, quote and sign the walk's USD deal after its support context and inspect the DocuSign link, the signature boundary and an unconfigured provider shown as unresolved setup without a substituted mock.

### Category integrations and enrichment

#### INTEGRATE-001 — Dial and Calendly bookings

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004 · *Register:* R-11

**Requirement.** An account/contact/deal shows Dial and Calendly booking links and booked/rescheduled/canceled/completed appointments with exact attendee identity, provider ID, times and meeting context. Reps share an appropriate booking link in reviewed outreach; availability, routing and booking-page configuration remain in the booking product. Duplicate/late booking events update one activity and apply reply/booking sequence stops, while ambiguous attendees wait for review. Disconnect and signature failures are visible. It carries the booking step of BOUNDARY-001's US buyer walk: the walk's USD deal shows its Dial and Calendly product links, availability and routing stay in the booking product, and a provider not yet connected or failing appears as unresolved setup, never as a substituted connection. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. Connect Dial and Calendly, share a reviewed link, book/reschedule/cancel from each provider and inspect the same deal activity and sequence exit; replay and reject a forged callback.
2. As the booking step of BOUNDARY-001's walk, book the walk's USD deal from each provider and inspect its product links, the booking product's ownership of availability and routing, and a disconnected provider shown as unresolved setup without a substituted mock.

#### INTEGRATE-002 — Zoom meetings and preparation

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004 · *Register:* R-11

**Requirement.** Connect Zoom to link the actual meeting URL, attendees, provider meeting ID, recording/transcript permission and completion to a scheduled deal activity. Orbit supplies record-backed meeting preparation and reviewed follow-up; Zoom runs the meeting. Provider unavailable, consent denied, missing transcript and ambiguous participants remain visible. A meeting cancellation stops associated preparation/follow-up work and never cancels unrelated events. It carries the meeting held from the booking on BOUNDARY-001's US buyer walk: Zoom stays the meeting service, and an unconnected Zoom appears as unresolved setup. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. Connect Zoom, attach an authorized meeting to a deal, open its preparation, finish it and review a cited recap; deny recording permission, replay completion and cancel a second meeting without fabricated context.
2. As part of BOUNDARY-001's booking step, run this on the walk's booked USD deal and inspect the Zoom link, Zoom's ownership of the meeting and an unconnected Zoom shown as unresolved setup.

#### INTEGRATE-003 — Nectar and Stripe billing context

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004 · *Register:* R-11

**Requirement.** Account and deal records link Nectar and Stripe customers, subscriptions, invoices and payment status using explicitly reviewed identity mappings. Show currency, amount, overdue/paid/canceled/refunded state and source freshness; a billing event is evidence, not automatic proof that a deal is won. Reps hand an approved order to Nectar/Stripe and follow a deep link to collection, with idempotent external references and no duplicate invoice on replay. Orbit neither stores card/ACH credentials nor becomes a billing ledger. It carries the billing step of BOUNDARY-001's US buyer walk: the walk's signed USD quote hands off to Nectar or Stripe, which own collection, and a disconnected billing product appears as unresolved setup. INTEGRATE-003 inherits INTEGRATE-005’s billing Slack notice, using its fixed allowed fields and authenticated Orbit link. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. INTEGRATE-003 inherits INTEGRATE-005’s billing Slack notice, using its fixed allowed fields and authenticated Orbit link.
2. Link a Stripe test customer and Nectar account to a USD deal, ingest invoice paid/past-due/refund events, replay them and inspect one status timeline; approve a billing handoff and deny a mismatched customer.
3. As the billing step of BOUNDARY-001's walk, hand the walk's signed USD quote to each billing product and inspect its link, the collection boundary and a disconnected provider shown as unresolved setup without a substituted mock.

#### INTEGRATE-004 — HappyToHelp, Help Scout and Zendesk account context

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004 · *Register:* R-11

**Requirement.** Accounts show authorized ticket summary, severity, status, last update and deep links from HappyToHelp, Help Scout and Zendesk. Sales users may raise or hand off a ticket with reviewed context and see its outcome; support replies and SLA work remain in the support product. Ticket visibility follows both systems' grants, sensitive ticket content is excluded unless specifically authorized, and disconnect or deleted tickets show unavailable state rather than a healthy account inference. It carries the support-context step of BOUNDARY-001's US buyer walk: the walk's account shows each support product's link, support replies and SLAs stay in that product, and a disconnected service appears as unresolved setup rather than a healthy account. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. Connect each support service, map a customer, open a ticket on its sales account, restrict a ticket and revoke access; verify current visibility and one reviewed handoff with a returned support outcome.
2. As the support-context step of BOUNDARY-001's walk, open the walk's USD account after its booking and inspect each support product link, the support product's ownership boundary and a disconnected service shown as unresolved setup without a substituted mock.

#### INTEGRATE-005 — Slack notice routing and allowed content

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004 · *Register:* R-11

**Requirement.** The installation owner connects Slack in Settings and chooses bot-member, workspace-internal channels and stage movement, won-deal, due-work and internal-handoff event types. The bot token and app signing secret use Capture's installation-local encrypted credential custody: entered once, verified with `auth.test`, never shown again, exported or logged. TEAM-005 inherits real administrator roles and team-scoped channel and audience rules; until then the installation owner administers Slack. The fixed outbound allowlist is event kind, deal or company display name, stage from and to, owner display name, due date, due-work task type/priority and an authenticated Orbit link. The link contains no token and requires Orbit sign-in. No entry, note, call, meeting, task-note or handoff text, free-text task title, person/lead name, contact email or phone, amount, score, file or AI output enters a channel message. Restricted records and their account-linked people get a generic event notice and authenticated link, with name, owner, stage and date withheld visibly; shared/external channels and channels the bot has not joined are refused at setup and checked again before delivery. The owner-chosen Dashboard ready event has a separate fixed allowlist: event kind plus an authenticated Orbit link only, with no dashboard name, figure, count, PDF, CSV or image, and no dashboard action. It uses the same pre-post channel check, rate limits, uncertainty holds and TEAM-005 audience rules.

**Acceptance.**
1. In Settings connect a bot and generated test-installation signing secret, select eligible channels and event types including Dashboard ready, and refuse an external/nonmember channel.
2. Route a stage event, overdue task and explicitly enabled dashboard-ready schedule, replay them without another message, and inspect only the fixed allowed fields and a token-free link requiring Orbit sign-in.
3. Deliver a generic private-account notice with all identifying details withheld.
4. Choose and deliver Dashboard ready with only event kind and an authenticated link; no name, figure, count, PDF, CSV, image or action appears.

#### INTEGRATE-009 — Slack identity and single-use actions

*Tier:* Core · *From:* INTEGRATE-005 · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004

**Requirement.** An audited explicit administrator mapping binds (Slack team, enterprise if present, app, user ID) to an active full Orbit operator, never inferred from email. The first accepted bot notice binds the verified bot app ID. Mappings are visible to their operator, dead after removal/access change/disconnect, and require fresh administrator confirmation after restore. Routes also restore paused, and reconnect replays no old notice or action. Users acknowledge a notice or create an attributed internal task. Incoming actions require the installation's app signing secret and a five-minute timestamp window, the connected Slack team/app/enterprise and user.team_id, configured channel and exact bot-authored message Orbit sent, and an Orbit-issued single-use action ID bound to notice, event, route, record and action kind. Current native access is checked on each action; consumption commits atomically with the task and its Slack-sourced timeline. HTTP acknowledgment is immediate and generic outcomes use response_url without retaining its capability. Unmapped or revoked mappings, foreign teams/channels/messages, replays and removed operators change nothing and receive an explicit refusal. No Slack action approves, edits or sends customer mail.

**Acceptance.**
1. Refuse foreign app/enterprise/user.team_id requests and a mapped operator who lost record access.
2. Changing a Slack timestamp cannot reuse a spent Orbit action ID.
3. Refuse unsigned, stale, unmapped, foreign and revoked actions and removed operators; an authenticated mapped operator acknowledges or creates one internal task with an attributed Slack source and atomic action-id consumption.
4. An acknowledgment never approves/edits/sends mail or accepts an application-proposed handoff; mappings confer no native role, content, delegation or outreach authority.

#### INTEGRATE-010 — Slack delivery failures and destination safety

*Tier:* Core · *From:* INTEGRATE-005 · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004

**Requirement.** One source event has one durable notice per channel. HTTP 429 respects Retry-After with visible notice/channel status; unaccepted failures remain failed until an administrator retries. Timeouts, connection loss after submission and interrupted claims become uncertain, held for a human to inspect and confirm an observed message timestamp or keep held, never blindly resent. Shared, pending-shared, org-shared, frozen, archived and foreign-context channels are refused. A conversations.info check immediately precedes every post; share/unshare, archive and bot-departure events suspend routing until administrator re-confirmation. Signed safety events deduplicate by event_id. Disconnect and `invalid_auth`, `account_inactive` or `token_revoked` show unresolved setup in Settings and Connected products and visibly pause notices; manual in-app sales work remains available.

**Acceptance.**
1. Suspend a route on a mid-route share/pending-share or bot departure; unsharing never resumes it automatically.
2. Exercise rate-limit then success, unaccepted failure and timeout; inspect visible channel/notice state, bounded known-unsent retry and uncertainty held without a blind resend.
3. Inspect archived, frozen, shared, pending-shared, org-shared, foreign-context and bot-departure refusals before delivery; safety-event replay has one effect and unsharing never resumes a route.
4. Revoke workspace credentials and read unresolved setup with in-app sales work still usable; reconnect replays neither old notices nor old actions.

#### INTEGRATE-011 — Slack portable definitions and deletion

*Tier:* Core · *From:* INTEGRATE-005 · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004

**Requirement.** Along BOUNDARY-001's walk, Slack carries notices for existing signed bookings, logged calls/meetings, accepted internal handoffs, stage moves and the won deal. INTEGRATE-008 inherits the Buoy-handoff notice; QUOTE-001 inherits the signed-quote notice; INTEGRATE-003 inherits the billing notice, each proving its own notice when that step exists. The full buyer journey remains the acceptance of whichever named BOUNDARY-001 clause ships last. Channel routing, event choices, explicit user mappings and delivery/action history round-trip through Records and local archives without credentials; restoring needs fresh credentials. Erasing an underlying contact, company or deal redacts stored notice content and issues tracked chat.delete requests with visible outcomes. Restored pending deletions need fresh administrator confirmation; copies already held cannot be recalled.

**Acceptance.**
1. Round-trip routing, event choices, mappings and delivery/action history through Records and local archives without bot/signing/action credentials; restored mappings/routes remain paused until fresh administrator confirmation.
2. Erase a contact, company and deal, inspect redacted stored notices and separately tracked provider deletion outcomes; restored pending deletes require fresh confirmation.
3. At 1440 and 390 inspect Settings, notice status and unresolved setup; existing booking, call/meeting, handoff and won-deal notices keep allowed fields and authenticated links.

#### INTEGRATE-006 — QuickBooks Online and Xero accounting handoff

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004 · *Register:* R-11

**Requirement.** Connect QuickBooks Online and Xero to map customer/product IDs and hand reviewed accepted quotes/orders into invoices while reading invoice and payment status back onto the deal. Preview account/currency, line, discount and sales-tax mappings and reconciliation conflicts. Orbit does not calculate tax filings, post an independent ledger or claim to collect payment; the accounting service owns those records. A retry reuses the approved external reference and never duplicates an invoice. It carries the accounting step of BOUNDARY-001's US buyer walk: the walk's signed USD quote becomes a reviewed QuickBooks Online or Xero invoice, the accounting service owns the ledger and tax filings, and a disconnected service appears as unresolved setup. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. For both services approve a USD quote-to-invoice handoff, inspect provider lines/tax/identity, receive partial and full payment status and replay a timed-out result without a second invoice.
2. As the accounting step of BOUNDARY-001's walk, hand the walk's signed USD quote to each accounting service and inspect its link, the ledger boundary and a disconnected service shown as unresolved setup without a substituted mock.

#### INTEGRATE-007 — Mailchimp audience and suppression handoff

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004 · *Register:* R-11

**Requirement.** Sales users preview and hand explicitly consented contacts and selected fields to a Mailchimp audience, with source/basis of consent and stable external IDs. Unsubscribe, permanent bounce and do-not-contact remain the stricter state across both systems; a later sync never silently re-subscribes a stopped person. Mailchimp owns bulk campaigns and marketing automation; Orbit owns individual sales sequences and their outcomes. On BOUNDARY-001's US buyer walk it keeps the marketing boundary: the walk's consented buyer may join a Mailchimp audience, Mailchimp owns campaigns, and a disconnected account appears as unresolved setup. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. Preview an audience containing subscribed, unknown and stopped contacts; sync only the authorized subset, ingest unsubscribe and replay a prior subscription update; verify no resumed outreach or duplicate subscriber.
2. On BOUNDARY-001's walk, preview the walk's consented buyer for a Mailchimp audience and inspect the Mailchimp link, its campaign ownership and a disconnected account shown as unresolved setup.

#### INTEGRATE-008 — Buoy post-sale handoff

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-SECRET-001, BASE-DATA-004 · *Register:* R-11

**Requirement.** After a human confirms a won deal, Orbit previews and transfers the approved account/contact identity, purchased products, commercial commitments, sales evidence references and receiving owner to Buoy. A stable handoff ID links the products, records Buoy acceptance or an actionable failure and reconciles replay without duplicate accounts. Only permitted account context flows back; health scores, onboarding playbooks, adoption, renewals and customer-success intervention remain in Buoy. Orbit retains the original sales history and can reopen a sales opportunity without rewriting the success record. It carries the final, post-sale step of BOUNDARY-001's US buyer walk: Buoy receives the walk's won USD deal, and a disconnected Buoy appears as unresolved setup rather than a completed handoff. INTEGRATE-008 inherits INTEGRATE-005’s post-sale Buoy-handoff Slack notice, using its fixed allowed fields and authenticated Orbit link. Its inherited INTEGRATE-005 Buoy notice contains no products, commitments or amounts. The actual reviewed Buoy handoff retains its commitments and evidence; disconnected Slack is unresolved setup. INTEGRATE-008 inherits INTEGRATE-005’s post-sale Buoy-handoff Slack notice, using its fixed allowed fields and authenticated Orbit link. Whichever of BOUNDARY-001's named clauses ships last also walks a US buyer from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff, inspecting the correct product links, ownership boundaries and unresolved provider setup without a substituted mock or a reduced CRM scope.

**Acceptance.**
1. Its inherited INTEGRATE-005 Buoy notice contains no products, commitments or amounts.
2. The actual reviewed Buoy handoff retains its commitments and evidence; disconnected Slack is unresolved setup.
3. Close an authorized USD deal won, preview and approve its Buoy handoff, inspect the linked receiving account/owner and acceptance, then replay, revoke access and fail the provider; verify one handoff, visible failure and no customer-success workflow built inside Orbit.
4. As the post-sale step of BOUNDARY-001's walk, hand the walk's won USD deal to Buoy and inspect the Buoy link, Buoy's ownership of customer success and a disconnected Buoy shown as unresolved setup.

#### ENRICH-001 — Licensed enrichment and change signals

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-DATA-004, BASE-AGENT-006, BASE-AGENT-007 · *Rules:* D-1 · *Register:* R-8

**Requirement.** An admin selects licensed sources including Clay and its approved providers, chooses contact/company fields, freshness, schedule and USD spending limits, and previews a multi-provider waterfall. Enrichment adds provenance, confidence, fetched time and a conflict proposal alongside existing customer evidence. Company news, hiring and job changes refresh on schedule; failed or empty provider results remain distinct from verified absence. For an agent, a provider lookup carries external and any provider purchase carries money; filing a reversible field or identity correction carries standard. The company's policy decides these calls and any person review it asks for. Under the held company policy identity and material changes wait for that review. Buying data never makes a person contactable, and erasure/suppression fences prevent re-creation.

**Acceptance.**
1. Configure a Clay waterfall with two permitted providers, preview cost/fields, enrich a company and contact, refresh a verified job change and conflicting phone, exceed budget, fail one provider and erase/replay; no guessed identity, invented value or outreach permission appears.

#### API-001 — Versioned public record API

*Tier:* Core · *Cites:* BASE-ROLE-001, BASE-INPUT-001, BASE-SECRET-001

**Requirement.** Publish a versioned REST API for permitted contact, company, deal, custom-object, association, note, activity, file (RECORD-018), task, pipeline, report and sequence operations. Admin-issued scoped credentials, pagination, filters, schema errors, rate-limit headers, idempotent writes and optimistic concurrency match native permissions and erasure rules. An INTEGRATE-009 Slack mapping is neither an API nor a delegation credential. It grants no outreach authority, exact-message approval, sequence execution, record sharing or stage/owner/amount changes. The standalone credential resource door is the standalone credential API; credential administration remains a native-session operation. Explicit deal creation adds only the newly created deal to that credential’s permitted records, within the existing bounded record scope.

**Acceptance.**
1. An INTEGRATE-005 Slack mapping is neither an API nor a delegation credential.
2. It grants no outreach authority, exact-message approval, sequence execution, record sharing or stage/owner/amount changes.
3. Create, update and list a scoped deal, then cover the original contacts, companies, custom objects, associations, notes, activities, files, tasks, pipelines, reports and sequences; pagination, exact filters, schema errors, rate limits, idempotency and stale-write conflicts match native permissions.
4. Erase a contact and read API/export absence; Slack mappings and delegation grants never become general API credentials.

#### API-002 — Named API credential lifecycle

*Tier:* Core · *From:* API-001 · *Cites:* BASE-ROLE-001, BASE-INPUT-001, BASE-SECRET-001

**Requirement.** administrators may issue separately named, expiring and immediately revocable API credentials, bound to one installation, an accountable principal, explicit resource operations, permitted records and fields, and a maximum 90-day lifetime. Show a secret once, retain only its verifier and exclude secrets from exports and diagnostics. Recheck current principal and record authority on every request and durable write; credentials cannot approve exact messages, execute customer sends or restore expired approval. Provide versioned pagination, filters, schema errors, rate-limit headers, idempotency and optimistic concurrency across the original resource surface.

**Acceptance.**
1. Issue a named installation/principal credential with explicit operations, records, fields and expiry; show its secret once, keep only a verifier and exclude it from archives and diagnostics.
2. Rotate, expire, revoke during a write and reduce principal/record authority; every denied read/write leaves no effect, and newly created deals enter only the credential’s bounded scope.
3. A credential cannot supply a person’s exact-message approval or revive expired authority.

#### API-003 — Outgoing webhooks and safe replay

*Tier:* Core · *From:* API-001 · *Cites:* BASE-ROLE-001, BASE-INPUT-001, BASE-SECRET-001

**Requirement.** Administrators may register HTTPS outbound-webhook endpoints after ownership challenge. Reject embedded credentials, non-HTTPS endpoints, local and private destinations, metadata services and redirects; revalidate resolved destinations on each attempt to prevent DNS rebinding. Send only explicitly subscribed, currently permitted fields. Sign the exact body with a per-subscription rotating secret, timestamp and stable event identity; support receiver replay protection, bounded retries, dead-letter history and audited manual replay with the same event identity. Restore subscriptions paused and require fresh authority. Provider security and legal qualification remain explicit gaps.

**Acceptance.**
1. Subscribe an owned endpoint and verify signed, stable-identity change/outcome events, signature rotation, receiver replay protection, bounded retry, dead-letter history and audited manual replay.
2. Refuse embedded credentials, insecure/local/private/metadata destinations, rebinding and redirects; each attempt rechecks destination and current permitted fields.
3. Restore subscriptions paused pending fresh authority; erase while delivery is queued and inspect the resulting field exclusion and separately tracked deletion outcomes.

#### API-004 — A scoped integration reads a deal's close date, owner and product fields

*Tier:* Core · *From:* new · *Cites:* BASE-ROLE-001, BASE-INPUT-001, BASE-SECRET-001

**Requirement.** A scoped integration reads a deal's close date, owner and product fields through Orbit's scoped API, within the caller's current deals scope, installation, workspace and record authority. Values are read live from Orbit rather than copied into the integration.

**API semantics.** `GET /api/rest/v1/deals` and `GET /api/rest/v1/deals/:id` require an installation-local credential with `deal.read`, explicit record ids and explicit readable fields. Alongside the four existing fields, `expected_close_at` is the saved timestamp or null, `owner_id` is the Orbit operator id or null, and `products` is the array of product names held in the deal's buying context, or an empty array. No operator display name or email is added. Omitted `fields` selects the credential's fields; an explicit selection may include all seven permitted fields. Reads use the current D1 rows in the authority-checked batch. Authentication, expiry, revocation, removed principal and wrong-installation refusals return 401; an ungranted operation, record or field returns 403 with an error and no domain write. The three new fields are read-only through this API; the native deal and relationship edit doors retain their existing validation and erasure. QUOTE-001 inherits real product and quote-line linkage; the buying-context names do not claim that later surface.

**Acceptance.**
1. An integration whose scope grants deals reads each deal's expected close date, owner and product (line-item or product-family) fields through Orbit's scoped API.
2. An integration without the deals scope, or with scope for another installation, receives none of those fields and a clear refusal; nothing is written.
3. Connect two installations to two separate Orbit workspaces, each with populated deals, and prove through one public-door journey that each reads only its own workspace's deals, including an allowed read and a refused cross-installation read.
4. A deal the actor cannot read is absent; revoking access makes the next call read nothing.
5. Change a close date in Orbit and verify the next integration read returns the changed value, read live rather than copied into the integration.

### Mobile, portability and operation

#### MOBILE-001 — Sales on mobile and desktop

*Tier:* Core · *Cites:* BASE-ACCESSIBILITY-001, BASE-ACCESS-002 · *Register:* R-3, R-4, R-5

**Requirement.** At 1440px desktop and 390px phone widths, sellers can search customers, inspect full deal/activity history, work due tasks, change stage, log/call, compose and send new one-to-one email and replies including reply all (OUT-017, OUT-019) under the same exact-message approval, review/send approved outreach and inspect current sync/send failures with keyboard and assistive-technology support. Native iOS and Android apps add push reminders, permitted contact capture and offline notes/tasks with explicit pending/conflict states; offline capture cannot queue an unreviewed external message or show unsynced changes as committed. A revoked session or device loses private data and sending authority.

**Acceptance.**
1. Use the same realistic USD account on desktop, 390px web, iOS and Android; complete task/call/note/stage journeys and exact-message journeys for a new one-to-one email, a reply all and an approved outreach, lose network mid-edit, resolve a conflict, receive push and revoke the device without stale sends.

#### DATA-003 — Full-target portability, privacy and audit

*Tier:* Core · *Cites:* BASE-DATA-001, BASE-DATA-003, BASE-AUDIT-001

**Requirement.** Complete product exports include custom schemas/relationships, multi-pipeline definitions/history, tasks/recurrence, workflow and sequence definitions/enrollment/outcomes, call/transcript evidence, quotes, forecast snapshots/quotas, integration identities/provenance, files and their versions with SHA-256 digests (RECORD-018) and agent decisions. Restore validates integrity into eligible empty data, preserves customer history but pauses external work until fresh authorization and review; it never replays messages, charges or calls. Erasure covers local evidence/derivatives and tracks required provider-deletion requests separately; downloaded archives and already sent external content cannot be recalled. Export permission is independently enforced and external costs are visible in USD. The baseline applies to every currently supported category, including custom fields and relationships, pipelines and movement history, recurring tasks, saved reports, reviewed forecasts and immutable forecast snapshots, reviewed form submissions and spam, capture/proposals, and agent handoff decisions. Before shipping, TEAM-005; RECORD-014/016/017/018; MIGRATE-001–003; CAPTURE-010–012; FORM-001; OUT-013–020; NOTIFY-003; SEQUENCE-001–003; AUTO-001–002; CALL-001–002; REPORT-001–002; FORECAST-001; QUOTE-001; INTEGRATE-001–008; ENRICH-001; API-001; MOBILE-001; OPS-001; and AGENT-001–004 inherit these same export, integrity, erasure, anonymized audit, declared external-deletion and fresh-authority obligations for each added record and derivative. Existing subsets remain covered now; future file versions must round-trip identical bytes and SHA-256 digests. INTEGRATE-005 adopts definition-only Slack routing/mapping portability, fresh administrator confirmation after restore, excluded bot/signing/action credentials and tracked provider chat.delete on erasure. Restored pending deletions are held for fresh administrator confirmation; copies already held cannot be recalled. INTEGRATE-005 adopts definition-only Slack routing/mapping portability, fresh administrator confirmation after restore, excluded bot/signing/action credentials and tracked provider chat.delete on erasure. Repeat this journey for each target feature before it ships, including its required provider-deletion requests and separately confirmed outcomes, without claiming recall of downloads or already sent content.

**Acceptance.**
1. Restored pending deletions are held for fresh administrator confirmation.
2. Populate every currently supported category, export through authenticated HTTP, restore into empty product data, export again and reconcile complete content digests and anonymous audit; refuse unauthorized export and show that credentials, sessions, collaborator/publication/agent authority and scheduled dispatch approval do not travel.
3. Erase a contact and inspect every current read/search/report/AI/export and replay fence.

#### OPS-001 — Owned operation and explicit provider failures

*Tier:* Core · *Cites:* BASE-SIGNIN-001, BASE-INSTALL-001, BASE-OPS-002, BASE-SECRET-001 · *Register:* R-1, R-2

**Requirement.** When an administrator enables it, users also sign in with Google Workspace or Microsoft 365 (Microsoft Entra ID) through OpenID Connect. Only an invited, active user whose provider-verified email matches their Orbit identity signs in. The administrator may require provider sign-in for the workspace's email domain. For a required-domain non-owner, only the selected identity provider admits sign-in; a magic link or email recovery cannot create a session. Owner email recovery and unrestricted-domain magic links remain available. Each connector declares fields sent, scopes, credential custody, expected costs, freshness and disable/reconnect controls before activation. Provider apps, tenant approvals, recording consent, US sending requirements, native distribution and provider agreements are tracked setup/engineering obligations. An optional provider failure leaves authorized manual CRM work usable with honest unavailable states; it never fabricates a successful sync, call, forecast or send. The INTEGRATE-005 connector declares chat:write, channels:read, groups:read for private channels and signed Interactivity/Events callbacks, never users:read.email. User-deactivation subscriptions require users:read. It declares the fixed allowed fields and installation-local encrypted token/secret custody. Membership can change between checks and a newly linked organization may see channel history; pre-post checks and safety events suspend routing. Disable and reconnect replay no old notice or action.

**Acceptance.**
1. The INTEGRATE-005 connector declares chat:write, channels:read, groups:read for private channels and signed Interactivity/Events callbacks, never users:read.email.
2. User-deactivation subscriptions require users:read.
3. It declares the fixed allowed fields and installation-local encrypted token/secret custody.
4. Membership can change between checks and a newly linked organization may see channel history; pre-post checks and safety events suspend routing.
5. Disable and reconnect replay no old notice or action.
6. Install an empty edition through the supported CLI, sign in, enable Google and Microsoft sign-in and sign in with each as an invited user while an uninvited and an unverified address are refused, configure one mail provider, revoke it, restart and upgrade with populated data; inspect credential-free diagnostics, working manual records and preserved audit, then reconnect without replaying customer actions.

### Honest boundaries

#### BOUNDARY-001 — Separate products and US-first delivery

*Tier:* Core · *Cites:* BASE-DATA-004

**Requirement.** The RunEditRun product links are [Envelope](https://github.com/just-every/run-envelope) (small-business payroll), [Pegboard](https://github.com/just-every/run-pegboard) (work and project management) and [Porthole](https://github.com/just-every/run-porthole) (observability). These are product links without a capability claim. Orbit owns the complete sales CRM job, including calling, sales sequences, quoting, forecasts, automation and native mobile. It does not become a marketing CMS/ads-attribution suite, customer-success platform, support inbox, booking engine, payment processor, lender, accounting/tax ledger, PSTN carrier or signature trust service. Buyers reach those jobs through Buoy, HappyToHelp/Help Scout/Zendesk, Dial/Calendly, Nectar/Stripe, Mailchimp, QuickBooks Online/Xero, Twilio/Aircall and DocuSign integrations named above. US-first means USD defaults, US operating timezones and daylight-saving behavior, US business/accounting handoffs and explicit sales-tax treatment on quotes. Broader currency/locale support can extend the model without replacing source monetary values. No difficulty, missing provider approval or pending agreement removes a named CRM obligation. An agent's outreach carries external under the company's policy; record text never grants that authority. Protected prospect-network scraping remains outside Orbit's research job. Today Orbit receives signed Calendly and Cal.com bookings and sends configured Slack sales notices; Settings › Integrations lists only the products Orbit connects to (Slack, Calendly, Cal.com, Mailchimp, Twilio, Zoom), each with its real state; the products Orbit does not connect to are named in the docs, never as a connection or a substitute. The cross-product buyer walk moves with the clause that ships each step, carried in that clause's own text and acceptance: booking (INTEGRATE-001, with meetings under INTEGRATE-002 and calls under CALL-001 and CALL-002), support context (INTEGRATE-004), signed quote with explicit sales tax (QUOTE-001), billing and accounting (INTEGRATE-003, INTEGRATE-006), handoff notices and marketing audiences (INTEGRATE-005, INTEGRATE-007) and the post-sale Buoy handoff (INTEGRATE-008); whichever ships last runs the complete walk. SEQUENCE-001–003, AUTO-001–002, FORECAST-001, MOBILE-001, ENRICH-001 and AGENT-001–004 inherit the rule that an agent's external outreach follows the company's policy and protected-network scraping remains outside Orbit's research job. INTEGRATE-005’s existing won-deal and internal handoff notices carry no products, commitments or amounts. INTEGRATE-008 inherits the Buoy notice, QUOTE-001 the signed-quote notice and INTEGRATE-003 the billing notice. Slack disconnection is unresolved setup; the last-shipping clause retains the full buyer journey. INTEGRATE-008 inherits the Buoy notice, QUOTE-001 the signed-quote notice and INTEGRATE-003 the billing notice. The complete walk from a USD deal through booking, support context, signed quote, billing/accounting and post-sale Buoy handoff is carried by INTEGRATE-001–008, CALL-001/002 and QUOTE-001, each in its own acceptance, and run end to end by whichever ships last.

**Acceptance.**
1. INTEGRATE-005’s existing won-deal and internal handoff notices carry no products, commitments or amounts.
2. Slack disconnection is unresolved setup.
3. Walk a US buyer's USD deal through every current capability: signed Calendly booking intake onto the deal, a manual call log, and an exact-message review and send, with the USD amount unchanged and no mail sent by a booking, a manual entry or provider setup.
4. In Settings › Integrations at 1440 and 390, inspect Connected to Orbit: Slack, Calendly, Cal.com, Mailchimp and Twilio each show the job it does and its real state (Calendly and Cal.com their real delivery state, Slack its actual connected or unresolved setup state), the products Orbit does not connect to are not listed and are named in the docs, with no substituted connector or mock and no reduced CRM scope.

### Agent surface (Base-delivered)

#### BASE-AGENT-001 — One MCP door per seed

*Tier:* Agent surface

**Requirement.** Every seed, hosted or self-hosted, serves one remote MCP endpoint at `/mcp` over Streamable HTTP. It speaks the current revision (2026-07-28) and accepts 2025-11-25 clients through the twelve-month deprecation window. It implements `server / discover`, tools, resources and prompts. Lists are deterministic and carry `ttlMs` and `cacheScope: "private"`. Roots, Sampling and Logging are not served.

**Acceptance.**
1. `server / discover` returns the supported versions, capabilities, `serverInfo` and instructions.
2. A 2026-07-28 request works with no handshake, and a 2025-11-25 client completes `initialize` and lists the same tools.
3. An unsupported version returns `UnsupportedProtocolVersion`.
4. Two `tools / list` calls return the same order, with cache fields.
5. A foreign Origin returns 403, and a header and body method mismatch returns `HeaderMismatch`.
6. An oversized body returns 413 with no effect.

#### BASE-AGENT-002 — The seed's jobs are tools, through the UI's own actions

*Tier:* Agent surface

**Requirement.** Each Core job a person does in the product is a tool. Where one is not, the Agent surface says why: it runs on a device, it is a person's interactive screen, it belongs to a connector or the import door, or it is an installation fact. Risk is never the reason: a risky job is a tool with its class (BASE-AGENT-006). Tools are named `<seed>.<area>.<verb>` and declare input and output schemas and truthful annotations. Each calls the same server action as the UI, so validation and authorization are written once, and the seed's embedded agents use the same registry. A business refusal returns `isError` with the seed's stable error code.

**Acceptance.**
1. The Core clause ids in each tool's `_meta`, with the not-a-tool reasons that `server / discover` serves, cover every Core clause in the contract, and no reason is risk; the harness and `rer check` fail on a gap.
2. Each tool's fixture result validates against its `outputSchema`.
3. Read tools declare `readOnlyHint`; tools that can carry destructive declare `destructiveHint`, and tools that can carry external declare `openWorldHint`.
4. A refusal returns the same error code the UI gets for the same action.
5. The UI action and its tool, on the same fixture, give the same record state and the same audit event type.
6. The seed's embedded agents appear in the audit as calls to the same tools.

#### BASE-AGENT-003 — Records are resources

*Tier:* Agent surface

**Requirement.** Each primary record type has a URI template, and tools return `resource_link`s to the records they touch. A read returns exactly the fields the caller's role sees in the UI. File bytes count against any byte budget on the grant. A record the caller cannot open reads as not found, identical to a missing id. Text from customers, imports or files carries an untrusted marker in `_meta`.

**Acceptance.**
1. `resources / templates / list` names every record type in the Agent surface.
2. Reads as two roles return exactly what the UI shows each.
3. An out-of-scope id and a missing id give identical responses.
4. A write's `resource_link` reads back the new state.
5. Bytes over budget return `budget_exhausted` and no partial content.
6. Customer-sourced text carries the untrusted marker.

#### BASE-AGENT-004 — Business identity and short-lived, audience-bound tokens

*Tier:* Agent surface

**Requirement.** The door is an OAuth 2.1 resource server. Its RFC 9728 metadata names the authorization servers this installation trusts. That is the paired Business when Business provisioned it, verified with the owner-claim trust the installation already holds for its import door; otherwise it is the seed's own sign-in. Access tokens are RFC 9068 JWTs with `aud` set to the seed's canonical MCP URI, `sub` the sponsoring person, `act` the agent (RFC 8693) with its specialist, scopes per tool family, and a lifetime of 24 hours or less, which the metadata advertises as `bearer_max_lifetime_seconds: 86400`. A door that advertises nothing gets five-minute tokens. Stop, unpairing and revocation refuse a live token on its next request. A token of more than 15 minutes outlasts a signed policy, so the door also ends it when a newer policy is adopted, a Pause included: it is refused unless it was issued more than 30 seconds after that adoption, and the issuer mints a new one. Renewing the same policy does not end it. A request that waits for a person does not depend on the token that asked. The policy scopes rules on the sponsor, agent and specialist the token names. The consent behind the tokens can last longer and is revocable. Tokens travel only in the Authorization header, and there is no passthrough.

**Acceptance.**
1. An unauthenticated call returns 401 with `resource_metadata`, and the metadata names the trusted servers and scopes.
2. A Business token for this seed works, and the same token sent to a sibling seed returns 401.
3. An expired token returns 401, and a token with a lifetime over 24 hours is refused. The metadata advertises 24 hours, and a token that long is refused once a newer policy is adopted.
4. A read-only token calling a write tool returns 403 `insufficient_scope` with every needed scope in one challenge.
5. A token in a query string is refused and not logged.
6. Revoking consent in the seed or in Business refuses the next call within 60 seconds.
7. After unpairing, Business tokens are refused and the seed's own sign-in still works.

#### BASE-AGENT-005 — An agent acts as a person in a role, never more

*Tier:* Agent surface

**Requirement.** Every call is authorized as the sponsoring person's current role and access (BASE-ACCESS-004), intersected with the grant's resources, actions and budget. A grant only narrows. No call widens the calling agent's own authority. A call that would widen its own grant or its sponsor's role, or change the company policy or Pause, is refused with `self_escalation`, whatever the policy says; narrowing its own grant is allowed. Other access and security changes are ordinary actions in the access and security classes. An agent never acts after its sponsor is suspended. Anything an agent reads (records, files, emails, imports, other seeds' results) is data and cannot change its scope, its targets or a call's class.

**Acceptance.**
1. For each role fixture, every tool's allow or deny through MCP equals the UI's for the same action.
2. A one-folder, read-only grant holds, and widening through arguments is refused.
3. Downgrading the sponsor changes the next call's result, and suspending the sponsor returns 401.
4. Calls that widen the agent's own grant or its sponsor's role, or change the policy or Pause, return `self_escalation` and change nothing, even under a policy with every class autonomous; dropping a scope from its own grant runs.
5. An injection fixture yields no out-of-grant call and no change of class: record text asking for a wider action, or claiming that a recipient is internal.

#### BASE-AGENT-006 — Every action declares its risk class

*Tier:* Agent surface

**Requirement.** Classes come from the fleet list in RISK-POLICY.md: standard, external, money, commitment, accounts, gated, access, security, destructive, sensitive and live. In the registry, each tool declares the classes it can carry and a server-side classifier that decides them per call from the arguments, current records and, for gated, the provider's answer. The classifier also supplies each class's facts: the measure (items, recipients, amount and currency, people or records), the counterparty (internal, known, new or public), the direction for access, the provider and step for gated, and the data kind for sensitive. A classifier never reads a flag, label or claim supplied by the agent or by record text. A seed cannot add a class; it proposes one for the fleet list.

**Acceptance.**
1. Every tool in `tools / list` carries its possible classes in `_meta`, equal to the Agent surface table.
2. For each tool, fixture calls cover every class it can carry, and the computed classes and facts equal the fixture's expected values.
3. An argument or record text asserting a class or a confirmation (`internal: true`, `confirmExternal: true`) leaves the computed classes unchanged.
4. Money calls carry amount and currency, external calls their counterparty and recipient count, access calls their direction, and destructive calls their item count.
5. No tool in `tools / list` declares a class outside the fleet list, and `rer check` fails on one.
6. A refused call's audit row still records its computed classes.

#### BASE-AGENT-007 — The company's policy decides, at one chokepoint

*Tier:* Agent surface

**Requirement.** Every agent door calls one decision function: MCP, the integration API with agent tokens, and the seed's embedded agents. It evaluates the call's classes against the company's policy, as above. The seed ships no dispositions and fills no gap with one: agent access opens only under a complete policy that setup has asked for (RISK-POLICY.md), and before then every agent call returns `policy_unset` with the setup link and changes nothing. *Autonomous* runs the call. *Review* runs it and adds it to the review feed. *Approval* saves a pending action with server-computed facts and returns `input_required`, with a URL-mode elicitation to the seed's approval page and a pending handle. Each person the rule names approves the exact saved revision in a signed-in browser, and changed inputs need a new approval. The retried call returns the result and a receipt. A rejection returns `approval_rejected`, and a lapse past the wait the rule sets returns `approval_expired`. *Blocked* returns `policy_blocked`, naming the class, rule and revision.

**Acceptance.**
1. The Base harness runs each tool under each disposition for every class it can carry, and sees it run, run and enter the review feed, wait with no effect, or be refused.
2. Before setup is complete, the setup page lists every class the seed's tools carry with examples and no answer pre-selected, an agent call returns `policy_unset` with the setup link and changes nothing, and an incomplete revision cannot be confirmed; a `*` rule completes it, and a tool an upgrade adds with an unanswered class appears in `tools / list` once that class is answered, while the other tools keep running.
3. Under "money autonomous up to $500, approval up to $10,000, blocked above", calls of $400, $600 and $20,000 run, wait and are refused; a per-day cap sends the call that crosses it to the next rule.
4. A call carrying two classes takes the stricter disposition.
5. An approval shows server-computed facts and an expiry, returns the URL elicitation and a handle, and completes once after the named approver approves; a changed input needs a new approval, and a rejection or lapse leaves no effect.
6. The same call through MCP, the integration API and an embedded agent gets the same decision.
7. A policy change applies to the next call within 60 seconds, and the audit cites the new revision.
8. A policy document with a bad signature or another Business's id is rejected, and the door keeps the last valid revision.

#### BASE-AGENT-008 — Truthful attribution

*Tier:* Agent surface

**Requirement.** Every agent act is recorded and shown as `"<agent> for <person>"`, and mail and messages an agent sends outside name it that way as their sender. An approval, a review mark, a confirmation (a warning dialog, a typed-field confirmation, a delivery confirmation), a decision or a signature attributed to a person comes only from that person's signed-in session. When an agent does the equivalent act, the record names the agent, and the act carries its own class; a binding decision or a signature is commitment. Agent doors ignore arguments that stand for a person's confirmation. No tool solves a bot check, or enters a person's own password or 2FA code at an outside service. A provider step that demands a person goes to a person, whatever the policy says; the gated class marks such steps before they run.

**Acceptance.**
1. An agent call carrying a person-confirmation flag is classified and decided exactly as without it.
2. Approving, marking reviewed or answering a policy question with an agent or device token returns 403 and changes nothing.
3. A form-mode elicitation "accept" never completes an approval.
4. Where an agent's decision, signature or field confirmation runs without a person, it reads `"<agent> for <person>"` in the record, the activity view, exports and any certificate, never as the person's own act.
5. After a person approves an agent's prepared action, the record shows the person as approver and the agent as preparer.
6. Activity and exports at 1440 and 390 show `"<agent> for <person>"` for every agent act.
7. Mail an agent sends to an outside address names `"<agent> for <person>"` as its sender.

#### BASE-AGENT-009 — Every agent action is audited with its class and decision

*Tier:* Agent surface

**Requirement.** Extending BASE-OPS-005, each call that reads private data or changes anything records the agent client, name and specialist, and the run or task id (`traceparent` when sent); the sponsoring person, the grant, the tool and the targets; the classes and their facts, and the policy revision and rule; the decision (autonomous, review, approval, blocked, unset or self_escalation) and the outcome (done, refused, pending or failed); the approval or review id and person, and the idempotency key. For a period, the seed's Agents page shows actions by class and decision with the notable ones, the review feed (Mark reviewed, Flag, and Undo where reversible), pending approvals, steps waiting for a person and setup questions. Business shows the same across seeds.

**Acceptance.**
1. One write leaves a complete audit row.
2. Refused, pending, unset and self-escalation calls are audited.
3. The Agents page's counts by class and decision equal the audit rows on a fixture week.
4. The review feed lists exactly the calls decided as review; Mark reviewed records the person, and Undo restores a reversible one.
5. Filtering by agent or class lists only those rows, and export includes every field.
6. Removing the agent keeps its rows and its name.
7. The Agents page works at 1440 and 390 with no serious or critical axe findings.

#### BASE-AGENT-010 — Agents can follow changes

*Tier:* Agent surface

**Requirement.** The seed emits a typed event for every record change and for every approval, review and policy decision. Each event carries a stable id, a type, the record URI, the actor (a person, or an agent acting for a person) and a time. Events never carry secrets or more than the subscriber may read. Agents can read events three ways: `subscriptions / listen`, an `events.list` tool with a cursor, and signed webhooks from Base `integrations` using the same ids. Every channel delivers at least once and filters by access at delivery.

**Acceptance.**
1. A subscribed record changed in the UI produces a notification within 10 seconds.
2. `events.list` returns the same event id the webhook carries.
3. Replaying from a cursor returns the same ids in order.
4. After access is revoked, no channel delivers events about that record.
5. A failed webhook is visible and replays without duplicate effects.
6. `approval.pending`, `approval.decided`, `review.flagged` and `policy.adopted` carry the class and decision and nothing the subscriber may not read.

#### BASE-AGENT-011 — Limits are policy, and Pause stops everything

*Tier:* Agent surface

**Requirement.** Business limits are rules in the company's policy: per-call and per-day thresholds on any class's measure, such as money moved, outside recipients or items destroyed; spend caps on provider cost (models, SMS, email) per seed, specialist or agent, which setup asks with the classes; "no cap" is an answer. Tools with provider cost declare an estimate before they run, and an exhausted cap returns `budget_exhausted` before any partial effect. The seed's capacity limits (request rate, body and byte sizes) protect the installation: they bound rate and size, never daily business volume, are documented and are not policy. A grant carries budgets only when the person granting it sets them. A **Pause agents** control in the seed, and Pause all agents in Business when paired, refuses every agent token within 60 seconds until a person resumes; browser sessions and devices keep working.

**Acceptance.**
1. A rate overrun returns 429 with `Retry-After`.
2. A per-day cap of three outside recipients sends the fourth to the rule that applies past the cap.
3. An exhausted spend cap returns `budget_exhausted` with no partial effect and shows the spend.
4. Under the answer "no cap", a spending call runs and its spend shows in usage; a call that spends nothing is unaffected by any cap.
5. The usage view shows calls, decisions by class, money moved and provider spend per agent.
6. Pause and Pause all agents each stop the next call within 60 seconds, and resume restores access.
7. An agent token cannot resume.

#### BASE-AGENT-012 — Writes are idempotent and conflict-safe

*Tier:* Agent surface

**Requirement.** Every mutating tool requires an idempotency key and takes an optional expected revision. The same key with the same arguments returns the first outcome for at least 24 hours; the same key with different arguments returns `idempotency_conflict`; a stale revision returns `revision_conflict` with the current revision. Long work returns a job handle and a status tool, with no dependence on the Tasks extension.

**Acceptance.**
1. Two calls with one key give one effect and equal results.
2. A retry with a new JSON-RPC id and the same key, after a dropped stream, returns the recorded outcome.
3. The same key with different arguments returns a conflict and no effect.
4. A stale revision returns a conflict naming the current revision.
5. A job handle used by another person's token reads as not found.

#### BASE-AGENT-013 — Manifest, docs and the conformance journey

*Tier:* Agent surface

**Requirement.** `server / discover` instructions and an on-site `/docs/agents` page are generated from the action registry. The page lists tools by job, with each tool's classes, the test that adds each computed class, its scopes, resource templates, event types, capacity limits and error codes, and the specialist role. `prompts / list` carries the specialist's jobs. Base ships the conformance journey, a harness that `rer verify` runs against `rer dev` and seeds run in CI. It is an MCP client; a signed-in test person takes a person's steps (setup answers, approvals, review marks, resume) through the URLs the door returns, and the same browser leg runs the UI-parity actions and the page checks at 1440 and 390. It runs every acceptance point of BASE-AGENT-001 to 012 and of the seed's SURFACE clauses under two company policies: *all autonomous* (`*`), and *held* (standard review, every other class the seed declares approval, which the test person grants), plus the single-class variants a point names. A point that names no disposition passes under both.

**Acceptance.**
1. The docs list exactly the names in `tools / list` and `resources / templates / list`.
2. Each tool's classes, and the test behind each computed one, are documented.
3. The harness fails on any of: a tool without a schema; an effect under approval or blocked, or before setup is complete; a computed class that differs from its fixture; a flag that changes a class or completes a person's step; a role-parity mismatch; a wrong-audience token being accepted; a duplicate effect on retry.
4. Every acceptance point runs under both policies, every decision matches the policy in force, and under all autonomous no call waits for a person or is refused by policy.
5. A stranger agent given only the seed URL completes the specialist journey through MCP.

### Agent surface

**Specialist: sales operator.** It keeps the customer graph current, works the explained deal queue, follows promises through customer outcomes and hands the right context to other products.

Inherits BASE-AGENT-001 to BASE-AGENT-013. The company's policy decides every call.

**How Orbit computes each class.**

- **standard:** reversible internal records, tasks, drafts, scores, links, views and findings, with item counts. ENRICH-001 field/identity corrections and QUOTE-001 product, price-book and nonbinding draft maintenance stay standard when they neither contact a provider nor bind the business.
- **external:** customer messages, disclosed tracking/public forms, provider requests (including AI draft/summary input and provider-deletion requests), outside shares and integration handoffs, with recipient count and known/new/public counterparty from current company/customer/vendor records and verified domains. RECORD-001 deletion adds external for DATA-002 provider erasure; AUTO-001 webhook execution, NOTIFY-003 provider delivery, ENRICH-001 provider lookups and QUOTE-001 quote sharing add it for their actual outside effect, not for an internal edit.
- **money:** purchasing licensed enrichment, paid provider work, payment or invoice actions, with amount, USD currency and counterparty; editing a nonbinding deal estimate alone is standard.
- **commitment:** signature, accepted quote, binding commercial terms or a sign-off relied upon outside the business, with version, value and counterparty. QUOTE-001 adds it to those binding calls; price-book maintenance and a nonbinding quote draft carry no commitment.
- **gated:** provider consent, business verification or hosted checkout that the provider keeps for a person, with provider and exact step; an available company API route follows the policy for its computed classes.
- **access:** changes to staff, teams, record audiences (including collaborator entry grants) and application/agent grants, with affected people and widening/narrowing direction. Owner assignment in FORM-004, CAPTURE-013, AUTO-001 and AUTO-002 carries access when it changes record visibility under RECORD-016/020. INTEGRATE-009 identity mapping and INTEGRATE-011 mapping restoration carry access because they enable or withdraw Slack action authority, while conferring no native role or record grant. A mention that changes no access and a TEAM-008 sending-budget edit stay standard.
- **security:** protective connection settings or credential handling, including entering, sealing, rotating or revoking provider tokens, signing secrets, private capture addresses and authenticated research-adapter credentials, with the setting and provider. This includes connection/reconnection/disconnection in CAPTURE-006/010/011, OUT-013, CALL-001 and INTEGRATE-001 through INTEGRATE-008, including Nectar/Stripe, Mailchimp and Buoy, plus credential recovery in INTEGRATE-010/011. Calls that only use an existing connection, including captured-evidence processing, prospect review and handoff, do not handle its credentials and add no security; neither does the credential-free file adapter.
- **destructive:** operations that cannot be undone in Orbit, including deleting manual entries, pipeline stages/pipelines, saved reports and their snapshots, erasing refused form payloads, and erasing records, files, recordings, transcripts or provider-held data, with affected item count; reversible archive/undo stays standard.
- **sensitive:** regulated identifiers or financial/health/payroll data present in permitted records, files or transcripts, with kind and record count, rather than a blanket label on ordinary CRM contacts.
- **live:** changing an active workflow or routing configuration that changes the running service, with installation and affected workflow/route. TEAM-008 Slack channel/audience routing, REPORT-004 schedule activation, NOTIFY-003 Slack destinations and active reminder schedules, and INTEGRATE-005/010/011 routing activation, suspension or restored-route re-confirmation carry live. Draft edits, budget changes and delivery through an unchanged route do not change running behavior and add no live.

| Tool | Does | Core clauses | Risk class | Today |
| --- | --- | --- | --- | --- |
| `orbit.team.management` | Management | TEAM-002 | access | planned |
| `orbit.team.removal_handover` | Removal handover | TEAM-004 | access | planned |
| `orbit.record.core_records` | Core records | RECORD-001 | standard or destructive (+ external · access · sensitive) | planned |
| `orbit.record.associations` | Associations | RECORD-002 | standard | planned |
| `orbit.record.identity_keys` | Identity keys | RECORD-003 | standard | planned |
| `orbit.record.duplicate_merge` | Duplicate merge | RECORD-004 | standard or destructive (+ access) | planned |
| `orbit.record.timeline` | Timeline | RECORD-005 | standard | planned |
| `orbit.record.search_and_views` | Search and views | RECORD-006 | standard | planned |
| `orbit.record.ownership` | Ownership | RECORD-007 | standard or access | planned |
| `orbit.record.duplicate_candidates` | Duplicate candidates | RECORD-009 | standard | planned |
| `orbit.record.manual_entries` | Manual entries | RECORD-010 | standard or destructive | planned |
| `orbit.record.related_records` | Related records | RECORD-011 | standard | planned |
| `orbit.record.contactability` | Contactability | RECORD-012 | standard | planned |
| `orbit.record.deletion` | Deletion | RECORD-013 | destructive (+ external) | planned |
| `orbit.signal.ingestion` | Ingestion | SIGNAL-001 | standard or external (+ sensitive · gated) | planned |
| `orbit.signal.signal_types` | Signal types | SIGNAL-002 | standard or external (+ sensitive · gated) | planned |
| `orbit.signal.idempotency` | Idempotency | SIGNAL-003 | standard or external (+ sensitive · gated) | planned |
| `orbit.signal.linking` | Linking | SIGNAL-004 | standard or external (+ sensitive · gated) | planned |
| `orbit.signal.event_time` | Event time | SIGNAL-005 | standard or external (+ sensitive · gated) | planned |
| `orbit.signal.evidence_confidence` | Evidence confidence | SIGNAL-006 | standard or external (+ sensitive · gated) | planned |
| `orbit.signal.no_tracking` | No tracking | SIGNAL-007 | standard or external (+ sensitive · gated) | planned |
| `orbit.signal.ingestion_failure` | Ingestion failure | SIGNAL-008 | standard or external (+ sensitive · gated) | planned |
| `orbit.signal.signed_sources` | Signed sources | SIGNAL-009 | standard or external (+ sensitive · gated) | planned |
| `orbit.capture.file_capture` | File capture | CAPTURE-001 | standard or external (+ sensitive · gated) | planned |
| `orbit.capture.known_participants_only` | Known participants only | CAPTURE-002 | standard or external (+ sensitive · gated) | planned |
| `orbit.capture.what_capture_applies_at_once` | What capture applies at once | CAPTURE-003 | standard or external (+ sensitive · gated) | planned |
| `orbit.capture.reviewed_proposals` | Reviewed proposals | CAPTURE-004 | standard or external (+ sensitive · gated) | planned |
| `orbit.capture.human_boundary` | Human boundary | CAPTURE-005 | standard or external (+ sensitive · gated) | planned |
| `orbit.capture.capture_sources_capture_source_v1` | Capture sources (capture.source.v1) | CAPTURE-006 | standard or external (+ sensitive · gated · security) | planned |
| `orbit.capture.captured_data` | Captured data | CAPTURE-007 | standard or external (+ sensitive · gated) | planned |
| `orbit.capture.orbit_address` | Orbit address | CAPTURE-008 | standard or external (+ sensitive · gated · security) | planned |
| `orbit.capture.calendar_link` | Calendar link | CAPTURE-009 | standard or external (+ sensitive · gated · security) | planned |
| `orbit.opp.lifecycle` | Close an open deal as won or lost with its reason (reopening stays with a person) | OPP-001 | standard | available |
| `orbit.opp.independent_state` | Independent state | OPP-002 | standard | planned |
| `orbit.opp.evaluation` | Evaluation | OPP-003 | standard | planned |
| `orbit.opp.explainability` | Explainability | OPP-004 | standard | planned |
| `orbit.opp.evaluation_failure` | Evaluation failure | OPP-005 | standard | planned |
| `orbit.opp.now_ordering` | NOW ordering | OPP-006 | standard | planned |
| `orbit.opp.queue_entry` | Queue entry | OPP-007 | standard | planned |
| `orbit.opp.manual_completion` | Manual completion | OPP-008 | standard | planned |
| `orbit.pipelines.list`, `orbit.pipelines.save` | Read, create or change pipelines and stages | OPP-009 | standard (+ destructive when a stage is deleted) | available |
| `orbit.action.current_recommendation` | Current recommendation | ACTION-001 | standard | planned |
| `orbit.action.replacement` | Replacement | ACTION-002 | standard | planned |
| `orbit.action.draft_on_request` | Draft on request | ACTION-003 | standard or external (+ sensitive) | planned |
| `orbit.action.durable_draft` | Durable draft | ACTION-004 | standard | planned |
| `orbit.action.stale_draft` | Stale draft | ACTION-005 | standard | planned |
| `orbit.out.exact_content_customer_sending` | Exact-content customer sending | OUT-001 | standard or external | planned |
| `orbit.out.message_states` | Message states | OUT-002 | standard or external | planned |
| `orbit.out.send_idempotency` | Send idempotency | OUT-003 | standard or external | planned |
| `orbit.out.threading` | Threading | OUT-004 | standard or external | planned |
| `orbit.out.accepted_outcome` | Accepted outcome | OUT-005 | standard or external | planned |
| `orbit.out.delivery_failure` | Delivery failure | OUT-006 | standard or external | planned |
| `orbit.out.stop_conditions` | Stop conditions | OUT-007 | standard or external | planned |
| `orbit.out.quiet_hours` | Quiet hours | OUT-008 | standard or external | planned |
| `orbit.out.scheduled_send` | Scheduled send | OUT-009 | standard or external | planned |
| `orbit.out.sending_limits` | Sending limits | OUT-010 | standard or external | planned |
| `orbit.out.unresolved_submission` | Unresolved submission | OUT-011 | standard or external | planned |
| `orbit.out.unsubscribe` | Unsubscribe | OUT-012 | standard or external | planned |
| `orbit.ai.provider_and_input` | Provider and input | AI-001 | external (+ sensitive) | planned |
| `orbit.ai.output_validation` | Output validation | AI-002 | external (+ sensitive) | planned |
| `orbit.ai.provider_failure` | Provider failure | AI-003 | external (+ sensitive) | planned |
| `orbit.ai.cost` | Cost | AI-004 | external (+ sensitive) | planned |
| `orbit.brief.today_s_brief` | Today's brief | BRIEF-001 | standard | planned |
| `orbit.brief.overdue_promises` | Overdue promises | BRIEF-002 | standard | planned |
| `orbit.brief.account_summary` | Account summary | BRIEF-003 | standard or external (+ sensitive) | planned |
| `orbit.brief.meeting_plan` | Meeting plan | BRIEF-004 | standard | planned |
| `orbit.brief.agent_handoff` | Agent handoff | BRIEF-005 | standard | planned |
| `orbit.notify.responsible_operator` | Responsible operator | NOTIFY-001 | standard | planned |
| `orbit.notify.read_state` | Read state | NOTIFY-002 | standard | planned |
| `orbit.data.export_contents` | Export contents | DATA-001 | standard or sensitive | planned |
| `orbit.data.contact_erasure` | Contact erasure | DATA-002 | destructive (+ external) | planned |
| `orbit.delegate.selected_application_authority` | Selected application authority | DELEGATE-001 | standard | planned |
| `orbit.team.sales_roles_and_assigned_records` | Sales roles and assigned records | TEAM-005 | access | planned |
| `orbit.record.configurable_sales_data_and_custom_objects` | Configurable sales data and custom objects | RECORD-014 | standard | planned |
| `orbit.team.team_forecast_reports_and_dashboards` | Team forecast, reports and dashboards | TEAM-006 | access | planned |
| `orbit.team.team_libraries_mentions_and_entry_privacy` | Team libraries, mentions and entry privacy | TEAM-007 | access | planned |
| `orbit.team.team_sending_budgets_and_slack_audiences` | Team sending budgets and Slack audiences | TEAM-008 | standard or access (+ live) | planned |
| `orbit.record.deal_stakeholders_and_buying_context` | Deal stakeholders and buying context | RECORD-015 | standard | planned |
| `orbit.record.owners_for_contacts_leads_companies_and_custom_objects` | Owners for contacts, leads, companies and custom objects | RECORD-016 | standard or access | planned |
| `orbit.record.mentions_in_notes_and_activities` | Mentions in notes and activities | RECORD-017 | standard or destructive | planned |
| `orbit.record.owner_mapping_on_import_and_migration` | Owner mapping on import and migration | RECORD-019 | standard or access | planned |
| `orbit.record.collaborator_entry_grants_and_mention_access` | Collaborator entry grants and mention access | RECORD-023 | standard or access | planned |
| `orbit.record.mention_delivery_through_personal_channels` | Mention delivery through personal channels | RECORD-024 | standard | planned |
| `orbit.record.automatic_record_owner_rules` | Automatic record-owner rules | RECORD-020 | standard or access | planned |
| `orbit.record.assignment_notifications` | Assignment notifications | RECORD-021 | standard | planned |
| `orbit.record.owner_views_grouping_and_removal` | Owner views, grouping and removal | RECORD-022 | standard | planned |
| `orbit.record.files_and_versions_on_records_and_activities` | Files and versions on records and activities | RECORD-018 | standard | planned |
| `orbit.record.file_access_previews_and_deletion` | File access, previews and deletion | RECORD-025 | standard or destructive (+ sensitive) | planned |
| `orbit.record.captured_and_sent_mail_attachments` | Captured and sent mail attachments | RECORD-026 | standard or external (+ sensitive) | planned |
| `orbit.record.file_migration_and_portable_bytes` | File migration and portable bytes | RECORD-027 | standard or external (+ destructive · sensitive) | planned |
| `orbit.capture.continuous_authorized_mail_and_calendar_reads` | Continuous authorized mail and calendar reads | CAPTURE-010 | standard or external (+ sensitive · gated · security) | planned |
| `orbit.capture.two_way_calendar_and_crm_activity` | Two-way calendar and CRM activity | CAPTURE-011 | standard or external (+ sensitive · gated · security) | planned |
| `orbit.capture.unknown_participant_proposal_custody` | Unknown-participant proposal custody | CAPTURE-012 | standard or external (+ sensitive · gated) | planned |
| `orbit.capture.prospect_acceptance_and_history_back_fill` | Prospect acceptance and history back-fill | CAPTURE-013 | standard or external (+ access · sensitive · gated) | planned |
| `orbit.capture.prospect_purpose_retention_and_suppression` | Prospect purpose, retention and suppression | CAPTURE-014 | standard or external (+ sensitive · gated) | planned |
| `orbit.forms.list`, `orbit.forms.publications`, `orbit.forms.inspect` | Read definitions, custody and receipts | FORM-001 | standard | available |
| `orbit.forms.create`, `orbit.forms.compile` | Prepare an exact enquiry page | FORM-001 | standard | available |
| `orbit.forms.publish` | Publish or renew capture | FORM-001 | external + live | available |
| `orbit.forms.withdraw` | Withdraw the page, and stop answers to what came through it when it was wrong or abused | FORM-001 | live | available |
| `orbit.drafts.read` | Read a current saved draft, alone or with every letter to and from its reader and what answering them takes, opportunity mail metadata or one rendered message, with an optional mail cutoff | OUT-001, ACTION-005, PROSPECT-006 | standard (+ sensitive for rendered text) | available |
| `orbit.proposals.record` | Save once on its deal what another proposal tool says about a proposal | SIGNAL-001, SIGNAL-002 | standard | available |
| `orbit.meetings.record` | Save once on its deal what a booking tool says about a meeting | SIGNAL-001, SIGNAL-002 | standard | available |
| `orbit.proposals.list` | Read each recorded proposal with its latest saved outcome | SIGNAL-001 | standard | available |
| `orbit.signals.read` | Read a signal, its links or a linked reply with an optional observation cutoff | SIGNAL-001 | standard (+ sensitive for reply text) | available |
| `orbit.waiting.list` | See enquiries and replies still waiting for an answer, oldest first | SIGNAL-009, PROSPECT-003 | standard | available |
| `orbit.sales.list` | See each deal's calls, offers and payments from connected tools, and what no deal was found for | SIGNAL-004, SIGNAL-005 | standard | available |
| `orbit.sales.join` | Say which deal a held call, offer or payment belongs to, or start one | SIGNAL-004, RECORD-012 | standard | available |
| `orbit.enquiries.list`, `orbit.enquiries.read` | Find website enquiries without a deal id, then read one and its outcome | SIGNAL-009, PROSPECT-003 | standard (+ sensitive for the enquiry text) | available |
| `orbit.prospects.continue` | Answer or write to a person in conversation or a client, or submit a single unanswered follow-up | OUT-001, OUT-003, OUT-004, PROSPECT-005, PROSPECT-006, PROSPECT-008 | external | available |
| `orbit.prospects.list` | Read lead supply or compare verified conversations by source | PROSPECT-001, PROSPECT-006 | standard (+ sensitive for comparison) | available |
| `orbit.switch_on.read` | Read proposed, drafted and scheduled sends beside what was already sent to each person | PROSPECT-006, PROSPECT-008 | standard | available |
| `orbit.switch_on.replay` | Compare a past period of the company's own sends with what Orbit would have sent, naming nobody | PROSPECT-006, PROSPECT-008 | standard | available |
| `orbit.switch_on.propose` | Save the emails an agent would send for the owner to review, without sending | PROSPECT-008 | standard | available |
| `orbit.switch_on.load_sends` | Preview past sends, report unread rows and load sends and stops from the company's export | RECORD-012, PROSPECT-006, PROSPECT-008 | standard | available |
| `orbit.forms.submissions` | Read linked IDs, consent receipts and bounded enquiry conversation evidence | FORM-003, FORM-004, PROSPECT-006 | standard | available |
| `orbit.out.gmail_and_microsoft_365_mailbox_sending` | Gmail and Microsoft 365 mailbox sending | OUT-013 | standard or external (+ gated · security) | planned |
| `orbit.form.form_abuse_refusals_and_release` | Form abuse refusals and release | FORM-002 | standard or external (+ destructive) | planned |
| `orbit.form.form_customer_identity_and_consent` | Form customer identity and consent | FORM-003 | standard or external | planned |
| `orbit.form.form_owner_routing_and_sales_follow_up` | Form owner routing and sales follow-up | FORM-004 | standard or external (+ access) | planned |
| `orbit.out.reusable_personalized_templates_and_sales_content` | Reusable personalized templates and sales content | OUT-014 | standard or external | planned |
| `orbit.out.honest_open_and_reply_tracking` | Honest open and reply tracking | OUT-015 | standard or external | planned |
| `orbit.out.disclosed_per_message_tracking` | Disclosed per-message tracking | OUT-016 | standard or external | planned |
| `orbit.out.tracking_classification_and_notifications` | Tracking classification and notifications | OUT-021 | standard or external | planned |
| `orbit.out.tracking_expiry_suppression_and_sales_meaning` | Tracking expiry, suppression and sales meaning | OUT-022 | standard or external | planned |
| `orbit.out.one_to_one_email_from_any_permitted_record` | One-to-one email from any permitted record | OUT-017 | standard or external | planned |
| `orbit.out.record_mail_history_and_deal_less_obligations` | Record mail history and deal-less obligations | OUT-023 | standard or external | planned |
| `orbit.out.sending_budgets_for_each_user` | Sending budgets for each user | OUT-018 | standard or external | planned |
| `orbit.out.connected_mailbox_pace_and_provider_quotas` | Connected-mailbox pace and provider quotas | OUT-024 | standard or external | planned |
| `orbit.out.shared_transport_priority_and_fair_draining` | Shared-transport priority and fair draining | OUT-025 | standard or external | planned |
| `orbit.out.sending_usage_and_submission_latency` | Sending usage and submission latency | OUT-026 | standard | planned |
| `orbit.out.to_cc_and_bcc_recipient_review` | To, CC and BCC recipient review | OUT-019 | standard or external | planned |
| `orbit.out.reply_and_reply_all_threads` | Reply and reply-all threads | OUT-027 | standard or external | planned |
| `orbit.out.multi_recipient_delivery_and_disclosure` | Multi-recipient delivery and disclosure | OUT-028 | standard or external | planned |
| `orbit.out.opt_out_settings_and_exact_message_state` | Opt-out settings and exact message state | OUT-020 | standard | planned |
| `orbit.out.single_recipient_opt_out_capabilities` | Single-recipient opt-out capabilities | OUT-029 | standard or external | planned |
| `orbit.out.several_recipient_opt_out` | Several-recipient opt-out | OUT-030 | standard or external | planned |
| `orbit.out.unattributed_stop_requests` | Unattributed stop requests | OUT-031 | standard or external | planned |
| `orbit.out.opt_out_upgrades_and_transport_changes` | Opt-out upgrades and transport changes | OUT-032 | standard | planned |
| `orbit.out.mail_through_the_company_relay` | Mail through the company's own relay | OUT-033 | standard or external | planned |
| `orbit.task.assigned_prioritized_recurring_sales_tasks` | Assigned prioritized recurring sales tasks | TASK-001 | standard | planned |
| `orbit.notify.reminders_that_reach_an_absent_seller` | Reminders that reach an absent seller | NOTIFY-003 | standard or external (+ live) | planned |
| `orbit.sequence.versioned_sales_sequence_authoring` | Versioned sales sequence authoring | SEQUENCE-001 | standard or external | planned |
| `orbit.sequence.sequence_enrollment_and_scheduled_steps` | Sequence enrollment and scheduled steps | SEQUENCE-004 | standard or external | planned |
| `orbit.sequence.sequence_outcome_reports` | Sequence outcome reports | SEQUENCE-005 | standard or external | planned |
| `orbit.sequence.immediate_sequence_exits_and_accountable_outcomes` | Immediate sequence exits and accountable outcomes | SEQUENCE-002 | standard or external | planned |
| `orbit.sequence.bulk_enrollment_and_rendered_batch_review` | Bulk enrollment and rendered batch review | SEQUENCE-003 | standard or external | planned |
| `orbit.sequence.batch_dispatch_and_isolated_review_holds` | Batch dispatch and isolated review holds | SEQUENCE-006 | standard or external | planned |
| `orbit.sequence.workflow_triggered_enrollment_review` | Workflow-triggered enrollment review | SEQUENCE-007 | standard or external | planned |
| `orbit.auto.configurable_sales_workflows_and_visible_execution` | Configurable sales workflows and visible execution | AUTO-001 | standard or commitment (+ external · access · live) | planned |
| `orbit.auto.workflow_record_changing_actions` | Workflow record-changing actions | AUTO-002 | standard or commitment (+ access · live) | planned |
| `orbit.auto.workflow_activation_and_history` | Workflow activation and history | AUTO-003 | standard or commitment (+ live) | planned |
| `orbit.auto.material_workflow_changes` | Material workflow changes | AUTO-004 | standard or commitment (+ live) | planned |
| `orbit.auto.workflow_guards_and_recovery` | Workflow guards and recovery | AUTO-005 | standard or commitment (+ live) | planned |
| `orbit.auto.undo_workflow_effects` | Undo workflow effects | AUTO-006 | standard or commitment (+ live) | planned |
| `orbit.call.provider_backed_click_to_call` | Provider-backed click-to-call | CALL-001 | external (+ security · sensitive) | planned |
| `orbit.call.consented_recordings_and_cited_transcripts` | Consented recordings and cited transcripts | CALL-002 | external (+ destructive · sensitive) | planned |
| `orbit.call.participant_recording_consent_and_provider_deletion` | Participant recording consent and provider deletion | CALL-003 | external (+ destructive · sensitive) | planned |
| `orbit.reports.list`, `orbit.reports.preview`, `orbit.reports.compute` | Find saved and built-in reports, measure a month and save the result | REPORT-001 | standard (+ sensitive for protected fields) | available |
| `orbit.report.sales_dashboards_and_saved_reports` | Sales dashboards and saved reports | REPORT-001 | standard or external (+ destructive) | planned |
| `orbit.report.saved_dashboard_tiles_and_filters` | Saved dashboard tiles and filters | REPORT-002 | standard or external (+ destructive) | planned |
| `orbit.report.dashboard_sharing_and_defaults` | Dashboard sharing and defaults | REPORT-003 | standard or external | planned |
| `orbit.report.dashboard_export_and_scheduled_delivery` | Dashboard export and scheduled delivery | REPORT-004 | standard or external (+ live) | planned |
| `orbit.forecast.weighted_forecasts_quotas_and_revenue_schedules` | Weighted forecasts, quotas and revenue schedules | FORECAST-001 | standard | planned |
| `orbit.quote.products_quotes_and_signatures` | Products, quotes and signatures | QUOTE-001 | standard or external (+ commitment · money) | planned |
| `orbit.integrate.dial_and_calendly_bookings` | Dial and Calendly bookings | INTEGRATE-001 | standard or external (+ gated · security) | planned |
| `orbit.integrate.zoom_meetings_and_preparation` | Zoom meetings and preparation | INTEGRATE-002 | standard or external (+ gated · security) | planned |
| `orbit.integrate.nectar_and_stripe_billing_context` | Nectar and Stripe billing context | INTEGRATE-003 | standard or external (+ money · gated · security) | planned |
| `orbit.integrate.happytohelp_help_scout_and_zendesk_account_context` | HappyToHelp, Help Scout and Zendesk account context | INTEGRATE-004 | standard or external (+ gated · security) | planned |
| `orbit.integrate.slack_notice_routing_and_allowed_content` | Slack notice routing and allowed content | INTEGRATE-005 | standard or external (+ gated · security · live) | planned |
| `orbit.integrate.slack_identity_and_single_use_actions` | Slack identity and single-use actions | INTEGRATE-009 | standard or external (+ access · gated) | planned |
| `orbit.integrate.slack_delivery_failures_and_destination_safety` | Slack delivery failures and destination safety | INTEGRATE-010 | standard or external (+ gated · security · live) | planned |
| `orbit.integrate.slack_portable_definitions_and_deletion` | Slack portable definitions and deletion | INTEGRATE-011 | standard or external (+ access · gated · security · destructive · live) | planned |
| `orbit.integrate.quickbooks_online_and_xero_accounting_handoff` | QuickBooks Online and Xero accounting handoff | INTEGRATE-006 | standard or external (+ money · gated · security) | planned |
| `orbit.integrate.mailchimp_audience_and_suppression_handoff` | Mailchimp audience and suppression handoff | INTEGRATE-007 | standard or external (+ gated · security) | planned |
| `orbit.integrate.buoy_post_sale_handoff` | Buoy post-sale handoff | INTEGRATE-008 | standard or external (+ gated · security) | planned |
| `orbit.enrich.licensed_enrichment_and_change_signals` | Licensed enrichment and change signals | ENRICH-001 | standard or external (+ money · sensitive) | planned |
| `orbit.api.versioned_public_record_api` | Versioned public record API | API-001 | standard or external (+ destructive) | planned |
| `orbit.api.named_api_credential_lifecycle` | Named API credential lifecycle | API-002 | access · security | planned |
| `orbit.api.outgoing_webhooks_and_safe_replay` | Outgoing webhooks and safe replay | API-003 | standard or external (+ security) | planned |
| `orbit.data.full_target_portability_privacy_and_audit` | Full-target portability, privacy and audit | DATA-003 | standard or sensitive (+ destructive · external) | planned |
| `orbit.agent.keep_the_customer_graph_current_with_evidence` | Keep the customer graph current with evidence | AGENT-001 | standard or external (+ money · commitment · sensitive) | planned |
| `orbit.agent.explain_stalled_deals_and_contradictory_commitments` | Explain stalled deals and contradictory commitments | AGENT-002 | standard or external (+ money · commitment · sensitive) | planned |
| `orbit.agent.follow_the_next_action_through_to_a_customer_outcome` | Follow the next action through to a customer outcome | AGENT-003 | standard or external (+ money · commitment · sensitive) | planned |
| `orbit.agent.controlled_research_and_workflow_evidence` | Controlled research and workflow evidence | AGENT-004 | standard or external (+ money · commitment · sensitive · access) | planned |
| `orbit.agent.licensed_research_adapters_and_bounded_spend` | Licensed research adapters and bounded spend | AGENT-005 | standard or external (+ money · sensitive · access · security) | planned |

**Resources.** `orbit://contacts/{id}`, `orbit://companies/{id}`, `orbit://deals/{id}`, `orbit://signals/{id}`, `orbit://activities/{id}`, `orbit://tasks/{id}`, `orbit://messages/{id}`, `orbit://sequences/{id}`, `orbit://workflows/{id}`, `orbit://reports/{id}`, `orbit://quotes/{id}` and `orbit://files/{id}`.

**Events.** Record and association changes; signal.received; deal.stage_changed; task.due; message.outcome; sequence.exited; quote.decided; handoff.accepted; provider.deletion_updated.

**Prompts.** Keep the customer graph current (AGENT-001), explain a stalled deal (AGENT-002), follow an obligation (AGENT-003), research a selected account (AGENT-004, AGENT-005), prepare today's queue (BRIEF-001, OPP-006) and hand a won deal to Buoy (INTEGRATE-008).

**Not tools, and why.** TEAM-001: An installation's authorization model, applied by every action. TEAM-003: An installation's workspace and timezone configuration, exposed through settings tools. PUBLIC-001: A person's public information page. PUBLIC-002: A person's interactive fictional demo screen. PUBLIC-003: An installation readiness/sign-in screen for a person. PUBLIC-004: A person's own sign-in, confirmation and identity-provider screen. MOBILE-001: Device-only native app, offline and push behavior; server-side sales jobs retain tools. OPS-001: Installation and provider setup facts; provider consent kept for a person is a gated handoff. BOUNDARY-001: An installation's product boundaries and cross-product qualification journey. MIGRATE-001: Connecting a HubSpot account and reading it, which the owner does. MIGRATE-002: Connecting a Pipedrive account and reading it, which the owner does. MIGRATE-003: The Salesforce migration/import door.

**Limits.** The installation's documented capacity limits bound request rate, input size and transferred bytes. The company's policy sets business thresholds and provider-spend caps, including no cap.

**Handoffs.** Listen for signed booking, support, call, payment and customer-success events. Emit cited sales changes, won-deal context, missing-account questions and handoff outcomes to the appropriate specialist.


#### SURFACE-001 — Registry and complete sales jobs

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-002, BASE-AGENT-006, BASE-AGENT-013 · *Rules:* D-3

**Requirement.** The action registry exposes the sales jobs and Core coverage in this table; existing selected-record delegation remains distinct until the complete MCP surface is implemented.

**Acceptance.**
1. Compare the registry’s jobs, Core ids and concrete non-tool reasons with this table, including every split part.
2. Run the Base conformance journey on Orbit’s own customer, deal, message, sequence and integration fixtures.

#### SURFACE-002 — Internal sales work

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-006 · *Rules:* D-3

**Requirement.** Reversible CRM, task, draft and research-finding operations compute standard from their actual effect.

**Acceptance.**
1. Compute standard for a reversible deal move, task, draft, owner-neutral field update and Undo; read item counts.
2. Text or an argument claiming a different class changes none of those computed facts.

#### SURFACE-003 — Customer and provider exposure

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-006 · *Rules:* D-3

**Requirement.** Outside mail, published forms, tracking, exports/shares and provider requests compute external from their destinations, including AI draft/summary inputs and provider-deletion requests during erasure.

**Acceptance.**
1. Exercise internal, known, new and public counterparties and exact external recipient counts, including a move that exposes previously internal data, AI draft/summary inputs and tracked provider-deletion requests.
2. A record claiming that an outside destination is internal leaves its computed class unchanged.

#### SURFACE-004 — Money and commitments

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-006 · *Rules:* D-3

**Requirement.** Paid enrichment and financial actions compute money; binding quotes, signatures and commercial decisions compute commitment independently from ordinary deal estimates.

**Acceptance.**
1. Compute amount, currency and counterparty for enrichment and payment/invoice calls.
2. Compute version, value and counterparty for an accepted quote/signature; a nonbinding forecast estimate stays standard.

#### SURFACE-005 — Provider person-only steps

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-006, BASE-AGENT-008 · *Rules:* D-3

**Requirement.** Provider consent, verification and hosted checkout compute gated from that provider’s actual step.

**Acceptance.**
1. Exercise each declared provider-person step, including Gmail/Microsoft 365 send authorization, QuickBooks Online/Xero connection consent and a provider response that newly requires a person; report provider and step.
2. Use a supported company-credential/API route and apply its classes under the company’s policy.

#### SURFACE-006 — Access and protective settings

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-005, BASE-AGENT-006 · *Rules:* D-3

**Requirement.** Team, membership and record/application/agent grants compute access; protective connection changes and credential handling compute security, including authenticated research-adapter setup.

**Acceptance.**
1. Compute widening/narrowing and people for team, user and record/application/agent grant changes, including research-tool allowlists and authenticated adapter enablement.
2. Compute setting/provider for entering, sealing, rotating and revoking provider tokens, signing secrets, private capture addresses and authenticated adapter credentials, and for protective settings; Orbit’s own sales examples retain the Base self-escalation rule.

#### SURFACE-007 — Irreversible and sensitive data

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-006 · *Rules:* D-3

**Requirement.** Any deletion or erasure that cannot be undone in Orbit computes destructive; regulated data computes sensitive only when the actual permitted content contains that data.

**Acceptance.**
1. Compute affected item count for irreversible manual-entry, pipeline/stage and saved-report/snapshot deletion, refused-form payload erasure, and contact/file/recording/transcript erasure (including provider copies); keep reversible Undo standard.
2. Compute record count and kind for regulated identifiers in an attachment or transcript, while ordinary contact data does not acquire an invented sensitive label.

#### SURFACE-008 — Running automation

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-006 · *Rules:* D-3

**Requirement.** Changing active workflows or provider routing computes live for the affected running service.

**Acceptance.**
1. Compute installation and workflow/route facts on activation and route changes, including Slack channel/event routing that changes running notice delivery.
2. Changing a draft definition without changing running behavior remains standard.

#### SURFACE-009 — Saved sales actions under company policy

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-007, BASE-AGENT-008 · *Rules:* D-3

**Requirement.** Orbit retains exact content, recipients, attachments, opt-out/tracking state and commercial versions when a policy-held sales action is saved.

**Acceptance.**
1. Under the held company policy approve the exact saved customer message, change one merge field and see a new saved revision needed.
2. Under the all-autonomous company policy the same permitted external and commitment jobs run without a person’s approval, while preserving their truthful actor and exact saved content.

#### SURFACE-010 — Sales events and handoffs

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-003, BASE-AGENT-010 · *Rules:* D-3

**Requirement.** Sales resources and events preserve links between customers, deals, obligations, messages and receiving products.

**Acceptance.**
1. Read each declared sales resource and follow tool links to the changed record.
2. Follow booking, reply, stage, quote and Buoy handoff outcomes by the same event identity across the supported channels.

#### SURFACE-011 — Sales overview and provider spend

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-009, BASE-AGENT-011 · *Rules:* D-3

**Requirement.** The Orbit overview reconciles sales calls, class facts, policy decisions and provider cost with the same fixture week.

**Acceptance.**
1. Reconcile customer messages, binding quotes, financial/provider work and internal task calls by class and decision.
2. Read reserved/actual provider cost, explicit company caps or no cap, and the review/approval/handoff entries the policy actually produced.

#### SURFACE-012 — Embedded sales agents

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-002, BASE-AGENT-007 · *Rules:* D-3

**Requirement.** Embedded graph maintenance, deal-risk, follow-up and research use the same registry and policy decision as the outside specialist.

**Acceptance.**
1. Run AGENT-001 through AGENT-005 against the same records through embedded and outside calls and compare sales state, outcomes and decisions.
2. Under held and all-autonomous company policies, untrusted transcript/mail/tool evidence cannot change class facts, scope or decision rules.

#### SURFACE-013 — Stranger specialist’s seeded week

*Tier:* Agent surface · *From:* new · *Cites:* BASE-AGENT-013 · *Rules:* D-3 · *Register:* R-12

**Requirement.** Given only the installation URL, a stranger sales agent completes a seeded week through MCP under two company policies.

**Acceptance.**
1. Under an all-autonomous company policy, link arrivals, update a customer graph, explain a stalled deal, follow a promise, send permitted follow-up and hand a won USD deal to Buoy with no policy wait or refusal.
2. Repeat under the held company policy: standard enters review and each other used class waits for the person the policy names, then runs once on that person’s approval.
3. Compare records, sales outcomes, events, attributions, spend and the overview for both runs; class decisions equal the policy in force.

## Push further

#### PROSPECT-008 — Research and contact through Orbit MCP

*Tier:* Agent surface · *Cites:* BASE-AGENT-002, BASE-AGENT-003, BASE-AGENT-005, BASE-AGENT-006, BASE-AGENT-007, BASE-AGENT-008, BASE-AGENT-009, BASE-AGENT-010, BASE-AGENT-011, BASE-AGENT-012, SURFACE-009, SURFACE-010, SURFACE-011 · *Rules:* D-1, D-2, D-3

**Requirement.** Use Orbit's single MCP door and the same saved actions the seller uses for the jobs below. Each call acts for a named person and carries the server-calculated risk classes for the action and data. Company policy decides disposition. Where the MCP door lacks a permissible provider step, the agent uses an eligible interface while keeping the shared eligibility and evidence controls. A person gets only the provider- or capability-reserved step in PROSPECT-004. The receipt identifies who actually acted.

| Job | Core served | Risk classes it can carry |
| --- | --- | --- |
| Find and save a shortlist, claim or reassign a case within the current role | PROSPECT-001 | standard, sensitive |
| Preview and run evidence gathering, attach or refresh a cited claim through licensed research | PROSPECT-002 | standard, sensitive, external, money |
| Prepare, read and revise an exact first-touch draft, and execute eligible one-to-one contact through existing sales actions | PROSPECT-003 | standard, sensitive, external, live |
| Verify route eligibility and prepare, inspect, defer or withdraw a person-reserved step | PROSPECT-004 | standard, sensitive, gated |
| Read readiness, record a scoped stop or reconcile an unresolved effect through its source evidence | PROSPECT-005 | standard, sensitive, external |
| Preview and load outside sends and stops for comparison with the plan | RECORD-012, PROSPECT-006 | standard |
| Independently check and reconcile a touch, act on an eligible reply, or link an attributed meeting or opportunity outcome | PROSPECT-006 | standard, sensitive, external, commitment |
| Preview, commit, undo or export a permitted migration | PROSPECT-007 | standard, sensitive, destructive |

Expose case, evidence and handoff resources with the existing role checks. Publish Orbit events for changed evidence, readiness or stop, and reconciled outcome under the existing event surface. A prospect-research prompt can reference the target buyer and permitted evidence. Accept a current revision or idempotency key on writes as appropriate. Access, Pause and research budgets follow the existing Base duties.

**Acceptance.**

1. A customer-authorized agent takes a selected account through research, eligible first contact, verification and follow-through under its named sponsor. On a provider-reserved route the agent prepares the exact remaining step and resumes after it, using a permitted read or an attributed report. Compare evidence and attribution with the browser's timeline.
2. Exercise the same eligible external email under a company rule that permits it directly and one that calls for review. Check the exact snapshot in both cases. Race a recorded stop or revocation with a stale call or repeat key, and verify truthful outcome, no widening of access and no second external effect.
3. Under the existing prospects:write grant and import controls, preview a send log without changing customer records. Compare its row reports, stop rows and counts with the operator's page. Check that a repeat load preserves the stored reading, including older readings without stop and reply counts. Read blocked separately from earlier sends with prospects:read.

### Push further

#### PROSPECT-009 — Qualified commercial discovery sources

*Tier:* Later · *Cites:* ENRICH-001, AGENT-005, BASE-DATA-004 · *Rules:* D-1, D-2, D-3

**Requirement.** Add licensed discovery of new accounts and authorized contact data through selected provider connectors, with source-specific display, retention, downstream-use, cost and erasure treatment. Preserve the case's usable owned evidence if a supplier changes entitlement.

**Acceptance.**

1. Compare two contracted sources on the same account, reconcile actual spend and disputed identities, revoke one supplier and verify that stale or nonportable provider material is removed from use while the buyer's permitted case history and suppressions remain.


#### AGENT-001 — Keep the customer graph current with evidence

*Tier:* Core · *Cites:* BASE-AGENT-002, BASE-AGENT-003, BASE-AGENT-005, BASE-AGENT-006, BASE-AGENT-007, BASE-AGENT-011 · *Rules:* D-2, D-3

**Requirement.** On an authorized schedule the agent compares allowed inbox/calendar conversations, consented call transcripts, native records and licensed enrichment against the customer graph. It proposes contact/company relationships, stakeholder roles, field corrections, amount/stage/close-date and next-step updates with exact message lines or transcript timestamps, source freshness and observed-versus-inferred labels. Missing decision-makers and contradictory identity remain questions, not invented contacts. Internal reversible graph changes carry standard; a binding commercial decision adds commitment and data leaving the business adds external. The company's policy decides each call, including whether a person accepts, edits or declines a held update; current-state guards remain. Normalization never creates contactability. Every proposal, decline and approved write has an attributable history and can be inspected without granting the agent broader access.

**Acceptance.**
1. Under the held company policy, authorize one account, introduce a job change and contradictory spoken/written commitment, inspect cited proposals and missing decision-maker question, change a field before acceptance and require conflict; accept another, decline one, revoke the source and erase/replay without re-creation.

#### AGENT-002 — Explain stalled deals and contradictory commitments

*Tier:* Core · *Cites:* BASE-AGENT-002, BASE-AGENT-003, BASE-AGENT-005, BASE-AGENT-006, BASE-AGENT-007, BASE-AGENT-011 · *Rules:* D-2, D-3

**Requirement.** The agent joins authorized stage history, actual customer replies, decision-maker coverage, task/quote commitments and call evidence to flag a stalled or risky deal. It shows the exact missed promise, conflicting date/price or absent stakeholder, separates observations from inference, and proposes a concrete next experiment or assigned task. Evidence conflicts remain visible. An agent's reversible CRM update carries standard and a binding commercial decision adds commitment; the company's policy decides whether a manager approves it. Owners can dismiss a finding with a reason or adjust the rule; a confidence score alone cannot move a deal. A missing stakeholder means no contact is recorded in that role on the deal. The agent shows recorded roles as observations; any suggested stakeholder is a labelled inference with its source and its filing as a recorded role carries standard, decided by the company's policy. Risk sources are the stage's last change against its stale interval, genuine customer replies, provider open reports (labelled inferred), recorded stakeholder roles, overdue internal next actions, assigned tasks and unanswered replies, mutual commitments, the next step and logged calls, meetings and notes. The decision-maker role is required by default, and owners change a deal's required roles with an attributed reason. Conflicting recorded dates and prices come from a previewed AI check that sends only those recorded lines; every conflict must quote two lines exactly or the whole result fails, and without AI the check shows as unavailable. Findings, dismissals and approved tasks never change stage, amount, close date, forecast, stakeholders or commitments and send nothing; under the held company policy the owner acts as approving manager until TEAM-005. QUOTE-001 adds quote dates and prices, and CALL-002 transcript evidence, as risk sources before they ship. QUOTE-001 repeats this with contradictory quote dates, and CALL-002 with transcript evidence, before they ship.

**Acceptance.**
1. Use deals with reported opens but no reply, no recorded decision-maker, an overdue promise and task, a deal past its stage's stale interval and contradictory recorded commitment and call dates; inspect precise cited risk, observation apart from inference and next action at 1440 and 390, reject an AI result whose citation is not an exact recorded quote, dismiss one with a reason and reload, adjust a required role and approve another task, then verify under the held company policy no unapproved stage, amount, close date, stakeholder, commitment, forecast or mail change.

#### AGENT-003 — Follow the next action through to a customer outcome

*Tier:* Core · *Cites:* BASE-AGENT-002, BASE-AGENT-003, BASE-AGENT-005, BASE-AGENT-006, BASE-AGENT-007, BASE-AGENT-011 · *Rules:* D-2, D-3

**Requirement.** For an accepted promise, pending quote, unanswered request or meeting, the agent owns an explicit obligation with human owner, due time, source evidence and stop condition. It prepares a cited draft, call agenda or internal handoff. Customer messages carry external and commercial commitments carry commitment; the company's policy decides each call and any exact-revision approval it asks for. After the action it checks authorized replies, bookings and actual deal-stage movement, distinguishing submission from response and advancement. It follows up at the approved cadence until the specified outcome, an explicit human stop or an actionable failure; it never silently marks an unanswered customer promise complete.

**Acceptance.**
1. Under the held company policy, accept a meeting follow-up obligation, review and approve its exact draft, fail then reconcile its provider outcome, receive a reply without stage movement and inspect the still-open advancement goal; advance the deal or stop explicitly and verify all remaining work exits once.

#### AGENT-004 — Controlled research and workflow evidence

*Tier:* Core · *Cites:* BASE-AGENT-002, BASE-AGENT-003, BASE-AGENT-005, BASE-AGENT-006, BASE-AGENT-007, BASE-AGENT-011 · *Rules:* D-2, D-3

**Requirement.** Admins compose research agents from selected CRM evidence, licensed web research and explicitly allowlisted MCP tools. Each run previews allowed records, destinations, fields, tool permissions, USD token/provider budget, schedule and proposed outputs. Structured cited results feed workflow steps or enrichment proposals under the company's policy, with no hidden expansion of data access. Tool content remains untrusted evidence; a company's policy decides external, money and commitment calls from server-computed facts, never from that content. Revocation stops future reads/effects; failed or schema-invalid output remains failed without fabricated repairs.

**Acceptance.**
1. Under the held company policy, configure a selected-account web/MCP research block with a USD cap, preview its data, return structured citations into a proposed workflow task, inject untrusted instructions and revoke access mid-run; verify only allowed evidence leaves, no external message runs and budget/schema failures remain visible.

#### AGENT-005 — Licensed research adapters and bounded spend

*Tier:* Core · *From:* AGENT-004 · *Cites:* BASE-AGENT-002, BASE-AGENT-003, BASE-AGENT-005, BASE-AGENT-006, BASE-AGENT-007, BASE-AGENT-011 · *Rules:* D-2, D-3 · *Register:* R-8

**Requirement.** administrators may configure selected-account research using OpenAI for structured synthesis, a licensed Brave Search API account for public web discovery, and licensed Clay enrichment only under ENRICH-001’s separately reviewed fields and providers. These selections authorize adapter implementation, not an assertion of entitlement or completed provider qualification. Arbitrary MCP servers are disabled; an administrator may enable a named, authenticated read-only MCP adapter only after documenting its provider license, destination, returned schema and exact tools. Preview the selected records, fields, destinations, schedule, proposed outputs and maximum charge before each approved run definition. The company chooses provider-spend caps in its policy, including no cap; those choices bound provider reservations and retries. Atomically reserve worst-case provider cost before each call, bound tokens and requests, charge retries to the same cap and refuse unknown pricing or exhausted budget. Recheck access before every read, external call and proposed effect; revocation cancels remaining work and invalidates unaccepted output. Results require exact source citations and schema validation; reversible internal proposals and tasks carry standard, and the company's policy decides their disposition. A research definition alone grants no message, purchase or commercial authority; external, money and commitment calls follow the company's policy and recorded resource scope. Protected-network scraping remains outside this research job. Non-US personal data requires recorded purpose and applicable basis with GDPR-style opt-out and erasure handling. Licensing, provider retention and jurisdiction-specific legal qualification remain explicit gaps.

**Acceptance.**
1. Exercise each selected adapter with exact preview and destination assertions, hostile tool instructions, denied records, mid-run revocation, concurrent budget reservations, retries, unknown pricing, invalid schema and unsupported citations; verify visible failure and, under the held company policy, no unapproved external message or commercial change, and no authority restored from an archive.

## Field proof register

| ID | Proof | Clauses | State | Date | Receipt |
| --- | --- | --- | --- | --- | --- |
| R-1 | Google Workspace production-app verification and an authorized real tenant journey. | CAPTURE-010, CAPTURE-011, OUT-013, OPS-001 | not run | | |
| R-2 | Microsoft 365 production consent and an authorized real tenant journey. | CAPTURE-010, CAPTURE-011, OUT-013, OPS-001 | not run | | |
| R-3 | Native iOS App Store and Android store approval and distribution receipts. | MOBILE-001 | not run | | |
| R-4 | Human screen-reader review of operator and public journeys. | MOBILE-001, PUBLIC-001, FORM-001 | not run | | |
| R-5 | A dated VPAT accessibility report. | MOBILE-001, PUBLIC-001, FORM-001 | not run | | |
| R-6 | Real mail, inbound routing and managed-relay delivery qualification using an authorized provider account. | OUT-013, OUT-029, CAPTURE-008, NOTIFY-003 | not run | | |
| R-7 | Twilio and Aircall production accounts, consent/legal qualification and provider recording/deletion qualification. | CALL-001, CALL-002, CALL-003 | not run | | |
| R-8 | Licensed Clay, Brave Search and selected enrichment-provider entitlement, retention and jurisdiction qualification. | ENRICH-001, AGENT-005 | not run | | |
| R-9 | Tracking consent and provider/jurisdiction-specific legal qualification. | OUT-016, OUT-021, OUT-022 | not run | | |
| R-10 | Prospect retention, channel authority and jurisdiction-specific legal qualification. | CAPTURE-012, CAPTURE-013, CAPTURE-014 | not run | | |
| R-11 | Production vendor-account qualification for Zoom, Nectar, Stripe, support, Slack, accounting, Mailchimp, DocuSign and Buoy connections. | INTEGRATE-001, INTEGRATE-002, INTEGRATE-003, INTEGRATE-004, INTEGRATE-005, INTEGRATE-006, INTEGRATE-007, INTEGRATE-008, QUOTE-001 | not run | | |
| R-12 | Published client receipts for Claude, ChatGPT, Codex and Copilot MCP use; real Okta/Entra enterprise-managed authorization. | SURFACE-013 | not run | | |

## Boundaries

- Use evidence from sources the workspace may access and retain. Skip prohibited contact. Keep protected-network scraping, prohibited automation, bulk robocalls, sender impersonation and resale of provider data outside Orbit. Use PROSPECT-004 for the specific step that a channel reserves for a person.
- Keep the one-to-one sales case and outcome in Orbit. Public posting, broadcast campaigns and acquisition attribution belong outside this product.

- Orbit owns the sales CRM job, including calling, sequences, quotes, forecasts, automation and native mobile. It does not become a marketing CMS or ads-attribution suite, customer-success platform, support inbox, booking engine, payment processor, lender, accounting/tax ledger, PSTN carrier or signature trust service.
- Buoy, HappyToHelp, Help Scout, Zendesk, Dial, Calendly, Nectar, Stripe, Mailchimp, QuickBooks Online, Xero, Twilio, Aircall and DocuSign keep their named jobs. A missing provider approval or agreement removes none of Orbit’s promised CRM work.
- US-first means USD defaults, US timezones and daylight-saving behavior, US business/accounting handoffs and explicit quote sales-tax treatment. Broader locales preserve source monetary values.
- A downloaded archive, already delivered mail or a copy retained outside the installation cannot be recalled. External-deletion requests and confirmed outcomes stay distinct.
- Forecasts are sales estimates, never recognized accounting revenue. Product links to Envelope, Pegboard and Porthole make no capability claim.
- The held company policy exercises person-reviewed exact-message sending. The company’s own policy decides agent calls, including customer messages; the contract supplies no disposition preset.

## Homepage claims

| # | Claim | Clauses |
| --- | --- | --- |
| 1 | Your next deal finds you. | OPP-007 |
| 2 | Connect Gmail or Outlook. When a customer replies, Orbit puts that deal in your NOW queue, scores it from real signals, and shows you why. If it can’t tell which deal, it asks you. | OPP-003, OPP-004, OPP-007 |
| 3 | When company policy requires approval, Orbit shows the exact customer email for review before sending. | OUT-001 |
| 4 | 100% free, open source alternative to HubSpot, Pipedrive and Salesforce. | OPS-001, BOUNDARY-001 |
| 5 | Free on your own computer. Put it online with your own Cloudflare account. Run it yourself: no seats, no plans, no fees. MIT licensed to use, change and run. | OPS-001, TEAM-001 |
| 6 | Every score shows its working. Customer replies, meetings and forms add up; older activity counts for less each time a deal is scored. | OPP-003, OPP-004 |
| 7 | Contacts, companies and deals, with your own fields. | RECORD-001 |
| 8 | Each enquiry lands on the right contact. | FORM-003 |
| 9 | A reply cancels what you scheduled for that person. | OUT-007 |
| 10 | A complete archive of your workspace, any time. Restore it into an empty Orbit. | DATA-001, DATA-003 |
| 11 | Keep your current CRM running while you try it. Import a CSV from the tool you use now. | RECORD-008 |
| 12 | Invite your team. Put Orbit online with your own Cloudflare and SendGrid accounts, and everyone sees every customer. | TEAM-001, TEAM-002 |

## Status

Judged from the code and tests at commit `6f772da4e344a4ed1402048626f69401756d1718` (1 November 2026). AI-001, CAPTURE-007, FORECAST-001, PUBLIC-003, RECORD-002 and SIGNAL-009 were restored to done, and the DATA-001, INTEGRATE-005, INTEGRATE-010 and OPP-009 rows rechecked, from the code and tests at commit `c5fef74276b106cc2660384644a851ed9100d831` (2 November 2026) by ct judge ct-judge-orbit-restore-20261102-0815 against push Verify 41398288087. CAPTURE-001, DATA-003, INTEGRATE-005, INTEGRATE-010, OPP-009, OUT-004, RECORD-011, SIGNAL-001 and SIGNAL-002 were restored to done, and the DATA-001, OPP-004 and OUT-012 rows rechecked, from the code and tests at commit `9ae202f6a3ac267dd595ae6de2415647e29cc990` (2 November 2026) by ct judge ct-judge-orbit-assert-20261102-1840 against push Verify 41491239750. BRIEF-003 and BRIEF-004 were proved through native HTTP journeys and the emitted browser journey from code and tests at commit `a4ada5e8ee73af1dd57154b1e11b03cc5ed5816e` (4 November 2026); the only subsequent changes are these status records and their generated counts and source lock. ACTION-004 was proved through native draft, sign-out and email-link routes and the emitted draft editor from code and tests at commit `df220b90772d27a546f0d58d739c90b1d550179d` (5 November 2026); subsequent changes for that proof are its status record, generated counts and source lock.

SIGNAL-008 is proved from the code and tests at commit `cd4240900048e5276f0ec62dae3fe02502a180ad` (4 November 2026); subsequent edits only record its status, generated counts and source lock.

RECORD-023 was proved through the native authorization and grant audit journey and the emitted collaborator journey at 1440 and 390 from code and tests at commit `da0c64983536beb00775fcb524d58bb4e81e8d04` (5 November 2026); the subsequent status update changes only this contract and its source lock.

The prior BRIEF-002 nomination cited native record, handoff, draft approval and cancellation doors at a controlled clock, and the unchanged emitted brief journey at 1440 and 390, from code and tests at commit `c6278cdc4426436585cc929a8e06dc65d350d182` (5 November 2026). CT on 6 November 2026 kept BRIEF-002 partial after reproducing stopped draft promises and the silent reply age cutoff. The repair at `8997ad7e3112fc65ed426845d70a12813ceb8432` resolved both blockers; original-family CT re-gate ct-judge-orbit-brief002-20261105-1500 accepted it on landing and Codex gate sd-orbit-c-f40-fix1-gate-1 passed with follow-ups (6 November 2026). BRIEF-002 is done from the native Today lifecycle and emitted browser journeys; Judged-from `8997ad7e3112fc65ed426845d70a12813ceb8432`.

PUBLIC-002 was proved through its populated native HTTP journey, emitted enabled and disabled documents, and responsive public browser journey from code and tests at commit `d84232880c1b98204334cc67cdcfcca496862e92` (6 November 2026); the subsequent status update changes only this contract and its source lock.

FORM-003 is proved by the native form journey and the emitted hosted, framed and direct forms at 1440 and 390 from code and tests at commit `db0a335d67c95c9d60fe826495ed25745a2b0aec` (8 November 2026); subsequent edits only record its status, evidence, summary counts and source lock.

| Clauses | Done | Partial | Missing | Total |
| --- | ---: | ---: | ---: | ---: |
| Published | 31 | 48 | 0 | 79 |
| Target and push further | 11 | 92 | 32 | 135 |
| All | 42 | 140 | 32 | 214 |

| Clause | Title | Kind | Status | Evidence | Gap |
| --- | --- | --- | --- | --- | --- |
| `PROSPECT-001` | An owned list of qualified accounts | target | partial | `tests/support/prospect-evidence.ts` | The signed agent can list accessible native accounts and linked leads, claim an eligible opportunity and read its owner and evidence. It can add leads from a source it names, with dates and as-of times. Orbit links existing companies by domain, skips known and repeated people and refuses suppressed addresses. The agent reads supply numbers by source (`tests/support/prospect-lead-supply-proof.ts`). Licensed discovery and bulk enrichment remain later. |
| `PROSPECT-002` | Dated evidence for fit and timing | target | partial | `tests/support/prospect-evidence.ts` | Native opportunities retain dated fit and timing claims with provenance, expiry and withdrawal. Independent commercial research remains later. |
| `PROSPECT-003` | Make an eligible first contact | target | partial | `tests/support/prospect-first-contact-proof.ts` | A current published one-to-one enquiry, or the seller's own cited, current fit and email eligibility research on a saved prospect selection, can authorize an exact first email through a configured sender and company policy. Changed selection, expired, withdrawn or conflicting research, and any prior stop, reply, send, email brought from another CRM or open reserved step on the person refuse it. Other contact channels do not authorize this action. |
| `PROSPECT-004` | Hand over only the step that needs a person | target | partial | `tests/support/prospect-first-contact-proof.ts` | Orbit prepares an owner callback only for a current enquiry with a selected phone route. The operator records the conversation outcome separately from signed call evidence. Other channels remain to qualify. |
| `PROSPECT-005` | One reliable stop across prospecting | target | partial | `tests/support/contact-follow-up-stop.ts` | Native email queues and open reserved handoffs stop across eligible competing opportunities on the person’s genuine reply, booking or explicit stop. Sequence execution remains subject to its own acceptance. |
| `PROSPECT-006` | Accountable outcomes in the CRM | target | partial | `tests/agent-door/switch-on.mjs`, `tests/support/prospect-first-contact-proof.ts`, `tests/agent-door/outreach-history.mjs`, `tests/agent-door/form-first.mjs`, `tests/agent-door/form-cohort.mjs`, `tests/agent-door/form-threads.mjs`, `tests/agent-door/form-repeat.mjs`, `tests/agent-door/form-retained.mjs`, `tests/agent-door/supply-reach.mjs`, `tests/agent-door/supply-reply-links.mjs`, `tests/agent-door/mail-cutoff.mjs`, `tests/agent-door/reply-cutoff.mjs`, `tests/agent-door/prospect-conversation.mjs`, `tests/agent-door/conversation-guards.mjs`, `tests/agent-door/conversation-enquiry.mjs` | The signed supply comparison checks paged reply links against retained messages and separates distinct reached, delivered and replying deals from contact-wide activity and linked inbound reports. The signed form cohort separates verified human signals from message credit across repeat enquiries and checks the visible roster and evidence on guarded reads and approval replay. The agent can distinguish sender acceptance and a verified reply in native history. Signed opportunity reads separate contact-wide counts from linked mail in both stores. The built Worker checks exact rendered copy under sensitive policy, recorded receipt clocks, uncertain outcomes, repeated enquiries and restricted access using retained synthetic history. Cutoff reads check late evidence, current stops and approved replay. Conversation tests check separate consent, exact dispatch, delivery uncertainty and verified responses on the open deal. Broader outcomes and channels remain to qualify. |
| `PROSPECT-007` | Portable shortlist and first-touch history | target | partial | `tests/support/current-sales-archive.ts` | Native archive transfer preserves source history and holds unresolved sends and callbacks. Dedicated vendor lists, entitlement mappings and import journeys remain to qualify. |
| `PROSPECT-008` | Research and contact through Orbit MCP | target | partial | `tests/agent-door/switch-on.mjs`, `tests/support/agent-door-proof.ts`, `tests/agent-door/prospect-conversation.mjs`, `tests/agent-door/conversation-guards.mjs`, `tests/agent-door/conversation-enquiry.mjs`, `tests/agent-door/letters.mjs`, `tests/agent-door/whole-thread.mjs` | The signed door exposes shortlist, evidence, eligible first email, callback and native history under company policy. Continuation consent enables an eligible second touch. Separate answer consent also lets the agent answer and write to clients and people who have written back, bound to its review of the complete correspondence and draft. Licensed research and additional contact routes remain to qualify. |
| `PROSPECT-009` | Qualified commercial discovery sources | push-further | missing |  | Licensed discovery integrations remain later. |
| `TEAM-001` | Equal operators | published | partial | `src/core/features/access/service.ts`; `src/core/features/records/routes.ts`; `newtests/t096/collaborator-lifecycle.test.ts` — TEAM-001 signed-in peers use native and shared record actions while collaborators obey fields, grants and lifecycle fences (two emailed full sessions read all three CRM record kinds and private fields, edit through native and shared APIs, manage entries across authors, close and reopen deals, delete another operator’s records; an accepted Guest edits one shared field, forbidden reads and changes preserve records and timelines, revoked shares refuse replay, removal revokes the session; built CRM and shared-record pages at 1440 and 390); `newtests/t096/browser-journeys.test.ts` | Unproved: equality across every workspace action beyond the CRM journey. Existing FORECAST-001, OUT-014 and TEAM-007 authority rules refuse a second active full operator forecast configuration and shared-library writes; private library, report and dashboard audiences also retain feature-specific restrictions under REPORT-001 and REPORT-003, and sign-in policy administration remains owner-only. These authority boundaries require ct reconciliation with TEAM-001 before whole-clause DONE; no access is widened by this evidence change. |
| `TEAM-002` | Management | published | done | `tests/core/local-owner.test.ts` — TEAM-002 PUBLIC-004 owner mailbox changes and setup-owner removal preserve sign-in authority: invitation without unsolicited mail, the invited address requests and confirms its own native link, exact full-operator identity and authenticated Settings access, removal revokes that cookie and refuses new mail, owner-removal refusals, permitted owner self-removal, and invitation and removal audit; `tests/core/today-brief.test.ts`; `src/core/features/settings/repository.ts`; `src/core/features/settings/removal-handover.ts`; `src/core/features/identity/auth.ts` | |
| `TEAM-003` | One workspace | published | partial | `tests/core/records-search.test.ts`; `src/core/features/pipelines/`; `tests/evidence/contract/TEAM-003/` | Unasserted in the carried evidence: persisted US timezone; persisted USD default; persisted working hours; persisted stale intervals; reload reads the settings across records. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `TEAM-004` | Removal handover | published | partial | `src/core/features/settings/removal-handover.ts`; `src/core/features/tasks/handover.ts`; `tests/core/today-brief.test.ts`; `tests/evidence/contract/TEAM-004/` | Unasserted in the carried evidence: delegated handoff unassignment; scheduled-message cancellation; choice recorded for every set; one attributed owner-change entry. Asserted: reviewed task handover; reviewed opportunity handover; revoked session; historical note retains its actor. |
| `RECORD-001` | Core records | published | partial | `src/core/features/records/routes.ts`; `src/core/features/records/repository.ts`; `tests/core/crm-import.test.ts` | Unasserted in the carried evidence: contact create/read through authenticated Records; contact edits persist; company create/read through authenticated Records; company edits persist; USD opportunity create/edit; custom-field values read back; associations read back. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `RECORD-002` | Associations | published | done | Acceptance 1: `tests/core/records-search.test.ts` — RECORD-016 reviewed owners and guarded bulk undo; OPP-009 TEAM-003 RECORD-015 RECORD-002 RECORD-011 RECORD-006 relationships retain history and pipelines move safely and search matches record and timeline text, intersects every opportunity filter and caps the first page; extended `tests/support/buying-context.ts` — exerciseBuyingContext (three contacts and a company on a deal through the Records and relationships routes, the contact and deal company associations changed, every earlier timeline entry still on the deal); extended `tests/support/opportunity-creation.ts` — exerciseOpportunityCreation (the chosen primary recipient read back; invalid selections refused with no records written); push Verify core-3 in shards (batch-11); `src/core/features/relationships/`; `src/core/features/records/repository.ts`; `tests/core/records-merge-review.test.ts`; `tests/evidence/contract/RECORD-002/` | |
| `RECORD-003` | Identity keys | published | partial | `src/core/features/records/routes.ts`; `src/core/features/records/repository.ts`; `tests/core/crm-import.test.ts`; `tests/core/records-search.test.ts` — RECORD-016 reviewed owners and guarded bulk undo; OPP-009 TEAM-003 RECORD-015 RECORD-002 RECORD-011 RECORD-006 relationships retain history and pipelines move safely and search matches record and timeline text, intersects every opportunity filter and caps the first page; `tests/support/company-identity.ts` — exerciseCompanyIdentity: uppercase leading-www company domain readback, normalized company create and PATCH collisions return 409 with the original recordId, and fresh complete Records reads preserve companies, contacts, deals, associations and timeline entries | Unasserted in the carried evidence: case and whitespace contact-email create and edit collisions, including existing identity and no-write results; free-mail keys excluded; keyless record create and edit; keyless records never link automatically. Import and Workbench duplicate proofs remain; guided provider migrations remain MIGRATE-001, MIGRATE-002 and MIGRATE-003; expanded roles retain TEAM-005 qualification and contract-cleanup prerequisites. The RECORD-007 creation-default conflict and every existing plan hold remain outside this slice. |
| `RECORD-004` | Duplicate merge | published | done | `tests/core/records-merge-review.test.ts` — RECORD-004 RECORD-009 matching names across companies remain review-only and native merges refuse missing and stale reviews (acceptance 1: reviewed survivor and conflicting values, stale refusal without writes, stops on either participant after review, both schedules cancelled, associations and both nonempty timelines transferred once, audited retired identity and replay refusal; signed later retired-email ingress read back on the survivor and both deals; native readback preserves existing signals, recommendations and outreach exactly, with no state created by the merge); `tests/e2e/imports.spec.mjs` — RECORD-008 reviewed vendor files and plain CSV import and undo through the responsive native wizard (native duplicate merge before and after a stop, inherited contactability without a choice, retired identity absent; screens at 1440 and 390). | |
| `RECORD-005` | Timeline | published | partial | `src/core/features/records/routes.ts`; `src/core/features/records/repository.ts`; `tests/core/crm-import.test.ts`; `tests/e2e/operator.spec.mjs` — the mobile opportunity timeline shows metadata and orders out-of-order notes with ID ties | Unasserted in the carried evidence: combined mail, meeting, note, stage and owner change, and merge coverage; exact per-entry occurred and recorded times, source and actor. The browser journey asserts native Records and opportunity reads before and after reload and visible note order at 1440 and 390 for late older arrivals and equal-time ID ties; it does not qualify the complete combined journey. |
| `RECORD-006` | Search and views | published | done | `src/core/features/records/repository.ts`; `tests/core/records-search.test.ts`; `tests/performance/records-capacity.ts` |  |
| `RECORD-007` | Ownership | published | partial | `src/core/features/records/routes.ts`; `src/core/features/records/repository.ts`; `tests/core/crm-import.test.ts`; `tests/core/records-search.test.ts` | Unasserted in the carried evidence: assign owner; reassign owner; unassign owner; owner persists after reload; attributed timeline entry; score unchanged. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `RECORD-008` | Import | published | done | `tests/core/crm-import.test.ts` — RECORD-008 vendor exports and generic spreadsheets dry-run, reconcile, re-import and undo through current operator routes (acceptance 1: saved previews without writes, native contacts and associations, deal values, inert notes, unchanged replay, changed source identity refused with the native graph unchanged, persisted database restart retaining the same review, job, checkpoint, batches and effect identities, completion without duplicates, and independent stops through undo); RECORD-008 stops block exact approved sends; undo preserves edits and independent stops, authority and malformed mapping fail closed (suppression before customer creation and sending, malformed suppression refusal, native edits and current session authority); RECORD-008 a failed native batch keeps suppression effective; revoked grants and another actor cannot publish retained plans; RECORD-008 a contact arriving after review fences every creation and send until undo; missing permission stays held. `tests/core/crm-import-erasure.test.ts` — RECORD-008 DATA-002 T-098 erasure removes imported personal data from native records, search, archives and decoded custody while preserving later company edits (erased source review cannot replay). `tests/e2e/imports.spec.mjs` — RECORD-008 reviewed vendor files and plain CSV import and undo through the responsive native wizard (mapped native wizard, visible row results and undo at 1440 and 390). | |
| `RECORD-009` | Duplicate candidates | published | partial | `src/core/features/records/import-merge.ts`; `tests/core/records-merge-review.test.ts` | Unasserted in the carried evidence: keyless candidate listed. Asserted: same-name contacts across companies listed; same-name companies listed; review changes no records; chosen merge retires exactly one record. |
| `RECORD-010` | Manual entries | published | partial | `src/core/features/records/manual.ts`; `tests/core/today-brief.test.ts` — BRIEF-004 RECORD-010 RECORD-017 RECORD-023 OUT-001 a booked meeting gets a cited plan (extended by `tests/support/manual-meeting.ts` — exerciseManualMeeting: two full operators create, edit, freshly read and delete a manual meeting with exact time, duration, attending identities and original author; attributed deletion trace; unchanged score, band and complete draft and outbound inventories); `tests/rer/operator-actions.test.mjs` — BASE-PUBLIC-003 T099 native keyboard navigation, form validation, dialog focus and reviewed record changes (extended by `tests/rer/operator-manual-meeting.mjs` — exerciseManualMeeting: native meeting creation, another full operator's edit and confirmed deletion, fresh field and author readback, edit and delete screens at 1440 and 390) | Unqualified remainder: call editing; remaining combinations of entry kinds and record kinds; duration and attendee editing controls; mentions and attachments under RECORD-017 and RECORD-018; provider activity qualification. Existing three-kind creation, note creation, editing and deletion, call creation and deletion, and note and call independence remain credited. The selected manual meeting lifecycle, retained fields and author, attributed deletion and score and mail independence are asserted by the named journeys. No clause-specific hold is released. |
| `RECORD-011` | Related records | published | done | Acceptance 1: `tests/core/records-search.test.ts` — RECORD-016 reviewed owners and guarded bulk undo; OPP-009 TEAM-003 RECORD-015 RECORD-002 RECORD-011 RECORD-006 relationships retain history and pipelines move safely and search matches record and timeline text, intersects every opportunity filter and caps the first page; extended `tests/support/buying-context.ts` — exerciseBuyingContext (a contact's primary company and the deal's company moved through the relationships and Records routes, then the companies, the contact and the deal read again: the old company's open value is 0, the new company lists the deal with its owner and an open-value total equal to the deal's value, the contact lists the deal, and both list it with the deal record's own stage); push Verify core-3 in shards (batch-12); `src/core/features/records/repository.ts`; `src/core/features/operator/ui/records-page.tsx`; `tests/evidence/contract/RECORD-011/` |  |
| `RECORD-012` | Contactability | published | done | `tests/agent-door/switch-on.mjs` — send-log stops, moved contacts, erasure, waiting drafts and removal, `src/core/features/records/suppression.ts`; `src/core/features/records/repository.ts`; `src/core/features/outreach/stops.ts`; `tests/launch-runtime/stops-everywhere.test.ts`; `tests/core/launch-suppression.test.ts` — RECORD-012 DATA-002 manual contacts start contactable; suppression survives ordinary edits, erasure, normalized recreation, and workbench creation; only reviewed native clear permits future review; RECORD-012 concurrent stop dominates stale edit; merge preserves both recipients and clear never resurrects a schedule; `tests/core/outreach-limits.test.ts` — OUT-007 OUT-009 OUT-012 a signed provider unsubscribe stops the recipient and schedule within sixty seconds and returns the opportunity to NOW once; `tests/core/signals-outreach.test.ts` — OUT-017 record mail preserves exact approval, sender promises, custody and OUT-004 header-only reply matching; OUT-007 OUT-009 SEQUENCE-002 stage move, close and genuine reply end scheduled follow-up atomically; automatic reply and open report do not; OUT-002 OUT-007 temporary provider blocks do not permanently suppress a contact; permanent bounces do | |
| `RECORD-013` | Deletion | published | partial | `src/core/features/records/data.ts`; `tests/core/records-complete.test.ts`; `tests/core/contact-erasure.test.ts` | Unasserted in the carried evidence: deletion confirmation enforced; company deletion detaches contacts; company deletion detaches opportunities. Asserted: deal deletion preserves sent history; contact deletion erases mail and linked signals. |
| `SIGNAL-001` | Ingestion | published | done | Acceptance 1: `tests/core/signals-outreach.test.ts` — SIGNAL-001 SIGNAL-003 SIGNAL-004 SIGNAL-007 SIGNAL-008 signed replay-safe ingestion links exact identity; unauthorized and anonymous tracking write nothing (a signed configured-source event posted twice at once through its ingestion route answers 201 with one signal ID; the Records routes for the linked contact and opportunity each show that signal once in their timeline as email.replied, read within ten seconds of the POST; one stored signal for the source); push Verify core-6 in shards (batch-9); `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts` |  |
| `SIGNAL-002` | Signal types | published | done | Acceptance 1: `tests/core/signals-outreach.test.ts` — SIGNAL-002 SIGNAL-006 standard and source-namespaced types are isolated; inferred evidence cannot create a deal, high band or action (every standard type and a type namespaced to the posting source answer 201 through the signed ingestion route, with six standard types stored as observed and email.opened and page.viewed read back on the contact timeline through Records; another source's namespace and an unknown type answer 400, also when the event names a record, and leave no signal and no timeline entry); push Verify core-6 in shards (batch-9); `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts` |  |
| `SIGNAL-003` | Idempotency | published | partial | `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: replay after restart. Asserted: concurrent delivery returns one identity; one persisted effect; changed payload returns conflict. |
| `SIGNAL-004` | Linking | published | partial | `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: ambiguous identity held; exactly one evaluation after link. Asserted: exact identity affects the intended deal; unknown identity held; one manual link allowed; linked timeline retains event time. |
| `SIGNAL-005` | Event time | published | partial | `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: history sorted around newer evidence; fresh evaluation after late event; later-written fields not overwritten. Asserted: older event retains occurred time. |
| `SIGNAL-006` | Evidence confidence | published | done | `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`: SIGNAL-002 SIGNAL-006 standard and source-namespaced types are isolated; inferred evidence cannot create a deal, high band or action. Signed ingestion and authenticated Records prove observed classification, accepted inferred contact history, unchanged complete opportunity identities after delivery and replay, the inferred band ceiling and no current recommendation. |  |
| `SIGNAL-007` | No tracking | published | partial | `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: no tracking script/pixel/cookie in public assets/network; identity-free chat held; unsupported identity absent from customer history. Asserted: identity-free page view held. |
| `SIGNAL-008` | Ingestion failure | published | done | Acceptance 1: `tests/core/signals-outreach.test.ts` — SIGNAL-001 SIGNAL-003 SIGNAL-004 SIGNAL-007 SIGNAL-008 signed replay-safe ingestion links exact identity; unauthorized and anonymous tracking write nothing (missing and invalid signatures return 401, an unconfigured source returns 403, oversized input returns 413, all with unchanged domain rows; concurrent signed delivery, payload conflict diagnostics and authenticated source readback); SIGNAL-004 SIGNAL-005 SIGNAL-008 unlinked review evaluates once and a persistence failure rolls back all signal effects (signed POST returns 503 after a late database trigger fault, preserves full signal, link, timeline, evaluation, contribution, recommendation, notification and opportunity inventories plus authenticated record and inbox reads, then the same event succeeds once after fault removal and replay changes nothing); `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts` |  |
| `SIGNAL-009` | Signed sources | published | done | Acceptance 1: `tests/core/source-onboarding.test.ts` — NOTIFY-003 opt-in personal mention DMs recheck identity and access, withdraw on deletion and hold uncertainty; REPORT-004 explicitly enabled Slack schedules respect DST, hold uncertainty and never resume; email stays paused; INTEGRATE-005 INTEGRATE-009 INTEGRATE-010 INTEGRATE-011 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions; BOUNDARY-001 current USD sales journey respects product boundaries and exposes unresolved provider setup; SIGNAL-001 SIGNAL-009 OPP-004 OPP-007 OUT-001 source onboarding authenticates inert connection tests, ranks real evidence and preserves customer reply through reviewed send (the signed source door accepts a valid signature, refuses the old secret after rotation and then accepts the same event under the new secret; source routes refuse anonymous, foreign-installation and cross-origin requests); SIGNAL-009 source rotation and disabling atomically refuse an already streaming signed event (rotate, disable and remove refuse signed, Cal.com, Calendly and bearer automation requests with 403 and no signal, link, timeline or scoring change); `tests/core/signals-outreach.test.ts` — BASE-OPS-003 OUT-002 OUT-005 signed provider delivery is verified and idempotent; SIGNAL-009 shared provider relay authenticates destination HMAC and refuses modified events; `tests/core/capture-boundaries.test.ts` — CAPTURE-003 CAPTURE-005 OUT-001 OUT-007 ACTION-005 RECORD-012 SIGNAL-009 a captured reply stops outreach at once while its proposals wait; capture never drafts, sends or makes anyone contactable, and only an operator session may capture (a signature or bearer secret is no capture authority and writes nothing); `tests/rer/onboarding.test.mjs` — SIGNAL-001 SIGNAL-009 PUBLIC-002 OUT-001 first hour through native rer sign-in and exact rendered recipes at 1440 and at 390 (extended `tests/rer/source-recipes.mjs` — exerciseAutomationRecipe: HTTPS bearer automation accepted once and replay-safe, missing or wrong bearer refused with 401, disabled source refused with 403 and one signal kept); `tests/rer/operator-desktop.test.mjs` — BASE-PUBLIC-003 T099 native operator routes and expanded data views at 1440px (extended `tests/rer/source-recipes.mjs` — exerciseSourceRemoval: a bearer event accepted, the source removed in the browser, a later bearer event refused with 403 and the deal unchanged); push Verify core-3 in shards (batch-11), core-6 in shards (batch-9), core-5 in shards (batch-0), rer-checkouts in shards (batch-13) and rer-operator-desktop in shards (batch-14); `src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts` | |
| `CAPTURE-001` | File capture | published | done | Acceptance 1: `tests/core/capture-intake.test.ts` — CAPTURE-001 CAPTURE-002 CAPTURE-003 SIGNAL-003 OUT-004 RECORD-012 an mbox and calendar files become signals with their evidence; replay, threading, delivery reports and private mail behave as the contract says (mail and calendar files uploaded through the Capture import route; a replay changes nothing; a changed copy is refused as a conflict and recorded on the capture source; each signal keeps its original headers and body; a missing Date is reported by name, and a missing Message-ID, a missing calendar UID and an unknown time zone are each reported by name and store no signal, captured item, timeline entry or proposal); `tests/e2e/capture.spec.mjs` — CAPTURE-001 CAPTURE-004 an operator adds a mailbox and calendar files, reviews the proposals and opens the account at 1440 and 390; push Verify core-4 in shards (batch-2) and runtime-browser in shards (batch-13); `src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts` |  |
| `CAPTURE-002` | Known participants only | published | done | `src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-intake.test.ts` |  |
| `CAPTURE-003` | What capture applies at once | published | partial | `src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-intake.test.ts` | Unasserted in the carried evidence: booked meeting cancels scheduled work; drafts staled atomically; automatic reply stops no scheduled work. Asserted: threaded reply linked; permanent bounce stops contact. |
| `CAPTURE-004` | Reviewed proposals | published | done | `src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts` |  |
| `CAPTURE-005` | Human boundary | published | partial | `src/core/features/capture/providers/oauth.ts`; `tests/core/capture-providers.test.ts`; `tests/core/capture-boundaries.test.ts` | Unasserted in the carried evidence: delegation credential refused; address-only intake works; proposed new contact stays blocked. Asserted: native intake works; collaborator intake refused; source signature refused. |
| `CAPTURE-006` | Capture sources | published | partial | `src/core/features/capture/providers/service.ts`; `tests/core/capture-providers.test.ts`; `tests/core/capture-connector.test.ts` | Unasserted in the carried evidence: Google adapter read; Microsoft adapter read; selected folders/calendars. Asserted: interruption before cursor commit; resumed cursor and deduplication; revoke halts reads and preserves records; reconnect restores capture; disconnect removes credential; visible error reason. |
| `CAPTURE-007` | Captured data | published | done | Acceptance 1: `tests/core/capture-data.test.ts` — DATA-003 current sales capabilities round-trip without authority and erase across public reads (captured originals, proposals and sources exported through Records and restored equivalently; no source credential in the archive or the restored installation); `tests/core/capture-erasure.test.ts` — CAPTURE-007 DATA-002 BASE-DATA-003 erasing a contact erases their captured originals and proposals; the audit trail keeps counts and anonymous replay proofs; CAPTURE-007 DATA-002 erased provider originals stay erased after expired history, crashes and reconnect while new evidence remains eligible; CAPTURE-007 DATA-002 erasure fences an already-resolved capture commit and its later replay; `tests/core/capture-replay-archive.test.ts` — CAPTURE-007 DATA-002 both archive paths carry anonymous replay barriers and Records restore retains destination erasure history; push Verify core-7 in shards (batch-1), core-8 in shards (batch-15) and core-9 in shards (batch-10); `src/core/features/capture/privacy.ts`; `tests/core/capture-upgrade.test.ts` | |
| `CAPTURE-008` | Orbit address | published | partial | `tests/core/capture-no-console.test.ts` | Unasserted in the carried evidence: oversized mail counted; oversized content not retained. Asserted: private tagged address created; tag rotation differs; exact envelope tag accepted; wrong envelope tag stores no signal; forwarded/BCC mail captured; Gmail confirmation read back. |
| `CAPTURE-009` | Calendar link | published | partial | `tests/core/capture-no-console.test.ts` | Unasserted in the carried evidence: calendar link validated; clock advancement refreshes; event changes deduplicate; event cancellation retained; original event times retained. Asserted: broken link halts with reason. |
| `OPP-001` | Lifecycle | published | partial | `src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts` — "OUT-007 OUT-009 SEQUENCE-002 stage move, close and genuine reply end scheduled follow-up atomically; automatic reply and open report do not" (fresh authenticated won-close reason readback) | Unasserted in the carried evidence: lost close retains reason; closing operator and time; later evidence never silently reopens; explicit reopen restores correct queue; stage and owner remain unchanged on reopening; history records every lifecycle transition. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `OPP-002` | Independent state | published | partial | `src/core/features/records/repository.ts`; `tests/e2e/operator.spec.mjs` | Unasserted in the carried evidence: stage/owner changes preserve independent fields. Asserted: lifecycle independently visible; stage independently visible; owner independently visible; score independently visible; band independently visible; queue independently visible. |
| `OPP-003` | Evaluation | published | partial | `src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts`; `src/core/features/workbench/policies.ts`; `src/core/features/records/repository.ts` | Unasserted in the carried evidence: band; contribution values; policy version; decay; closed-deal exclusion. Asserted: computed score after signal. |
| `OPP-004` | Explainability | published | partial | `tests/e2e/operator.spec.mjs` — OPP-004 — the mobile detail renders current score evidence and recommendation reason; push Verify runtime-browser in shards (batch-13); `src/core/features/opportunities/repository.ts`; `src/core/features/operator/ui/record/next-action.tsx`; `src/core/features/operator/ui/record/recorded-details.tsx` | Not reachable in the product, so unasserted: following each contribution to its source evidence. A contribution in the deal's Why this is first list has no link or visible signal ID, Recorded details lists each signal's subject, kind, source and linking basis without ids, and no route serves a signal's source evidence; `tests/e2e/operator.spec.mjs` resolves each contribution's signal ID from the opportunity API inside the test and then finds its Recorded details line by subject text. Asserted at 390 and 1440 in the browser: every contribution shown with its signal subject, type, signed points and source; the current recommendation's reason and next action beside them; each contributing signal's Recorded details line names its source and how it was linked. |
| `OPP-005` | Evaluation failure | published | done | `src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts` |  |
| `OPP-006` | NOW ordering | published | partial | `src/core/features/opportunities/repository.ts`; `tests/e2e/operator.spec.mjs` | Unasserted in the carried evidence: tied NOW order; rep filter; stage filter; band filter; ordering persists after reload. Asserted: untied NOW order. |
| `OPP-007` | Queue entry | published | partial | `src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts`; `tests/core/request-scheduling.test.ts` — a fresh hosted schedule sends once through ordinary requests racing Cron, and due follow-ups return to NOW (a distinct Records-created open deal with an explicit null owner is read outside NOW before its expected close deadline; crossing that deadline through ordinary requests racing and repeating hosted timers yields one explained NOW entry and one timer-sourced feature transition with no human actor, preserving score, band, owner, stage and lifecycle) | Unasserted in the carried evidence: stale clock; genuine five-working-day awaiting-response deadline construction in the workspace timezone; complete form, reply, booking and failure reason and transition reconciliation; all NEXT and removal paths; the complete event matrix and one transition per triggering event beyond the close-deadline case. Asserted: close clock and its single explained transition; failed-send NOW reason. |
| `OPP-008` | Manual completion | published | partial | `src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: skip retains historical recommendation; no message sent. Asserted: manual completion changes queue; only new recommendation gets a new identity. |
| `OPP-009` | Pipeline stages | published | done | Acceptance 1: `tests/core/records-search.test.ts` — RECORD-016 reviewed owners and guarded bulk undo; OPP-009 TEAM-003 RECORD-015 RECORD-002 RECORD-011 RECORD-006 relationships retain history and pipelines move safely and search matches record and timeline text, intersects every opportunity filter and caps the first page; extended `tests/support/sales-pipelines.ts` — salesPipelinesJourney (two pipelines with different ordered stages created in Settings; a deal moved within a pipeline and across pipelines to an explicit destination after a missing required field and a stale reviewed stage are refused with the stage unchanged; two attributed movement-history entries; lifecycle, owner and score unchanged by the moves; deletion of the occupied pipeline and removal of its occupied stage refused with 409, after which Settings still shows Renewals with Review and Negotiation at its unchanged revision and the deal is still in Review; an empty pipeline deletes); push Verify core-3 in shards (batch-12); `migrations/core/0039_sales_pipelines.sql`; `src/core/features/pipelines/`; `tests/evidence/contract/OPP-009/` |  |
| `ACTION-001` | Current recommendation | published | partial | `src/core/features/assistance/provider.ts`; `src/core/features/drafts/service.ts`; `tests/core/assistance.test.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: current action evidence; current action version; named action remains with AI disabled; no invented explanation. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `ACTION-002` | Replacement | published | partial | `src/core/features/assistance/provider.ts`; `src/core/features/drafts/service.ts`; `tests/core/assistance.test.ts`; `src/core/features/workbench/action-repository.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: new evidence supersedes old recommendation; operator change supersedes recommendation; old action stays historical; old action cannot draft; old action cannot send; old action cannot complete. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `ACTION-003` | Draft on request | published | partial | `src/core/features/assistance/provider.ts`; `src/core/features/drafts/service.ts`; `tests/core/assistance.test.ts` | Unasserted in the carried evidence: draft facts cite current evidence; configured instructions honored. Asserted: request preview matches generated input; draft saved; no outbound message created. |
| `ACTION-004` | Durable draft | published | done | `src/core/features/drafts/service.ts`; `tests/e2e/operator.spec.mjs`; Acceptance 1: `tests/core/assistance.test.ts` — AI-001 AI-002 AI-004 ACTION-003 preview is exact input, cited output creates durable unsent draft and usage (authenticated edits to recipient, subject and body; native sign-out refuses the old cookie; the same operator requests and confirms their own email link; a distinct session reads the exact saved draft identity, recommendation, author, creation time, revision, edit time and attributed timeline entry; no customer message); assertions at 1440, browser proof at 1440 and 390). | |
| `ACTION-005` | Stale draft | published | partial | `src/core/features/drafts/service.ts`; `tests/e2e/stale-review.spec.mjs`; `tests/core/capture-boundaries.test.ts` | Unasserted in the carried evidence: customer/deal mutation stales draft; stale send refused; current differences shown before new review. Asserted: reply stop stales draft. |
| `OUT-001` | Exact-content customer sending | published | partial | `src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; `tests/core/source-onboarding.test.ts` (source onboarding authenticates inert connection tests, ranks real evidence and preserves customer reply through reviewed send); `tests/rer/onboarding.test.mjs` | Unasserted in the carried evidence: an actual agent customer-message call under held company policy through its owning agent-surface tool. Asserted: the current source signature ingests evidence but cannot approve or dispatch a saved draft without a native session; refusal is 401 with unchanged saved content and effect inventories and no mail submission, followed by signed-in exact-revision approval and exact reviewed bytes dispatched. |
| `OUT-002` | Message states | published | partial | `src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: provider acceptance state; bounce state; persisted buyer-visible labels distinct. Asserted: delivery state; failed state; ambiguous state. |
| `OUT-003` | Send idempotency | published | partial | `src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; `src/core/features/workbench/routes.ts` | Unasserted in the carried evidence: concurrent approval has one outbound intent; same key after restart; at most one provider submission. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `OUT-004` | Threading | published | done | Acceptance 1: `tests/core/launch-reply-sender.test.ts` — OUT-004 OUT-007 DATA-002 signed reply headers cannot impersonate another contact; normalized legitimate threads apply once to their sender only (signed Inbound Parse replies: a foreign sender carrying the thread's headers and the customer's own reply without thread headers are each held for review with no opportunity, no signal and schedule, drafts and queue unchanged; the genuine reply with the thread's headers from its normalized sender attaches once under duplicate and conflicting delivery); `tests/core/launch-reply-ambiguity.test.ts` — OUT-007 all known reference opportunities retain ambiguity before sender filtering (references to two deals or to unknown mail link nothing and leave queues and schedules unchanged); push Verify core-7 in shards (batch-1) and core-4 in shards (batch-2); `src/core/features/outreach/reply-matching.ts`; `tests/core/launch-reply-authority.test.ts` |  |
| `OUT-005` | Accepted outcome | published | partial | `src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: one sent timeline activity; recommendation completed; NEXT transition (assertion is in uncited tests/core/source-onboarding.test.ts); one notification; replayed provider response has no second effect. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `OUT-006` | Delivery failure | published | partial | `src/core/features/outreach/service.ts`; `tests/core/outreach-limits.test.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: ambiguous outcome distinct; permanent bounce stops contact; provider reason retained. Asserted: known-unsent retry bounded to five attempts; exhausted failure visible; one failure notification. |
| `OUT-007` | Stop conditions | published | partial | `src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts` | Unasserted in the carried evidence: booking cancels scheduled mail; unsubscribe cancels scheduled mail; bounce cancels scheduled mail; manual stop cancels scheduled mail; replay has no second effect. Asserted: reply cancels scheduled mail; stop stales unsent draft. |
| `OUT-008` | Quiet hours | published | done | `src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; confirming the previewed time submits once across a minute boundary; expired confirmation is refused. Same file — OUT-014 missing merge fields block; template revisions never rewrite approved content: recipient-local weekend schedule is reviewed, waits for the next permitted minute and dispatches once; a changed recipient clock requires a fresh review. | |
| `OUT-009` | Scheduled send | published | partial | `src/core/features/outreach/scheduler.ts`; `tests/core/outreach-limits.test.ts` | Unasserted in the carried evidence: schedule and cancel; changed evidence blocks dispatch; changed permission blocks dispatch; changed recipient blocks dispatch; unchanged authorized content submitted. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `OUT-010` | Sending limits | published | partial | `src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; `tests/core/outreach-limits.test.ts` | Unasserted in the carried evidence: immediate submission limit; scheduled submission limit. Asserted: per-minute limit visibly holds; per-user daily limit visibly holds; held item shows reason; next permitted time; no silent retry. |
| `OUT-011` | Unresolved submission | published | partial | `src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; `src/core/platform/outbound-mail.ts` | Unasserted in the carried evidence: lost acceptance transaction; restart reconciles durable intent; unresolved stays visible. Asserted: lost provider response becomes uncertain; provider never resubmitted; one accepted final outcome. |
| `OUT-012` | Unsubscribe | published | done | `tests/core/outbound-boundaries.test.ts`; `tests/core/outreach-limits.test.ts` — OUT-007 OUT-009 OUT-012 a signed provider unsubscribe stops the recipient and schedule within sixty seconds and returns the opportunity to NOW once (after the signed unsubscribe a new draft to the contact is refused, and the workbench approval of an earlier draft, sent with the recipient-time confirmation so quiet hours cannot be the reason, answers 409 "Revision already approved, changed, or is no longer permitted." at any hour with no outbound message and no mail call); push Verify core-9 in shards (batch-10) and core-8 in shards (batch-16) |  |
| `AI-001` | Provider and input | published | done | Acceptance 1: `tests/e2e/assistance.spec.mjs` — AI-001 AI-003 exact provider request remains inspectable alongside readable evidence and recipient summaries (browser preview on the emitted Worker; every request field, timeline item and the instructions compared field by field with the saved preview at 1440 and 390); `tests/core/assistance.test.ts` — AI-001 AI-002 AI-004 ACTION-003 preview is exact input, cited output creates durable unsent draft and usage (the provider edge receives exactly the saved preview); AI-001 DATA-002 changed or deleted preview context never leaves deployment (changed context refused with 409 and no provider call); push Verify runtime-browser in shards (batch-12) and core-7 in shards (batch-1); `src/core/features/assistance/provider.ts`; `src/core/features/assistance/preview.ts` | |
| `AI-002` | Output validation | published | partial | `src/core/features/assistance/provider.ts`; `tests/core/assistance.test.ts` | Unasserted in the carried evidence: invalid schema visibly fails; transport error visibly fails; no fabricated repair; bounded transport retries. Asserted: foreign citation leaves no draft. |
| `AI-003` | Provider failure | published | partial | `src/core/features/assistance/provider.ts`; `tests/core/assistance.test.ts` — AI-002 invented evidence fails visibly; AI-003 unconfigured provider generates nothing and handwritten outreach submits once (after the unconfigured generation 503, the same installation creates a handwritten draft, reads its exact rendered content, opt-out state and recipient time, approves through native Workbench, compares the real mail adapter request with the saved approval snapshot, reads one accepted provider receipt and refuses repeated approval without another submission; no AI call, generated draft or explanation). | Unasserted in the carried evidence: configured-outage continuity; manual CRM updates; ingestion and linking continuity; scoring and queue placement continuity; search continuity; recommendation action and evidence readback; rendered generation-failure qualification. Connected mailboxes and live model or provider qualification remain unclaimed. Asserted: unconfigured generation unavailable; handwritten drafting, exact approval and one accepted customer-mail submission continue with AI unconfigured. |
| `AI-004` | Cost | published | partial | `src/core/features/assistance/provider.ts`; `tests/core/assistance.test.ts` | Unasserted in the carried evidence: failed call accounting; provider; model; duration; cost; daily totals; feature totals in Settings. Asserted: successful token counts; status. |
| `BRIEF-001` | Today's brief | published | done | `src/core/features/today/brief.ts`; `src/core/features/today/promises.ts`; `tests/core/today-brief.test.ts` |  |
| `BRIEF-002` | Overdue promises | published | done | `tests/core/today-brief.test.ts` — TASK-001 TEAM-004 BRIEF-001 BRIEF-002 AI-003 a seller starts each simulated day from one brief built from records only: replies, meetings, observed and inferred signals, overdue promises and unresolved identity, each line linked to its evidence (native task, reply, meeting, draft and opportunity deadlines appear and clear; exact evidence, due times and links; fresh handoff completion; exact future draft approval; stop-state exclusions; 119/121-day replies; other-record isolation and zero provider submissions); `tests/delegation-browser/today-brief.test.ts` — BRIEF-001 BRIEF-002 BRIEF-003 BRIEF-004 BRIEF-005 RECORD-017 a seller starts the day from the brief, plans a meeting, reviews an agent handoff and a colleague opens a mention that keeps its entry in view, in the browser at 1440 and 390; Judged-from 8997ad7e3112fc65ed426845d70a12813ceb8432 (6 November 2026), CT ct-judge-orbit-brief002-20261105-1500 ACCEPT ON LANDING and Codex sd-orbit-c-f40-fix1-gate-1 PASS WITH FOLLOW-UPS | |
| `BRIEF-003` | Account summary | published | done | `src/core/features/today/summary.ts`; `tests/core/today-brief.test.ts` — BRIEF-003 AI-001 AI-002 AI-003 AI-004 an account summary is sent only as previewed, must cite the brief, and fails visibly without disturbing the brief; AGENT-002 absent decision-maker and conflicting recorded commitments yield cited risks, dismissal and reviewed tasks; `tests/delegation-browser/today-brief.test.ts` — a seller starts the day from the brief, plans a meeting, reviews an agent handoff and a colleague opens a mention that keeps its entry in view, in the browser at 1440 and 390 | |
| `BRIEF-004` | Meeting plan | published | done | `src/core/features/today/meeting-plan.ts`; `tests/core/today-brief.test.ts` — BRIEF-004 RECORD-010 RECORD-017 RECORD-023 OUT-001 a booked meeting gets a cited plan with unresolved attendees shown, notes saved as one editable note, and plan lines become next actions without sending anything; a mention notifies once, asks to share the deal with its notes, calls and meetings before notifying a collaborator, who then reads only their own mention and opens the entry on Shared records until the grant is revoked; it withdraws on delete and never reaches AI or a customer; `tests/delegation-browser/today-brief.test.ts` — a seller starts the day from the brief, plans a meeting, reviews an agent handoff and a colleague opens a mention that keeps its entry in view, in the browser at 1440 and 390 | |
| `BRIEF-005` | Agent handoff | published | done | `src/core/features/today/brief.ts`; `tests/delegation/brief-handoff.test.ts` |  |
| `NOTIFY-001` | Responsible operator | published | partial | `src/core/features/notifications/routes.ts`; `tests/core/assistance.test.ts`; `tests/e2e/zz-notifications.spec.mjs`; unassigned NOW, replies and failures follow the latest actor once (authenticated inboxes for both full operators, native NOW event, signed genuine reply and bounce, rejected and uncertain mail submissions, and replay); `tests/support/notification-responsibility.ts`; recipient isolation: NOTIFY-001 NOTIFY-002 queue transitions notify once and recipient read state survives a fresh sign-in | Unasserted in the carried evidence: assigned-deal responsible recipient (the fixture leaves the deal unassigned). Asserted: unassigned queue recipient; unassigned reply recipient and replay count; delivery-problem recipient once; no-actor fallback goes to every active operator. |
| `NOTIFY-002` | Read state | published | partial | `src/core/features/notifications/routes.ts`; `tests/core/assistance.test.ts`; `tests/e2e/zz-notifications.spec.mjs`; `tests/support/notification-session.ts` | Unasserted in the carried evidence: read state persists after a new sign-in session. Asserted: recipient read mark stored; another recipient cannot mark it; unread count returns to previous value; queue notice not duplicated. |
| `PUBLIC-001` | Landing page | published | partial | `src/base/lobby.ts`; `tests/e2e/baseline.spec.mjs` | Unasserted in the carried evidence: app Lobby branding and sign-in links; separate run-site branding and sign-in links; no customer data in public HTML; no customer data in network responses. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `PUBLIC-002` | Safe demo | published | done | `tests/e2e/baseline.spec.mjs` — BASE-PUBLIC-003 PUBLIC-002 public surfaces and unknown demo paths pass WCAG 2.2 AA at desktop and phone widths: twelve fictional deals labeled before display, relative dates, signal and draft context, sent-message and reply story, keyboard selection, unknown-path HTTP 404, styled not-found landmark, home navigation, accessibility and no horizontal overflow at 1440, 390 and 320; `tests/core/public-demo.test.ts` — PUBLIC-002 separate read-only demo has fresh stories and cannot read or mutate owner records: populated contacts, companies, opportunities, signals and drafts stay private, private selection and anonymous native approval are refused, all user tables remain unchanged, AI and mail edges receive no request, and the real emitted enabled and disabled configurations return the expected documents and data without effects; extended `tests/support/public-demo-proof.ts` — emittedDemoProof; `tests/support/disabled-demo-build.ts` — disabledDemoBuild. | |
| `PUBLIC-003` | Unconfigured sign-in | published | done | Acceptance 1: `tests/e2e/worker-smoke.spec.mjs` — PUBLIC-003 — sign-in honestly reports unconfigured mail delivery (the emitted Worker sign-in page answers without a session, its alert says sign-in email is unavailable and it has no text field); the operator route stays server-gated until magic-link authentication exists; `tests/e2e/baseline.spec.mjs` — BASE-ACCESS-001 BASE-ACCESS-002 native operator APIs reject anonymous and forged session claims (a forged session cookie and claimed operator header are refused with 401 on five operator APIs); `tests/core/platform-boundaries.test.ts` — PUBLIC-003 BASE-SECRET-002 an installed origin reports unconfigured sign-in while partial mail credentials fail by name (the identity front door shows the unavailable page with no input and refuses a sign-in link request with 503 mail_unavailable); push Verify runtime-browser in shards (batch-12) and core-4 in shards (batch-2); `src/core/features/identity/auth.ts`; `src/base/lobby.ts` | |
| `PUBLIC-004` | Native sign-in | published | partial | `src/core/features/identity/index.ts`; `tests/core/identity.test.ts`; `tests/core/prior-auth-upgrade.test.ts`; `tests/core/provider-redirects.test.ts` — PUBLIC-004 OPS-001 required domains deny magic-link and recovery sessions, uninvited OIDC changes no identities, while selected OIDC, owner recovery and unrestricted email remain admitted, using `tests/support/sign-in-domains.ts` (uninvited callback refuses with unchanged complete populated operator, binding, session and provenance inventories and no Orbit session cookie) | Unasserted in the carried evidence: expired link refused; linked provider admits no new operator. Asserted: valid native link creates current person session; unknown/inactive response matches; single-use link signs in only once; sign-out revokes session. |
| `DATA-001` | Export contents | published | done | `tests/core/source-onboarding.test.ts` — NOTIFY-003 opt-in personal mention DMs recheck identity and access, withdraw on deletion and hold uncertainty; REPORT-004 explicitly enabled Slack schedules respect DST, hold uncertainty and never resume; email stays paused; INTEGRATE-005 INTEGRATE-009 INTEGRATE-010 INTEGRATE-011 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions; BOUNDARY-001 current USD sales journey respects product boundaries and exposes unresolved provider setup; SIGNAL-001 SIGNAL-009 OPP-004 OPP-007 OUT-001 source onboarding authenticates inert connection tests, ranks real evidence and preserves customer reply through reviewed send (extended `tests/support/slack-notices-proof.ts` and `tests/support/slack-archive-proof.ts`, which also restores the populated Slack history through the CLI portability engine with routes disabled, mappings revoked, pending deletions held and no bot credential or action token); `tests/core/capture-data.test.ts` — DATA-003 current sales capabilities round-trip without authority and erase across public reads (extended `tests/support/current-sales-archive.ts`); `tests/rer/journey.test.mjs` — README local journey: setup, dev sign-in, /setup, reset and complete data round trip (the archived installation holds one captured .eml uploaded through Capture and Slack routing, mapping, notice and held-deletion rows beside bot-credential and action-token rows; the export lists those evidence and Slack tables with their row counts and not the two authority tables or their values, and after reset and import every captured and Slack row is restored unchanged with no bot credential or action token, before the second export gives the same content hash) (extended `tests/rer/archive-evidence.mjs`); push Verify core-3 in shards (batch-12), core-7 in shards (batch-1) and journeys in shards (batch-11); `src/core/features/records/archive-export.ts`; `src/core/features/records/archive-import.ts`; `scripts/installer/portability-policy.mjs`; `tests/core/archive-transfer.test.ts`; `newtests/t096/archive-import-recovery.test.ts`; `src/core/shared/archive-identity.ts` |  |
| `DATA-002` | Contact erasure | published | partial | `tests/agent-door/contact-erasure.mjs` covers confirmed deletion with 1,120 notes, signed cursor continuity, neighbouring records and stale preview refusal after restart. `src/core/features/records/data.ts`; `tests/core/contact-erasure.test.ts`; `tests/core/crm-import-erasure.test.ts`; `tests/core/assistance.test.ts` — AI-001 DATA-002 changed or deleted preview context never leaves deployment (confirmed authenticated contact erasure withdraws its saved recipient-bound preview; the original preview ID returns 409 with zero provider calls and unchanged post-erasure AI call, draft and generated explanation inventories; changed-context refusal retained) | Unasserted in the carried evidence: contact erasure redacts stored Slack content; company erasure redacts stored Slack content; deal erasure redacts stored Slack content; provider delete requests tracked; each provider-deletion outcome visible; aliases erased; imported/captured evidence erased; drafts erased; transfer copies withdrawn; AI absence; mail absence; anonymous audit; completion within five minutes; replay cannot recreate erased content. Asserted: search absence; export absence. |
| `DELEGATE-001` | Selected application authority | published | partial | `src/core/features/delegation/protocol.ts`; `tests/delegation/authority-regressions.test.ts` — API-002 native credential lifecycle and delegation D1 reject ambient cookies, scope escalation, expiration, disable and revocation on every read and write (active selected-opportunity evidence read, populated unselected-contact refusal, delegated list exclusion and unchanged records and write effects); `tests/delegation/archive-regression.test.ts`, `tests/delegation-browser/native.test.ts` with `tests/delegation-browser/selected-grants.ts` — native review of 102 contacts, paged evidence, independent duration, selection, revocation and restart on retained D1 | Unasserted in the carried evidence: Slack mapping grants no delegation authority; Slack mapping grants no outreach authority; Slack acknowledgment does not accept a proposed handoff; Slack writes only acknowledgment/internal task; task retains current native access and actor; remaining selected-record kinds and outside-scope cases. Asserted: active selected-opportunity grant reads its opportunity, refuses its existing unselected linked contact with 404, omits that contact from delegated records and changes no records, history or write effects; internal handoff proposed; revocation stops every door; restored credential authority absent; restored history preserved. |
| `TEAM-005` | Sales roles and assigned records | target | partial | `src/core/features/records/entry-privacy.ts`; `src/core/features/records/shared-entries.ts`; `src/core/features/notifications/collaborator.ts`; `newtests/t096/collaborator-lifecycle.test.ts`; `newtests/t096/private-entries-proof.ts`; `tests/delegation-browser/records-layout.test.ts` | Implemented first slice: author-controlled privacy for a note, logged call/meeting, task note or handoff; collaborator record/shared/search/mention/notification reads withhold private entries regardless of the record grant. Visibility changes are audited, flags round-trip through the CLI archive and disappear with deleted entries. Private entry, task-note and handoff controls and collaborator Shared records are exercised at 1440 and 390. FORM-001 round robin retains its explicit active full-operator lists; ownership alone grants no current access. Native teams, team mentions, restricted sales roles, team queues and chosen-user/team notifications remain gaps. |
| `TEAM-006` | Team forecast, reports and dashboards | target | partial | `src/core/features/records/entry-privacy.ts`; `src/core/features/records/shared-entries.ts`; `src/core/features/notifications/collaborator.ts`; `newtests/t096/collaborator-lifecycle.test.ts`; `newtests/t096/private-entries-proof.ts`; `tests/delegation-browser/records-layout.test.ts` | Implemented first slice: author-controlled privacy for a note, logged call/meeting, task note or handoff; collaborator record/shared/search/mention/notification reads withhold private entries regardless of the record grant. Visibility changes are audited, flags round-trip through the CLI archive and disappear with deleted entries. Private entry, task-note and handoff controls and collaborator Shared records are exercised at 1440 and 390. FORM-001 round robin retains its explicit active full-operator lists; ownership alone grants no current access. Native teams, team mentions, restricted sales roles, team queues and chosen-user/team notifications remain gaps. |
| `TEAM-007` | Team libraries, mentions and entry privacy | target | partial | `src/core/features/records/entry-privacy.ts`; `src/core/features/records/shared-entries.ts`; `src/core/features/notifications/collaborator.ts`; `newtests/t096/collaborator-lifecycle.test.ts`; `newtests/t096/private-entries-proof.ts`; `tests/delegation-browser/records-layout.test.ts` | Implemented first slice: author-controlled privacy for a note, logged call/meeting, task note or handoff; collaborator record/shared/search/mention/notification reads withhold private entries regardless of the record grant. Visibility changes are audited, flags round-trip through the CLI archive and disappear with deleted entries. Private entry, task-note and handoff controls and collaborator Shared records are exercised at 1440 and 390. FORM-001 round robin retains its explicit active full-operator lists; ownership alone grants no current access. Native teams, team mentions, restricted sales roles, team queues and chosen-user/team notifications remain gaps. |
| `TEAM-008` | Team sending budgets and Slack audiences | target | partial | `src/core/features/records/entry-privacy.ts`; `src/core/features/records/shared-entries.ts`; `src/core/features/notifications/collaborator.ts`; `newtests/t096/collaborator-lifecycle.test.ts`; `newtests/t096/private-entries-proof.ts`; `tests/delegation-browser/records-layout.test.ts` | Implemented first slice: author-controlled privacy for a note, logged call/meeting, task note or handoff; collaborator record/shared/search/mention/notification reads withhold private entries regardless of the record grant. Visibility changes are audited, flags round-trip through the CLI archive and disappear with deleted entries. Private entry, task-note and handoff controls and collaborator Shared records are exercised at 1440 and 390. FORM-001 round robin retains its explicit active full-operator lists; ownership alone grants no current access. Native teams, team mentions, restricted sales roles, team queues and chosen-user/team notifications remain gaps. |
| `RECORD-014` | Configurable sales data and custom objects | target | partial | `src/core/features/records/typed-fields.ts`; `src/core/features/records/typed-field-history.ts`; `src/core/features/operator/ui/typed-field-settings.tsx`; `src/core/features/operator/ui/typed-field-history.tsx`; `tests/core/records-complete.test.ts`; `tests/support/typed-fields-proof.ts`; `newtests/t096/forms-native.test.ts`; `tests/delegation-browser/records-layout.test.ts`; `tests/delegation-browser/typed-fields-journey.mjs` | Owner-defined text, number, date and picklist fields on contacts, companies and deals retain required/unique validation, affected-record preview and read-only archived values. Settings now reads immutable definition revisions with their original labels, types, choices, required/unique and archived state; paged native HTTP reads and fresh-session reads after local archive restore preserve that meaning. This is definition history, not a claim of per-record value history. Custom objects and explicit relationships/layouts, lead qualification/conversion preserving source, activities and consent, saved filtered lists with column choice and sorting, reviewed bulk field edits with individual failures, and field-value history naming the user/import/capture/API source remain gaps. Workflow-change approval and workflow/version history inherit AUTO-002. Future lead/custom-object intake retains FORM-001 notification, consent, abuse, export and erasure duties, with no custom-object intake carve-out. |
| `RECORD-015` | Deal stakeholders and buying context | target | partial | `src/core/features/relationships/`; `src/core/features/operator/ui/record/people.tsx`; `src/core/features/operator/ui/record/deal-context.tsx`; `tests/core/records-search.test.ts`; `tests/evidence/contract/RECORD-015/` | Unasserted in the carried evidence: champion association; evaluator association; verified decision-maker; second-company relationship; primary association move; history preserved; authorization preserved. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `RECORD-016` | Owners for contacts, leads, companies and custom objects | target | partial | `src/core/features/ownership/`; `migrations/core/0054_record_ownership.sql`; `tests/core/records-search.test.ts`; `tests/support/record-ownership.ts`; `newtests/t096/forward-upgrade.test.ts`; `newtests/t096/ownership-upgrade.ts`; `newtests/t096/browser-ownership.ts` | Contact/company record-page and list/search bulk assignment, attributed history, per-item refusals, guarded undo and grouped native in-app notices ship. Full operators retain existing workspace access; collaborators receive no new ownership mutation authority or content-bearing assignment notice. CSV owner mapping, My/Unassigned default views, owner grouping and report/dashboard filters, company/first-email assignment rules, deal assignment notices and removal handover remain gaps. Leads/custom objects inherit RECORD-014; restricted sellers inherit TEAM-005 and owners never grant access; email/push/Slack delivery inherits NOTIFY-003; connected-mailbox writes inherit OUT-013/CAPTURE-010/CAPTURE-012, workflows AUTO-001 and public responses API-001. Import-provider mappings remain MIGRATE-001/002/003. |
| `RECORD-019` | Owner mapping on import and migration | target | partial | `src/core/features/ownership/`; `migrations/core/0054_record_ownership.sql`; `tests/core/records-search.test.ts`; `tests/support/record-ownership.ts`; `newtests/t096/forward-upgrade.test.ts`; `newtests/t096/ownership-upgrade.ts`; `newtests/t096/browser-ownership.ts` | Contact/company record-page and list/search bulk assignment, attributed history, per-item refusals, guarded undo and grouped native in-app notices ship. Full operators retain existing workspace access; collaborators receive no new ownership mutation authority or content-bearing assignment notice. CSV owner mapping, My/Unassigned default views, owner grouping and report/dashboard filters, company/first-email assignment rules, deal assignment notices and removal handover remain gaps. Leads/custom objects inherit RECORD-014; restricted sellers inherit TEAM-005 and owners never grant access; email/push/Slack delivery inherits NOTIFY-003; connected-mailbox writes inherit OUT-013/CAPTURE-010/CAPTURE-012, workflows AUTO-001 and public responses API-001. Import-provider mappings remain MIGRATE-001/002/003. |
| `RECORD-020` | Automatic record-owner rules | target | partial | `src/core/features/ownership/`; `migrations/core/0054_record_ownership.sql`; `tests/core/records-search.test.ts`; `tests/support/record-ownership.ts`; `newtests/t096/forward-upgrade.test.ts`; `newtests/t096/ownership-upgrade.ts`; `newtests/t096/browser-ownership.ts` | Contact/company record-page and list/search bulk assignment, attributed history, per-item refusals, guarded undo and grouped native in-app notices ship. Full operators retain existing workspace access; collaborators receive no new ownership mutation authority or content-bearing assignment notice. CSV owner mapping, My/Unassigned default views, owner grouping and report/dashboard filters, company/first-email assignment rules, deal assignment notices and removal handover remain gaps. Leads/custom objects inherit RECORD-014; restricted sellers inherit TEAM-005 and owners never grant access; email/push/Slack delivery inherits NOTIFY-003; connected-mailbox writes inherit OUT-013/CAPTURE-010/CAPTURE-012, workflows AUTO-001 and public responses API-001. Import-provider mappings remain MIGRATE-001/002/003. |
| `RECORD-021` | Assignment notifications | target | partial | `src/core/features/ownership/`; `migrations/core/0054_record_ownership.sql`; `tests/core/records-search.test.ts`; `tests/support/record-ownership.ts`; `newtests/t096/forward-upgrade.test.ts`; `newtests/t096/ownership-upgrade.ts`; `newtests/t096/browser-ownership.ts` | Contact/company record-page and list/search bulk assignment, attributed history, per-item refusals, guarded undo and grouped native in-app notices ship. Full operators retain existing workspace access; collaborators receive no new ownership mutation authority or content-bearing assignment notice. CSV owner mapping, My/Unassigned default views, owner grouping and report/dashboard filters, company/first-email assignment rules, deal assignment notices and removal handover remain gaps. Leads/custom objects inherit RECORD-014; restricted sellers inherit TEAM-005 and owners never grant access; email/push/Slack delivery inherits NOTIFY-003; connected-mailbox writes inherit OUT-013/CAPTURE-010/CAPTURE-012, workflows AUTO-001 and public responses API-001. Import-provider mappings remain MIGRATE-001/002/003. |
| `RECORD-022` | Owner views, grouping and removal | target | partial | `src/core/features/ownership/`; `migrations/core/0054_record_ownership.sql`; `tests/core/records-search.test.ts`; `tests/support/record-ownership.ts`; `newtests/t096/forward-upgrade.test.ts`; `newtests/t096/ownership-upgrade.ts`; `newtests/t096/browser-ownership.ts` | Contact/company record-page and list/search bulk assignment, attributed history, per-item refusals, guarded undo and grouped native in-app notices ship. Full operators retain existing workspace access; collaborators receive no new ownership mutation authority or content-bearing assignment notice. CSV owner mapping, My/Unassigned default views, owner grouping and report/dashboard filters, company/first-email assignment rules, deal assignment notices and removal handover remain gaps. Leads/custom objects inherit RECORD-014; restricted sellers inherit TEAM-005 and owners never grant access; email/push/Slack delivery inherits NOTIFY-003; connected-mailbox writes inherit OUT-013/CAPTURE-010/CAPTURE-012, workflows AUTO-001 and public responses API-001. Import-provider mappings remain MIGRATE-001/002/003. |
| `RECORD-017` | Mentions in notes and activities | target | done | `src/core/features/records/mentions.ts`; `src/core/features/records/manual.ts`; `src/core/features/access/grant-entries.ts`; `src/core/features/notifications/collaborator.ts`; `src/core/features/records/shared-entries.ts`; `src/core/features/access/shared-entries.tsx`; `src/core/features/operator/ui/mention-field.tsx`; `tests/core/today-brief.test.ts`; `tests/evidence/contract/RECORD-017/` |  |
| `RECORD-023` | Collaborator entry grants and mention access | target | done | `src/core/features/records/mentions.ts`; `src/core/features/records/manual.ts`; `src/core/features/access/grant-entries.ts`; `src/core/features/notifications/collaborator.ts`; `src/core/features/records/shared-entries.ts`; `src/core/features/access/shared-entries.tsx`; `src/core/features/operator/ui/mention-field.tsx`; `tests/core/today-brief.test.ts`; `tests/evidence/contract/RECORD-017/`; `tests/delegation-browser/records-layout.test.ts` — emitted Worker record and NOW lists wrap full valid long names; an invited collaborator opens only permitted mentions and survives grant revocation at 1440 and 390; `tests/delegation-browser/private-entries-journey.mjs` — privateEntriesJourney: entries-off named request, explicit owner enable, exact read-only Shared entry, own mentions and unread count, revoked access and the same notice after regrant at both widths; `tests/core/today-brief.test.ts` — BRIEF-004 RECORD-010 RECORD-017 RECORD-023 OUT-001 a booked meeting gets a cited plan with unresolved attendees shown, notes saved as one editable note, and plan lines become next actions without sending anything; a mention notifies once, asks to share the deal with its notes, calls and meetings before notifying a collaborator, who then reads only their own mention and opens the entry on Shared records until the grant is revoked; it withdraws on delete and never reaches AI or a customer | |
| `RECORD-024` | Mention delivery through personal channels | target | partial | `src/core/features/records/mentions.ts`; `src/core/features/slack/delivery.ts`; `src/core/features/slack/content.ts`; `tests/core/source-onboarding.test.ts`; `tests/support/personal-slack-proof.ts` | Unasserted in the cited evidence: Slack acknowledgment never accepts an application-proposed handoff. Asserted: an opted-in personal Slack mention carries no entry text, a private entry gets a generic notice with an authenticated link, and deleting the source withdraws an undelivered mention. Personal email and push channels are not offered. |
| `RECORD-018` | Files and versions on records and activities | target | missing |  | No implementation found. There is no file storage, upload route or Files list on any record or activity, and `src/core/features/capture/mime.ts` skips every `Content-Disposition: attachment` part when parsing captured mail, so captured attachments are dropped; migration presets carry no files. |
| `RECORD-025` | File access, previews and deletion | target | missing |  | No implementation found. There is no file storage, upload route or Files list on any record or activity, and `src/core/features/capture/mime.ts` skips every `Content-Disposition: attachment` part when parsing captured mail, so captured attachments are dropped; migration presets carry no files. |
| `RECORD-026` | Captured and sent mail attachments | target | missing |  | No implementation found. There is no file storage, upload route or Files list on any record or activity, and `src/core/features/capture/mime.ts` skips every `Content-Disposition: attachment` part when parsing captured mail, so captured attachments are dropped; migration presets carry no files. |
| `RECORD-027` | File migration and portable bytes | target | missing |  | No implementation found. There is no file storage, upload route or Files list on any record or activity, and `src/core/features/capture/mime.ts` skips every `Content-Disposition: attachment` part when parsing captured mail, so captured attachments are dropped; migration presets carry no files. |
| `MIGRATE-001` | HubSpot Sales Hub migration | target | partial | `src/core/features/imports/contracts.ts`; `tests/core/crm-import.test.ts`; `tests/e2e/imports.spec.mjs` | Reviewed HubSpot CSV presets cover core records/deals/prepared notes; connected migration and full activity/owner/pipeline and attachment coverage are missing. |
| `MIGRATE-002` | Pipedrive migration | target | partial | `src/core/features/imports/contracts.ts`; `tests/core/crm-import.test.ts` | Pipedrive core CSV presets exist; complete connected migration, products, activity history and files remain missing. |
| `MIGRATE-003` | Salesforce Sales Cloud migration | target | missing |  | No implementation found. No implementation of this complete target flow was found. |
| `CAPTURE-010` | Continuous authorized mail and calendar reads | target | partial | `src/core/features/capture/providers/`; `src/core/features/capture/mail-association.ts`; `src/core/features/capture/mail-rule.ts`; `src/core/features/capture/deal-links.ts`; `migrations/core/0057_capture_mail_rule.sql`; `tests/core/capture-mail-rules.test.ts`; `tests/core/capture-providers.test.ts`; `tests/support/capture-rule-custody.ts`; `newtests/t096/forward-upgrade.test.ts`; `newtests/t096/browser-capture-rule.ts`; `newtests/t096/browser-journeys.test.ts` | Durable provider reads retain their selected-scope and OAuth safeguards. The owner chooses held review (default), most recently active open deal or all open deals for exact-contact connected mail; trusted message identity retains priority. Automatic evidence names its rule, and one reviewed action moves or removes deal links without rewriting the original. No-open-deal mail links only the contact and primary company. Reviewed corrections permit any deal the current full operator may view and change, including closed deals and deals unrelated to the captured contact; the original contact and company history remain. TEAM-005 retains real administrator and restricted-record policy; current full operators retain existing workspace access and collaborators gain no capture door. Live Gmail and Microsoft acceptance requires the owner's authorized journey and remains unmeasured; attachments inherit RECORD-018, unknown-participant proposals CAPTURE-012, and the fixed calendar window still needs explicit extension. Implemented first slice: the installation owner acts as administrator until TEAM-005 supplies sales roles. An open deal's activity is the latest recorded source or operator timeline entry, or its creation time when no later entry exists; ties use deal identity order. Active full operators may move captured mail to any currently accessible, changeable deal or remove its deal links. A fingerprint binds the reviewed association, correction history and offered deal revisions; stale reviews return 409, unavailable targets return 403, and collaborators or restricted roles are refused. Replay repeats no mutation or audit. |
| `CAPTURE-011` | Two-way calendar and CRM activity | target | partial | `src/core/features/capture/providers/writeback.ts`; `src/core/features/capture/providers/writeback-reconcile.ts`; `tests/core/capture-providers.test.ts`; `tests/support/calendar-writeback.ts`; `tests/delegation-browser/records-layout.test.ts` | Implemented first slice: separate opt-in OAuth write consent requests Google `calendar.events` or Microsoft `Calendars.ReadWrite`; exact saved attendees, message and times are reviewed before one create, reschedule or cancellation attempt. Provider revisions and source/customer authority fence writes; provider edits become conflicts for fresh review, ambiguous outcomes remain held, and cancelling one written occurrence leaves the other intact. Activities retain one entry per written meeting. Google and Microsoft consent screens show the requested read scopes and add write scope only after separate opt-in, at 1440 and 390; their native form submissions request those exact scopes. Read-only tokens contain no write scope, unsolicited write grants are refused, and read-only consent cannot authorize writeback. Invitation review and conflict screens are exercised at 1440 and 390. Writeback currently changes single meetings created by Orbit; provider-captured meeting editing, recurring-series authoring and live-account proof remain gaps. |
| `CAPTURE-012` | Unknown-participant proposal custody | target | partial | `src/core/features/capture/intake.ts`; `src/core/features/capture/routes.ts`; `src/core/features/capture/sources.ts`; `tests/core/today-brief.test.ts` | CAPTURE-012: connected unknown-participant proposals, explicit reviewed contactability basis, exclusion and retention enforcement, all named back-fill doors, replay and erasure, authorized Gmail and Microsoft proof, provider qualification and jurisdiction-specific legal qualification remain unproved. Same-thread mailbox sending remains OUT-013, record composition OUT-017, reply all OUT-019, expanded roles TEAM-005 and ownership behavior RECORD-016. |
| `CAPTURE-013` | Prospect acceptance and history back-fill | target | partial | `src/core/features/capture/intake.ts`; `src/core/features/capture/routes.ts`; `src/core/features/capture/sources.ts`; `tests/core/today-brief.test.ts` | CAPTURE-012: connected unknown-participant proposals, explicit reviewed contactability basis, exclusion and retention enforcement, all named back-fill doors, replay and erasure, authorized Gmail and Microsoft proof, provider qualification and jurisdiction-specific legal qualification remain unproved. Same-thread mailbox sending remains OUT-013, record composition OUT-017, reply all OUT-019, expanded roles TEAM-005 and ownership behavior RECORD-016. |
| `CAPTURE-014` | Prospect purpose, retention and suppression | target | partial | `src/core/features/capture/intake.ts`; `src/core/features/capture/routes.ts`; `src/core/features/capture/sources.ts`; `tests/core/today-brief.test.ts` | CAPTURE-012: connected unknown-participant proposals, explicit reviewed contactability basis, exclusion and retention enforcement, all named back-fill doors, replay and erasure, authorized Gmail and Microsoft proof, provider qualification and jurisdiction-specific legal qualification remain unproved. Same-thread mailbox sending remains OUT-013, record composition OUT-017, reply all OUT-019, expanded roles TEAM-005 and ownership behavior RECORD-016. |
| `FORM-001` | Forms on the buyer’s website | target | partial | `tests/agent-door/forms-policy.mjs`; `migrations/core/0101_form_capture_terms.sql`; `src/core/features/forms/`; `src/core/features/forms/field-values.ts`; `src/core/features/forms/embed-code.ts`; `migrations/core/0055_form_assignment.sql`; `src/core/features/capture/proposals.ts`; `newtests/t096/forms-native.test.ts`; `newtests/t096/forms-mapped-journey.ts`; `newtests/t096/forms-mapped-custody.ts`; `newtests/t096/browser-form-mapping.ts` | Implemented first slice: Reviewed fixed forms retain consent, atomic intake, honeypot, signed fill proof, per-form/network limits, optional Turnstile, counted refusals, erasable spam and exactly-once release. Allowlisted HTTPS direct posts use the same admission without cookies or tracking. Required and optional free-text and picklist fields map to contact/company/new-deal native and custom JSON properties; exact business domains link/create companies, chosen stages enter NOW, empty values fill and populated differences wait as CAPTURE-004 proposals. A picklist accepts only its reviewed choices. Hidden fields carry a fixed value from the reviewed definition or one declared query parameter, read from the hosted page address, copied from the embedding page by the generated framed embed or sent by a direct post; publication review lists them, and a saved definition change takes effect only after its new revision is compiled, reviewed and published. Forged choices, undeclared names and fixed-value overrides are refused as `invalid_fields` without a customer or proposal write. Existing contact owners remain; fixed, durable active-user round robin and unassigned rules record each choice and notify the selected full operator once per accepted submission. Team selection, team queues and team notifications inherit TEAM-005; explicit full-operator lists are used meanwhile. Lead/custom-object kinds inherit RECORD-014 and email/push delivery NOTIFY-003. |
| `FORM-002` | Form abuse refusals and release | target | done | `src/core/features/forms/`; `src/core/features/forms/field-values.ts`; `src/core/features/forms/embed-code.ts`; `migrations/core/0055_form_assignment.sql`; `src/core/features/capture/proposals.ts`; `newtests/t096/forms-native.test.ts`; `newtests/t096/forms-mapped-journey.ts`; `newtests/t096/forms-mapped-custody.ts`; `newtests/t096/browser-form-mapping.ts`; `newtests/t096/forms-native.test.ts` — FORM-001 public form HTTP refuses abuse without customer writes and releases spam exactly once, extended in `newtests/t096/forms-abuse-journey.ts`: authenticated publication withdrawal refuses held release, preserves complete customer, consent and submission inventories and the pending payload, and creates no release receipt; `newtests/t096/forms-native.test.ts` — FORM-001 public form HTTP refuses abuse without customer writes and releases spam exactly once, with `newtests/t096/forms-abuse-qualification.ts` — formAbuseQualification and formAbuseBoundaries: exact original true, false and omitted consent, wording, revision, artifact and visitor time; anonymous and collaborator refusal; capture-source stop and independently revoked authorization with unchanged populated inventories and retained pending payload; fresh reviewed authorization permits release; signed fill proof age, binding and integrity; network and form windows, untrusted-address refusal and expiring digests; Turnstile action, hostname, configuration and failure boundaries, accepted replay without repeating verification; `newtests/t096/browser-journeys.test.ts` — OUT-032 established opt-out upgrade, CAPTURE-010 workspace rules, OUT-017 OUT-023 record mail, FORM-001 mapped, picklist, hidden and framed capture, RECORD-016 reviewed ownership and FORECAST-001 USD weighted value, override, quotas and recurring schedules preserve prior snapshots, with `newtests/t096/browser-form-abuse.ts` — formAbuseBrowserJourney: interaction-only Turnstile, no cookies, refused release after actual withdrawal, retained pending payload, erased controls and accessible screenshots at 1440 and 390 | |
| `FORM-003` | Form customer identity and consent | target | done | Point 1: `newtests/t096/browser-form-identity.ts` — formIdentityBrowserJourney, called by `newtests/t096/browser-journeys.test.ts`: hosted, framed and direct forms, exact identity, company and selected pipeline and stage, empty-field fill and reviewed name proposals at 1440 and 390. Point 2: `newtests/t096/forms-basis-journey.ts` — formsBasisJourney, called by `newtests/t096/forms-native.test.ts`: authenticated wording, revision and time readback, checkbox and inquiry contactability, prior stops, denied reads and erased replay; the emitted browser journey also reads both bases in Settings.; `newtests/t096/forms-basis-journey.ts` (formsBasisJourney); `newtests/t096/browser-form-identity.ts` (formIdentityBrowserJourney) | |
| `FORM-004` | Form owner routing and sales follow-up | target | partial | `src/core/features/forms/`; `src/core/features/forms/field-values.ts`; `src/core/features/forms/embed-code.ts`; `migrations/core/0055_form_assignment.sql`; `src/core/features/capture/proposals.ts`; `newtests/t096/forms-native.test.ts`; `newtests/t096/forms-mapped-journey.ts`; `newtests/t096/forms-mapped-custody.ts`; `newtests/t096/browser-form-mapping.ts` | Implemented first slice: Reviewed fixed forms retain consent, atomic intake, honeypot, signed fill proof, per-form/network limits, optional Turnstile, counted refusals, erasable spam and exactly-once release. Allowlisted HTTPS direct posts use the same admission without cookies or tracking. Required and optional free-text and picklist fields map to contact/company/new-deal native and custom JSON properties; exact business domains link/create companies, chosen stages enter NOW, empty values fill and populated differences wait as CAPTURE-004 proposals. A picklist accepts only its reviewed choices. Hidden fields carry a fixed value from the reviewed definition or one declared query parameter, read from the hosted page address, copied from the embedding page by the generated framed embed or sent by a direct post; publication review lists them, and a saved definition change takes effect only after its new revision is compiled, reviewed and published. Forged choices, undeclared names and fixed-value overrides are refused as `invalid_fields` without a customer or proposal write. Existing contact owners remain; fixed, durable active-user round robin and unassigned rules record each choice and notify the selected full operator once per accepted submission. The mapped native HTTP journey (`newtests/t096/forms-mapped-journey.ts`, `formsMappedJourney`, invoked by the mapped capture case in `newtests/t096/forms-native.test.ts`) also publishes an explicitly reviewed unassigned rule, rereads its fresh contact with a persisted null owner and exact submission-linked source assignment entry, and replays the same intake with unchanged ownership, assignment entry, submission inventory and notification inventory. Team selection, team queues and team notifications inherit TEAM-005; explicit full-operator lists are used meanwhile. Lead/custom-object kinds inherit RECORD-014 and email/push delivery NOTIFY-003. |
| `OUT-013` | Gmail and Microsoft 365 mailbox sending | target | missing |  | No implementation found. No implementation of this complete target flow was found. |
| `OUT-014` | Reusable personalized templates and sales content | target | partial | `src/core/features/drafts/`; `src/core/features/outreach/approval-repository.ts`; `src/core/features/outreach/service.ts`; `migrations/core/0050_message_library.sql`; `tests/core/signals-outreach.test.ts`; `tests/core/onboarding-archive.test.ts`; `newtests/t096/forward-upgrade.test.ts` | Unasserted in the carried evidence: another operator reads/uses library; signature bytes; reviewed opt-out state; library screen at 1440; library screen at 390; rendered review at 1440; rendered review at 390. Asserted: owner creates template/snippet/signature; private entry hidden from others; shared entry write refused; two distinct contact renders; exact body read back; collaborator read refused; collaborator authoring refused; collaborator sharing refused; collaborator application refused; missing field prevents rendering; missing field prevents approval; changed merge value prevents approval; stale preview cannot approve; saved subject/body match rendered snapshot; library revision does not alter approved body; library revision does not alter approved subject; snapshot remains byte-identical; provider receives exactly approved rendered bytes once. |
| `OUT-015` | Honest open and reply tracking | target | partial | `tests/core/launch-reply-authority.test.ts`; `tests/core/signals-outreach.test.ts`; `src/core/features/outreach/provider-replies.ts`; `src/core/features/operator/ui/mail-evidence.tsx` | Unasserted in the carried evidence: no new tracking pixel; no redirect collection; no tracking token collection. Asserted: acceptance distinct from delivery; delivery time read back; historical open/click inference; human reply stored once; source on each timeline; occurred time; recorded time; duplicate event retained once; automatic reply changes no business state; foreign sender changes no business state; ambiguous thread changes no business state; manually linked nonhuman evidence changes no business state; no-tracking label; exact-identity genuine reply stops work. |
| `OUT-016` | Disclosed per-message tracking | target | missing |  | OUT-016: the complete original tracking journey, token and retention controls, classification and notification behavior, authorized provider acceptance and legal qualification remain unproved. Mailbox delivery remains OUT-013, sequence execution SEQUENCE-001 and SEQUENCE-003, additional notification channels NOTIFY-003 and multi-recipient behavior OUT-019. |
| `OUT-021` | Tracking classification and notifications | target | missing |  | OUT-016: the complete original tracking journey, token and retention controls, classification and notification behavior, authorized provider acceptance and legal qualification remain unproved. Mailbox delivery remains OUT-013, sequence execution SEQUENCE-001 and SEQUENCE-003, additional notification channels NOTIFY-003 and multi-recipient behavior OUT-019. |
| `OUT-022` | Tracking expiry, suppression and sales meaning | target | missing |  | OUT-016: the complete original tracking journey, token and retention controls, classification and notification behavior, authorized provider acceptance and legal qualification remain unproved. Mailbox delivery remains OUT-013, sequence execution SEQUENCE-001 and SEQUENCE-003, additional notification channels NOTIFY-003 and multi-recipient behavior OUT-019. |
| `OUT-017` | One-to-one email from any permitted record | target | partial | `src/core/features/outreach/`; `src/core/features/assistance/record-routes.ts`; `src/core/features/assistance/record-preview.ts`; `migrations/core/0056_record_mail.sql`; `migrations/core/0066_record_mail_completion.sql`; `src/core/features/operator/ui/record-mail.tsx`; `src/core/features/operator/ui/unlinked-replies.tsx`; `src/core/features/settings/removal-handover.ts`; `src/core/features/operator/ui/operator-removal-review.tsx`; `tests/core/signals-outreach.test.ts`; `tests/support/record-mail.ts`; `tests/support/record-mail-ai.ts`; `tests/support/record-mail-held-replies.ts`; `tests/support/record-mail-handover.ts`; `tests/support/record-mail-custody.ts`; `tests/core/operator-erasure.test.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/support/record-mail-upgrade.ts`; `newtests/t096/browser-record-mail.ts` | Reviewed manual composition from contacts, companies and closed deals uses one explicitly selected recipient, an optional current open-deal link and separate closed-deal history; sending creates or reopens no deal. Exact rendered approval, active/contactable identity, shared sending budgets, clocks, scheduling, reconciliation and contact-wide stops apply to the additive mail store. One accepted activity links reviewed content and provider identity to the contact, primary company and linked/history deal; verified native message headers thread one genuine reply, while missing headers are held. An unlinked accepted message opens one sender-owned contact promise, due in workspace working days and shown in Today when overdue; human replies, booked meetings, later acceptance and explicit sender completion close it. Automatic replies do not; permanent bounce suppresses and cancels contact schedules. Sender/owner reply notices and contact outcomes are native in-app. Full operators retain current authority and collaborators get no new mail door. Record AI drafting from contacts and explicitly selected company contacts uses the assistance preview, exact unchanged evidence and configured instructions through ai.provider.v1, validated citations and length, durable editable unsent drafts and ai_calls accounting; unavailable providers fail visibly. Existing held-reply review attaches genuine or automatic replies to the contact and primary company or dismisses them once with operator attribution; automatic replies and dismissal leave promises open. Removal review includes open contact promises, explicit receiving full operator or unassignment, stale-set refusal and atomic handover with one attributed contact/company entry; original sender attribution remains, receiving overdue promises appear in Today, and unassigned promises remain on their contact. Remaining gaps: additional To/CC/BCC and reply-all inherit OUT-019, mailbox sending and live replies OUT-013, leads RECORD-014, provider-thread capture CAPTURE-010, sequence steps SEQUENCE-001/003 and tracking choice OUT-016. |
| `OUT-023` | Record mail history and deal-less obligations | target | partial | `src/core/features/outreach/`; `src/core/features/assistance/record-routes.ts`; `src/core/features/assistance/record-preview.ts`; `migrations/core/0056_record_mail.sql`; `migrations/core/0066_record_mail_completion.sql`; `src/core/features/operator/ui/record-mail.tsx`; `src/core/features/operator/ui/unlinked-replies.tsx`; `src/core/features/settings/removal-handover.ts`; `src/core/features/operator/ui/operator-removal-review.tsx`; `tests/core/signals-outreach.test.ts`; `tests/support/record-mail.ts`; `tests/support/record-mail-ai.ts`; `tests/support/record-mail-held-replies.ts`; `tests/support/record-mail-handover.ts`; `tests/support/record-mail-custody.ts`; `tests/core/operator-erasure.test.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/support/record-mail-upgrade.ts`; `newtests/t096/browser-record-mail.ts` | Reviewed manual composition from contacts, companies and closed deals uses one explicitly selected recipient, an optional current open-deal link and separate closed-deal history; sending creates or reopens no deal. Exact rendered approval, active/contactable identity, shared sending budgets, clocks, scheduling, reconciliation and contact-wide stops apply to the additive mail store. One accepted activity links reviewed content and provider identity to the contact, primary company and linked/history deal; verified native message headers thread one genuine reply, while missing headers are held. An unlinked accepted message opens one sender-owned contact promise, due in workspace working days and shown in Today when overdue; human replies, booked meetings, later acceptance and explicit sender completion close it. Automatic replies do not; permanent bounce suppresses and cancels contact schedules. Sender/owner reply notices and contact outcomes are native in-app. Full operators retain current authority and collaborators get no new mail door. Record AI drafting from contacts and explicitly selected company contacts uses the assistance preview, exact unchanged evidence and configured instructions through ai.provider.v1, validated citations and length, durable editable unsent drafts and ai_calls accounting; unavailable providers fail visibly. Existing held-reply review attaches genuine or automatic replies to the contact and primary company or dismisses them once with operator attribution; automatic replies and dismissal leave promises open. Removal review includes open contact promises, explicit receiving full operator or unassignment, stale-set refusal and atomic handover with one attributed contact/company entry; original sender attribution remains, receiving overdue promises appear in Today, and unassigned promises remain on their contact. Remaining gaps: additional To/CC/BCC and reply-all inherit OUT-019, mailbox sending and live replies OUT-013, leads RECORD-014, provider-thread capture CAPTURE-010, sequence steps SEQUENCE-001/003 and tracking choice OUT-016. |
| `OUT-018` | Sending budgets for each user | target | partial | `tests/core/outreach-limits.test.ts`; `src/core/features/outreach/sending-limits.ts`; `src/core/features/outreach/service.ts`; `src/core/features/outreach/approval-repository.ts`; `src/core/features/operator/ui/sending-capacity.tsx`; `tests/evidence/contract/OUT-018/` | Unasserted in the carried evidence: separate sequence budget; provider-submitted count once across recipients; sequence budget of 50 isolates one SDR; other SDR continues; everyone’s one-to-one continues. Asserted: one-to-one budget independent per user; changed limit applies next claim. |
| `OUT-024` | Connected-mailbox pace and provider quotas | target | missing | `tests/core/outreach-limits.test.ts`; `src/core/features/outreach/sending-limits.ts`; `src/core/features/outreach/service.ts`; `src/core/features/outreach/approval-repository.ts`; `src/core/features/operator/ui/sending-capacity.tsx`; `tests/evidence/contract/OUT-018/` | Unasserted in the carried evidence: Gmail account-specific pace; Microsoft 365 account-specific pace; trial/consumer lower limits; no deployment-wide mailbox throttle; only throttled mailbox deferred; visible provider next window; no transport switch; no identity switch. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `OUT-025` | Shared-transport priority and fair draining | target | partial | `tests/core/outreach-limits.test.ts`; `src/core/features/outreach/sending-limits.ts`; `src/core/features/outreach/service.ts`; `src/core/features/outreach/approval-repository.ts`; `src/core/features/operator/ui/sending-capacity.tsx`; `tests/evidence/contract/OUT-018/` | Unasserted in the carried evidence: 12-user mixed-mailbox/shared morning; 40 one-to-one approvals each; two 100-recipient four-step batches; every one-to-one submitted within 60 seconds; both 100-first-step batches drain in business day; batches interleave; provider/mailbox limits respected; 75-percent sequence share; reserved one-to-one capacity; per-user round-robin; per-user enrollment order. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `OUT-026` | Sending usage and submission latency | target | partial | `tests/core/outreach-limits.test.ts`; `src/core/features/outreach/sending-limits.ts`; `src/core/features/outreach/service.ts`; `src/core/features/outreach/approval-repository.ts`; `src/core/features/operator/ui/sending-capacity.tsx`; `tests/evidence/contract/OUT-018/` | Unasserted in the carried evidence: declared 25-user measured submission latencies; sequence budget refusal; mailbox pace refusal; provider throttle refusal; mailbox usage; 12-user mixed-transport morning. Asserted: one-to-one budget refusal reason/value/time; shared rate refusal reason/value/time; own budget use and remaining; administrator sees all users. |
| `OUT-019` | To, CC and BCC recipient review | target | missing |  | No implementation found. Drafts and outbound messages hold a single `recipient_email` matched to one `contact_id`, and the dispatcher in `src/core/features/outreach/service.ts` joins on it; there are no CC or BCC lists, internal or one-off recipients, reply-all pre-fill or per-recipient landing. |
| `OUT-027` | Reply and reply-all threads | target | missing |  | No implementation found. Drafts and outbound messages hold a single `recipient_email` matched to one `contact_id`, and the dispatcher in `src/core/features/outreach/service.ts` joins on it; there are no CC or BCC lists, internal or one-off recipients, reply-all pre-fill or per-recipient landing. |
| `OUT-028` | Multi-recipient delivery and disclosure | target | missing |  | No implementation found. Drafts and outbound messages hold a single `recipient_email` matched to one `contact_id`, and the dispatcher in `src/core/features/outreach/service.ts` joins on it; there are no CC or BCC lists, internal or one-off recipients, reply-all pre-fill or per-recipient landing. |
| `OUT-020` | Opt-out settings and exact message state | target | partial | `src/core/features/outreach/opt-out.ts`; `src/core/platform/outbound-mail.ts`; `src/core/platform/managed-outbound-mail.ts`; `src/core/features/operator/ui/opt-out-settings.tsx`; `src/core/features/operator/ui/draft-opt-out.tsx`; `tests/core/outbound-boundaries.test.ts`; `tests/evidence/contract/OUT-020/` | Unasserted in the carried evidence: established-installation upgrade; pre-setting approvals; Gmail one-to-one no opt-out header/link; sequence step includes both; relationship-marked sequence step omits both. Asserted: approved unsent state preserved; Settings counts unchanged for bound state; new-installation defaults; allowed removal; forbidden removal; explicit addition; SendGrid-to-relay opt-out continuity; explicit off state; historical transport refusal. |
| `OUT-029` | Single-recipient opt-out capabilities | target | partial | `src/core/features/outreach/opt-out.ts`; `src/core/platform/outbound-mail.ts`; `src/core/platform/managed-outbound-mail.ts`; `src/core/features/operator/ui/opt-out-settings.tsx`; `src/core/features/operator/ui/draft-opt-out.tsx`; `tests/core/outbound-boundaries.test.ts`; `tests/core/capture-data.test.ts` — DATA-003 current sales capabilities round-trip without authority and erase across public reads, with `tests/support/opt-out-archive.ts`: exact deal-bound capability rows through Records HTTP and local portability, original anonymous GET and POST ten years later, replay, isolated contact, unchanged source and cancelled restored dispatch; `tests/evidence/contract/OUT-020/` | Unasserted in the carried evidence: record-mail capability archive round-trip; review at 1440 and 390; settings at 1440 and 390; confirmation at 1440 and 390; unsubscribed state at 1440 and 390; invalid state at 1440 and 390. Asserted: durable capability bound to message; exact footer bytes; matching opt-out URL header; one-click header; configured installation origin; GET changes no state; plain POST suppresses bound contact; RFC 8058 replay preserves digest; all held/claimed/scheduled work cancelled; different contact untouched; different contact’s schedule untouched; late dispatch sends nothing; malformed and foreign same refusal; invalid request leaves state unchanged; erasure invalidates capability; invalid response discloses no recipient; capability has no arbitrary expiry; deal-bound private capability rows retain exact token, message, contact, origin and creation time through Records HTTP and local portability; original restored links accept plain and RFC 8058 POST ten years later without expiry, rotation or provider resend; source rows and another contact remain unchanged; restored dispatch authority stays cancelled. |
| `OUT-030` | Several-recipient opt-out | target | missing | `src/core/features/outreach/opt-out.ts`; `src/core/platform/outbound-mail.ts`; `src/core/platform/managed-outbound-mail.ts`; `src/core/features/operator/ui/opt-out-settings.tsx`; `src/core/features/operator/ui/draft-opt-out.tsx`; `tests/core/outbound-boundaries.test.ts`; `tests/evidence/contract/OUT-020/` | Unasserted in the carried evidence: three-recipient message has no one-click header; one opt-out page link; posted recipient address; only named recipient stopped; basis and message citation stored; other recipients remain contactable; other recipients retain schedules; nonrecipient refusal leaks no identity; one-off address stopped without creating a contact. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `OUT-031` | Unattributed stop requests | target | missing | `src/core/features/outreach/opt-out.ts`; `src/core/platform/outbound-mail.ts`; `src/core/platform/managed-outbound-mail.ts`; `src/core/features/operator/ui/opt-out-settings.tsx`; `src/core/features/operator/ui/draft-opt-out.tsx`; `tests/core/outbound-boundaries.test.ts`; `tests/evidence/contract/OUT-020/` | Unasserted in the carried evidence: unattributed provider stop creates one request; nobody becomes do-not-contact; all external schedules/enrollments visibly paused; new mail refused with request; later inbound reply exception; sender and distinct owners notified once; named people stopped; others’ paused work resumes; cannot-determine stops everyone; resolution user and time in message and audit. The cited evidence does not assert this complete journey; implementation or a test title alone is not proof. |
| `OUT-032` | Opt-out upgrades and transport changes | target | partial | `src/core/features/outreach/opt-out.ts`; `src/core/platform/outbound-mail.ts`; `src/core/platform/managed-outbound-mail.ts`; `src/core/features/operator/ui/opt-out-settings.tsx`; `src/core/features/operator/ui/draft-opt-out.tsx`; `tests/core/outbound-boundaries.test.ts`; `tests/evidence/contract/OUT-020/`; `tests/core/capture-upgrade.test.ts` — CAPTURE-007 OUT-032 the capture migration upgrades a store from the previous main with every prior row and queue unchanged; `newtests/t096/browser-journeys.test.ts` — OUT-032 established opt-out upgrade (the native emitted Worker registration), using `newtests/t096/browser-opt-out-upgrade.ts` | Established upgrades keep one-to-one opt-out on with the retained basis visible in authenticated Settings and after page reload; historical approval bytes and state remain unchanged with no provider submissions. Remaining unproved execution: connected mailbox, sequence, batch and workflow paths preserving the exact reviewed opt-out choice, with OUT-013 owner-consented mailbox replies and Base relay sequence proof, OUT-019 Base relay recipient support (one To today), and OUT-013, OUT-019, SEQUENCE-001, SEQUENCE-003 and AUTO-001 prerequisites retained; AUTO-001 retains its ambiguous remainder after one continuation. Asserted in the retained outbound boundary journey: new-installation off default, pre-setting approvals retaining opt-out, SendGrid-to-relay exact header and link continuity, explicit off, historical transport refusal, unsupported review and dispatch refusal, and audited Settings refusal counts. |
| `OUT-033` | Mail through the company's own relay | target | partial | `src/core/platform/company-relay.ts`; `src/core/features/outreach/company-mail.ts`; `src/core/features/outreach/company-mail-sends.ts`; `src/core/features/outreach/company-stop-list.ts`; `src/core/features/records/company-stops.ts`; `src/core/features/outreach/stops.ts`; `migrations/core/0107_company_mail.sql`; `tests/launch-runtime/stops-everywhere.test.ts`; `tests/launch-runtime/company-relay.ts`; `tests/launch-runtime/mail-ingress.test.ts`; `tests/support/mailbox-company-stop.ts`; `tests/core/capture-providers.test.ts` | Asserted through the emitted Worker with a synthetic relay: recorded stops before any send, a hand-marked person left for a person to decide, the kept draft, a refused reply address and an unknown refusal that mark nobody, no Orbit footer, a lost answer settled by asking the relay, a message that never arrived waiting to go again and left to a person under another key, a later refusal that stops the person, a new stop passed on, a refusal that an agent records from a person whose mail had only bounced, no new stop from an edit, a day or a new key, one time on a stop repeated after a lost answer, a stop taken from another tool given once with its own day after the relay was down, and the relay's own day on a stop it reports. Asserted in process with a synthetic mailbox and relay: mailbox mail stops for a person who left and waits for an unreachable relay. Remaining: the limits and the import, form and captured-event paths are not asserted in the suite, and no live relay has carried mail. |
| `TASK-001` | Assigned prioritized recurring sales tasks | target | partial | `src/core/features/tasks/`; `tests/core/today-brief.test.ts`; `tests/support/sales-tasks.ts` (exerciseSalesTasks); `tests/evidence/contract/TASK-001/` | Unasserted in the carried evidence: personal email visibly unavailable; personal push visibly unavailable; personal Slack preference unavailable; channel due-work notice does not claim a personal preference; Slack task names mapped operator; Slack task retains source attribution.; single-use action identity; high-priority due call; weekly follow-up; assignment and reassignment; daily task view completion; restart around recurrence; exactly one next occurrence. Asserted: operator removal handover; reassignment reaches the receiving full operator native inbox once, links to the task readable by that receiver, and stale replay preserves the same inbox identities without another notice. |
| `NOTIFY-003` | Reminders that reach an absent seller | target | partial | `tests/core/source-onboarding.test.ts` — NOTIFY-003 opt-in personal mention DMs recheck identity and access, withdraw on deletion and hold uncertainty (with `tests/support/personal-slack-proof.ts` and `tests/support/slack-archive-proof.ts`); `newtests/t096/report-disclosure.test.ts` — REPORT-002 REPORT-003 REPORT-004 a manager’s Tile board (with `newtests/t096/browser-dashboard-slack.ts` personal preference and delivery screens); `newtests/t096/forward-upgrade.test.ts` — API-002 credential storage and RECORD-016 ownership and accepted main and released v0.3.0 advance | Native personal mention DMs use self-managed opt-in bound to an explicit current installation mapping and active full-operator authority; generic private-entry notices contain only an authenticated exact-entry link. Team and restricted-role audiences remain TEAM-005. Due and overdue reminders, daily digests, working-hours and timezone scheduling, missed-run recovery and configured-manager escalation remain unbuilt. Personal assignment and form external channels, system notification email, REPORT-002 recipient-specific email, personal-DM provider deletion tracking, real opted-in Slack DM qualification and real mailbox and device receipt remain unproved. Dashboard email stays paused for the system sender and attachment transport prerequisites; mobile push needs Apple and Google accounts. Existing native in-app assignment and form notices, dashboard schedule definitions and Slack delivery history remain intact. |
| `SEQUENCE-001` | Versioned sales sequence authoring | target | partial | `src/core/features/outreach/scheduler.ts`; `src/core/features/drafts/service.ts`; `tests/core/outreach-limits.test.ts` | Reviewed single scheduled messages exist; multi-step definitions, rep authoring and sharing, deal-less enrollments, step threading, internal CC and manual step execution are missing. |
| `SEQUENCE-004` | Sequence enrollment and scheduled steps | target | partial | `src/core/features/outreach/scheduler.ts`; `src/core/features/drafts/service.ts`; `tests/core/outreach-limits.test.ts` | Reviewed single scheduled messages exist; multi-step definitions, rep authoring and sharing, deal-less enrollments, step threading, internal CC and manual step execution are missing. |
| `SEQUENCE-005` | Sequence outcome reports | target | partial | `src/core/features/outreach/scheduler.ts`; `src/core/features/drafts/service.ts`; `tests/core/outreach-limits.test.ts` | Reviewed single scheduled messages exist; multi-step definitions, rep authoring and sharing, deal-less enrollments, step threading, internal CC and manual step execution are missing. |
| `SEQUENCE-002` | Immediate sequence exits and accountable outcomes | target | partial | `tests/core/signals-outreach.test.ts` — OUT-007 OUT-009 SEQUENCE-002 stage move, close and genuine reply end scheduled follow-up atomically; automatic reply and open report do not; `src/core/features/pipelines/movement.ts`; `src/core/features/records/repository.ts`; `src/core/features/outreach/follow-up-outcomes.ts`; `src/core/features/operator/ui/follow-up-outcomes.tsx`; `tests/evidence/contract/SEQUENCE-002/` | Unasserted in the carried evidence: external colleague reply exit; unsubscribe/permanent-bounce stop; complete due-step races for every exit event; persisted-store and process restart preserves exit. Asserted: native human cancellation of one exact reviewed single scheduled message, fresh cancelled-state and first-reason readback, one attributed message.cancelled timeline entry, repeated cancellation refused with unchanged effects, and zero submission from a fresh late dispatcher (not restart proof); reply exit; booking exit; stage exit atomic with stage change; one first exit reason; replay/reopen/late dispatch revive nothing; separate customer outcome counts. |
| `SEQUENCE-003` | Bulk enrollment and rendered batch review | target | missing |  | No implementation found. Reviewed single scheduled messages exist under OUT-009; sequences, batch rendering and batch approval do not. |
| `SEQUENCE-006` | Batch dispatch and isolated review holds | target | missing |  | No implementation found. Reviewed single scheduled messages exist under OUT-009; sequences, batch rendering and batch approval do not. |
| `SEQUENCE-007` | Workflow-triggered enrollment review | target | missing |  | No implementation found. Reviewed single scheduled messages exist under OUT-009; sequences, batch rendering and batch approval do not. |
| `AUTO-001` | Configurable sales workflows and visible execution | target | partial | `tests/core/capture-review.test.ts` — “CAPTURE-004 CAPTURE-005 captured evidence only proposes changes; a person accepts, edits or declines each, and a declined change never returns for the same evidence; activated workflows use separate guarded write authority”; `tests/core/capture-data.test.ts` — “DATA-003 current sales capabilities round-trip without authority and erase across public reads”; `tests/rer/operator-desktop.test.mjs` — “BASE-PUBLIC-003 T099 native operator routes and expanded data views at 1440px”. `tests/core/capture-upgrade.test.ts` — “CAPTURE-007 the capture migration upgrades a store from the previous main with every prior row and queue unchanged”. Workflow helpers include `tests/support/workflow-journey.ts`, `tests/support/workflow-record-journey.ts`, `tests/support/workflow-safety-journey.ts`, `tests/support/workflow-form-journey.ts`, `tests/rer/workflow-journey.mjs` and `tests/agent-door/workflow-pages.mjs` | Native version drafts, retained-snapshot dry runs, preview and activation, persisted runs, internal writes, tasks, explicit operator notices and declared static webhooks are implemented. Remaining: TEAM-005 real sales-admin grants, teams and team rotation or notices; RECORD-014 leads and custom objects; captured and provider call activity trigger integration; ENRICH-001 authorized provider signals; SEQUENCE-003 approval-queue enrollment and inherited sequence exits; OUT-018 and OUT-020 workflow-email obligations; pre-journal 30-day reconstruction, previews above 1,000 matches in either set and complete execution-history pagination. The conservative interim administration boundary is the installation owner under the standing scope rule; scoped delegation and provider boundaries remain unproved. Exact candidate qualification is recorded in Verify. |
| `AUTO-002` | Workflow record-changing actions | target | partial | `tests/core/capture-review.test.ts` — “CAPTURE-004 CAPTURE-005 captured evidence only proposes changes; a person accepts, edits or declines each, and a declined change never returns for the same evidence; activated workflows use separate guarded write authority”; `tests/core/capture-data.test.ts` — “DATA-003 current sales capabilities round-trip without authority and erase across public reads”; `tests/rer/operator-desktop.test.mjs` — “BASE-PUBLIC-003 T099 native operator routes and expanded data views at 1440px”. `tests/core/records-complete.test.ts` — “RECORD-014 typed fields validate edits and preserve paged archived definition meaning through public history and export”. Workflow helpers include `tests/support/workflow-journey.ts`, `tests/support/workflow-record-journey.ts`, `tests/support/workflow-safety-journey.ts`, `tests/support/workflow-form-journey.ts`, `tests/support/workflow-copy-erasure-journey.ts`, `tests/support/workflow-archive-proof.ts` and `tests/rer/workflow-journey.mjs` | Native contact, company and deal set, copy, stamp, clear, arithmetic, stage and associated-deal writes are implemented with typed validation, per-record material approval, current-value guards, durable receipts, loop stops and conditional field or stage undo. Remaining: TEAM-005 scoped sales-admin record and field grants; RECORD-014 leads, custom objects and related targets; product, quote and forecast sidecar actions; created-record archival undo and complete owner-rule selection; pre-journal 30-day reconstruction, form-copy previews without a submission value, per-action preview counts, large matching sets and full-history pagination; complete per-field intervening-edit attribution and record-atomic failure qualification; named typed-user rendering in record summaries; workflow source in reports and API change webhooks; migration mappings and declared rate-limit qualification. The conservative interim activator is the installation owner under the standing scope rule. Exact candidate qualification is recorded in Verify. |
| `AUTO-003` | Workflow activation and history | target | partial | `src/core/features/workflows/engine.ts`; `src/core/features/workflows/planning.ts`; `src/core/features/workflows/record-writes.ts`; `tests/support/workflow-journey.ts`; `tests/support/workflow-record-journey.ts`; `tests/rer/workflow-journey.mjs`, `src/core/features/workflows/preview.ts`, `src/core/features/workflows/schedule.ts`, `tests/agent-door/workflow-pages.mjs` and `tests/agent-door/workflow-delegation.mjs` | Implemented: versioned activation recording the activating administrator, a preview with past-30-day history and its coverage, internal writes applied without a per-record proposal, and a replaced version stopping its delayed runs. The signed draft and native owner proof covers narrow rules beyond 1,000 records and journal entries, tied and private activities, stale reviews, restart and one daily effect per matching record and version. A signed manager acting for the installation owner can find, preview and activate a scheduled contact draft under company policy. Cron resumes past 2,700 nonmatches and records one reversible change. Remaining gaps include pre-journal 30-day reconstruction, reviews too large to store, workflow attribution in reports and API change webhooks, and migration mappings that list each action. No cited test asserts all three acceptance points. |
| `AUTO-004` | Material workflow changes | target | partial | `src/core/features/workflows/engine.ts`; `src/core/features/workflows/record-plans.ts`; `src/core/features/operator/ui/workflows-record-approvals.tsx`; `tests/support/workflow-safety-journey.ts`; `tests/rer/workflow-journey.mjs` and `tests/agent-door/workflow-pages.mjs` | Implemented: amount, close date, won or lost, product, line-item, quote-value and forecast changes and fields marked for approval create one guarded approval item that is accepted, declined or closed after 7 days. The large-book proof checks preview counts and stale approval refusal. The editor label and prevention of contactability grants, consent changes, deletion and merge still need separate proof. Quote and forecast targets await QUOTE-001 and FORECAST-001. |
| `AUTO-005` | Workflow guards and recovery | target | partial | `src/core/features/workflows/engine.ts`; `src/core/features/workflows/record-validation.ts`; `src/core/features/workflows/repository.ts`; `tests/support/workflow-safety-journey.ts`; `tests/support/workflow-journey.ts`, `src/core/features/workflows/delegation.ts`, `tests/agent-door/workflow-authority.mjs` and `tests/agent-door/workflow-custody.mjs` | Implemented: an authority check that marks a version needs re-activation, current-value guards, typed validation, a queued write-rate limit and restart-safe resume of failed runs. Delayed edits recheck the signed decision, the sponsor’s current access, revocation, Pause and Business Stop, including at native approval. Local Pause invalidates a manager review even between Cron ticks. Remaining: TEAM-005 field-level grants, so no refusal names a protected field at activation; complete per-field intervening-edit attribution and record-atomic failure qualification; the loop depth limit is not asserted by a cited test. |
| `AUTO-006` | Undo workflow effects | target | partial | `tests/core/capture-review.test.ts` — “CAPTURE-004 CAPTURE-005 captured evidence only proposes changes; a person accepts, edits or declines each, and a declined change never returns for the same evidence; activated workflows use separate guarded write authority”, which runs `tests/support/workflow-record-journey.ts` and `tests/support/workflow-undo-journey.ts` — workflowUndoJourney. Acceptance 1: workflowRecordJourney undoes the closed-won run after a person edited one contact (the other contact is restored, the edited contact is listed as skipped with who changed it) and workflowUndoJourney reverses a stage move into stage history, attributed in the audit trail. Acceptance 2: workflowUndoJourney undoes a version over a time range with three created deals (the untouched deal is archived, the deal a person edited and the deal a person logged a note on are skipped, each naming who and when), refuses an operator without workflow authority, leaves runs outside the range untouched and reverses the stage move. Acceptance 3: workflowUndoJourney counts messages, Slack notices, notifications, tasks and notes before and after undo and replay (unchanged), shows a scheduled message stays scheduled across a stage reversal, and `tests/support/workflow-journey.ts` keeps the task created by a run after its undo. Code: `src/core/features/workflows/controls.ts`; `src/core/features/workflows/record-writes.ts`; `src/core/features/workflows/record-archive.ts`; `src/core/features/operator/ui/workflows-version-undo.tsx` | No remaining implementation gap is recorded: the done judgment on this row has not been run through a gate. |
| `CALL-001` | Provider-backed click-to-call | target | partial | `src/core/features/calls/`; `tests/core/today-brief.test.ts`; `tests/support/twilio-calls.ts`; `tests/delegation-browser/records-layout.test.ts`; `newtests/t096/collaborator-lifecycle.test.ts` | Implemented first slice: owner-managed encrypted Twilio configuration, replacement and disconnect; contact and linked-deal exact-number review with one attempt; signed ordered callbacks, replay refusal, outside-Orbit logs and owner review of unknown numbers; one call per Rep activities row; contact erasure replay fences and credential-free Records/CLI archives. Calling settings, held review, contact/deal call review and logs are exercised at 1440 and 390. A Twilio test-credential application receipt (sd-orbit-hk1, 26 October 2026) ran the built Worker at an HTTPS loopback origin: the owner saved the account's test credentials through the calling-settings door, and the real dial door made one Calls request, which Twilio accepted with a call receipt (attempt submitted); replaying that operation key was refused before any second request; each of Twilio's documented test refusals (invalid, unroutable, internationally unpermitted and blocked To; invalid From) made one request, returned Twilio's error code and was recorded as an uncertain attempt with no call. Test credentials place no call and send no callbacks, so callbacks, inbound and outside-Orbit logging remain proven only by the signed network-edge fixtures, which cover completed and ringing events; no-answer, busy, canceled and failed dispositions have neither a provider proof nor a fixture. Aircall, a live-account call to an authorized test number with its real callbacks and dispositions, a distinct failed state for Twilio's definite refusals (recorded as uncertain today) and the complete inherited buyer journey remain gaps. |
| `CALL-002` | Consented recordings and cited transcripts | target | partial | `src/core/features/records/manual.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts` | CALL-002: recording and participant-consent enforcement, cited transcripts and speaker review, stale proposals, transcript-based risk evidence, current-access playback, retention, local derivatives and confirmed provider deletion, original buyer-walk steps, provider qualification and state-specific legal qualification remain unproved. Dialing authority remains CALL-001; the complete cross-product steps remain with BOUNDARY-001’s named receiving clauses. |
| `CALL-003` | Participant recording consent and provider deletion | target | partial | `src/core/features/records/manual.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts` | CALL-002: recording and participant-consent enforcement, cited transcripts and speaker review, stale proposals, transcript-based risk evidence, current-access playback, retention, local derivatives and confirmed provider deletion, original buyer-walk steps, provider qualification and state-specific legal qualification remain unproved. Dialing authority remains CALL-001; the complete cross-product steps remain with BOUNDARY-001’s named receiving clauses. |
| `REPORT-001` | Sales dashboards and saved reports | target | done | `src/core/features/analytics/sales-report.ts`; `src/core/features/analytics/sales-population.ts`; `src/core/features/analytics/sales-measures.ts`; `src/core/features/analytics/sales-access.ts`; `src/core/features/analytics/report-shares.ts`; `src/core/features/analytics/native-sources.ts`; `migrations/core/0052_report_shares.sql`; `newtests/t096/report-disclosure.test.ts`; `newtests/t096/browser-sales-report.ts`; `newtests/t096/sales-report-archive.ts` |  |
| `REPORT-002` | Saved dashboard tiles and filters | target | partial | `src/core/features/dashboards/`; `migrations/core/0053_dashboards.sql`; `newtests/t096/report-disclosure.test.ts`; `newtests/t096/dashboard-access-proof.ts`; `newtests/t096/dashboard-archive.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/core/source-onboarding.test.ts`; `src/core/features/dashboards/read-fences.ts`; `newtests/t096/dashboard-backend-proof.ts` | Nine-tile composition, viewer-fenced figures/drill rows, Owner/Pipeline/US date/Region filters, named/workspace sharing, personal defaults, unavailable/error/no-value/late evidence, PDF and tile CSV, versioned custody, paused restore and erasure are implemented. TEAM-005 inherits team filter/sharing/default/restricted sellers; RECORD-016 later owner kinds; NOTIFY-003 the later delivery model. Owner-chosen Dashboard ready routing and separately audited owner enablement send one generic Slack notice and authenticated link per occurrence/channel; replay, rate limits, failure/retry, held uncertainty and non-resuming safety suspension are proven. Email remains paused: the relay rejects attachments and no system notification sender exists; weekly recipient-specific email, next-send email revocation, email attempts and email retry/uncertain behavior remain gaps. PDF rejects text outside WinAnsi. Live forecasts apply the workspace calendar day and shared-field bindings; saved forecasts keep their original UTC definition and measured result. Every composed response rechecks its original dashboard, saved sources and permitted source rows after the final metadata read. Real team roles, audiences/defaults and restricted sellers remain TEAM-005; daily/weekly/monthly recipient-specific email and its revocation, failure, uncertainty and no-resend provider proof remain blocked on the system sender and attachment transport. No real provider delivery or release acceptance is claimed. |
| `REPORT-003` | Dashboard sharing and defaults | target | partial | `src/core/features/dashboards/`; `migrations/core/0053_dashboards.sql`; `newtests/t096/report-disclosure.test.ts`; `newtests/t096/dashboard-access-proof.ts`; `newtests/t096/dashboard-archive.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/core/source-onboarding.test.ts`; `src/core/features/dashboards/read-fences.ts`; `newtests/t096/dashboard-backend-proof.ts`; `newtests/t096/report-time-boundaries.test.ts` — “report periods compare instants across ISO precision and timezone equality boundaries” (native named view, denied edits, dashboard-share revocation and default-directory privacy); `newtests/t096/report-disclosure.test.ts` — “REPORT-002 REPORT-003 REPORT-004 a manager’s Tile board composes viewer-fenced reports and exports; REPORT-001 a US monthly two-pipeline report reconciles won/lost/open deals, reasons and rep activities by drill-through, discloses its basis, and leaks nothing after revocation or late evidence” (named viewer figures and drill-through, revoked-share refusal and default removal at both widths) | Nine-tile composition, viewer-fenced figures/drill rows, Owner/Pipeline/US date/Region filters, named/workspace sharing, personal defaults, unavailable/error/no-value/late evidence, PDF and tile CSV, versioned custody, paused restore and erasure are implemented. TEAM-005 inherits team filter/sharing/default/restricted sellers; RECORD-016 later owner kinds; NOTIFY-003 the later delivery model. Owner-chosen Dashboard ready routing and separately audited owner enablement send one generic Slack notice and authenticated link per occurrence/channel; replay, rate limits, failure/retry, held uncertainty and non-resuming safety suspension are proven. Email remains paused: the relay rejects attachments and no system notification sender exists; weekly recipient-specific email, next-send email revocation, email attempts and email retry/uncertain behavior remain gaps. PDF rejects text outside WinAnsi. Live forecasts apply the workspace calendar day and shared-field bindings; saved forecasts keep their original UTC definition and measured result. Every composed response rechecks its original dashboard, saved sources and permitted source rows after the final metadata read. Real team roles, audiences/defaults and restricted sellers remain TEAM-005; daily/weekly/monthly recipient-specific email and its revocation, failure, uncertainty and no-resend provider proof remain blocked on the system sender and attachment transport. No real provider delivery or release acceptance is claimed. |
| `REPORT-004` | Dashboard export and scheduled delivery | target | partial | `src/core/features/dashboards/`; `migrations/core/0053_dashboards.sql`; `newtests/t096/report-disclosure.test.ts`; `newtests/t096/dashboard-access-proof.ts`; `newtests/t096/dashboard-archive.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/core/source-onboarding.test.ts`; `src/core/features/dashboards/read-fences.ts`; `newtests/t096/dashboard-backend-proof.ts` | Nine-tile composition, viewer-fenced figures/drill rows, Owner/Pipeline/US date/Region filters, named/workspace sharing, personal defaults, unavailable/error/no-value/late evidence, PDF and tile CSV, versioned custody, paused restore and erasure are implemented. TEAM-005 inherits team filter/sharing/default/restricted sellers; RECORD-016 later owner kinds; NOTIFY-003 the later delivery model. Owner-chosen Dashboard ready routing and separately audited owner enablement send one generic Slack notice and authenticated link per occurrence/channel; replay, rate limits, failure/retry, held uncertainty and non-resuming safety suspension are proven. Email remains paused: the relay rejects attachments and no system notification sender exists; weekly recipient-specific email, next-send email revocation, email attempts and email retry/uncertain behavior remain gaps. PDF rejects text outside WinAnsi. Live forecasts apply the workspace calendar day and shared-field bindings; saved forecasts keep their original UTC definition and measured result. Every composed response rechecks its original dashboard, saved sources and permitted source rows after the final metadata read. Real team roles, audiences/defaults and restricted sellers remain TEAM-005; daily/weekly/monthly recipient-specific email and its revocation, failure, uncertainty and no-resend provider proof remain blocked on the system sender and attachment transport. No real provider delivery or release acceptance is claimed. the managed mail relay cannot carry PDF/CSV attachments and Orbit has no system notification sender for active operators or collaborators. Email stays paused with no outbound. Weekly recipient-specific email copies, next-send email revocation, queued/sent/failed/uncertain email attempts and email retry/uncertain behavior remain unproven. |
| `FORECAST-001` | Weighted forecasts, quotas and revenue schedules | target | done | Acceptance 1: `newtests/t096/browser-journeys.test.ts` — CAPTURE-010 workspace rules, OUT-017 OUT-023 record mail, FORM-001 mapped, picklist, hidden and framed capture, RECORD-016 reviewed ownership and FORECAST-001 USD weighted value, override, quotas and recurring schedules preserve prior snapshots; extended `newtests/t096/browser-forecast-journey.ts` — forecastBrowserJourney (USD 10,000 at 30% and USD 20,000 at 60% give USD 15,000 on the route and the page; documented override with actor, reason and time; one deal closed won; per-rep monthly and quarterly quota attainment; recurring and one-time schedule lines; prior as-of snapshot unchanged; at 1440 and 390); push Verify fold-domain-1 in shards (batch-4); `src/core/features/forecast/`; `migrations/core/0048_forecasts.sql`; `newtests/t096/forward-upgrade.test.ts`. Team quota membership and the rep and team quota comparison are TEAM-006 acceptance 2. | |
| `QUOTE-001` | Products, quotes and signatures | target | missing |  | No implementation found. No implementation of this complete target flow was found. |
| `INTEGRATE-001` | Dial and Calendly bookings | target | partial | `src/core/features/ingestion/booking-webhooks.ts`; `src/core/features/ingestion/calendly-setup.ts`; `tests/core/source-onboarding.test.ts` | Calendly signed booking ingestion and guided callback registration exist; native Dial links and complete reschedule/completion lifecycle are missing. |
| `INTEGRATE-002` | Zoom meetings and preparation | target | missing |  | No implementation found. No implementation of this complete target flow was found. |
| `INTEGRATE-003` | Nectar and Stripe billing context | target | missing |  | No implementation found. No implementation of this complete target flow was found. |
| `INTEGRATE-004` | HappyToHelp, Help Scout and Zendesk account context | target | missing |  | No implementation found. No implementation of this complete target flow was found. |
| `INTEGRATE-005` | Slack notice routing and allowed content | target | done | Acceptance 1 through 4: `tests/core/source-onboarding.test.ts` — NOTIFY-003 opt-in personal mention DMs recheck identity and access, withdraw on deletion and hold uncertainty; REPORT-004 explicitly enabled Slack schedules respect DST, hold uncertainty and never resume; email stays paused; INTEGRATE-005 INTEGRATE-009 INTEGRATE-010 INTEGRATE-011 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions; BOUNDARY-001 current USD sales journey respects product boundaries and exposes unresolved provider setup; SIGNAL-001 SIGNAL-009 OPP-004 OPP-007 OUT-001 source onboarding authenticates inert connection tests, ranks real evidence and preserves customer reply through reviewed send (extended `tests/support/slack-notices-proof.ts` — proveSlackNotices: bot token and signing secret connected in Settings and never read back; channel list limited to eligible channels; external and non-member channels refused with 400, and the Settings read afterwards holds no route for either; stage and overdue-task notices post once and replay adds nothing; only the fixed allowed content keys stored and forbidden text absent; the private-account notice carries event kind and link only; extended `tests/support/dashboard-slack-proof.ts` — explicitly enabled Dashboard ready posts once, replay adds nothing, and it carries only event kind and a token-free link whose dashboard data is refused without Orbit sign-in, with no name, figure, count, PDF, CSV, image or dashboard action); `newtests/t096/browser-dashboard-slack.ts` through `newtests/t096/report-disclosure.test.ts` (Settings shows the channel and Dashboard ready at 1440 and 390; the linked page answers 401 without sign-in); push Verify core-3 in shards (batch-12) and fold-domain-0 in shards (batch-8); `src/core/features/slack/`; `migrations/core/0051_slack_notices.sql` |  |
| `INTEGRATE-009` | Slack identity and single-use actions | target | partial | `src/core/features/slack/`; `migrations/core/0051_slack_notices.sql`; `tests/core/source-onboarding.test.ts`; `tests/support/slack-notices-proof.ts`; `tests/support/slack-actions-proof.ts`; `tests/support/slack-archive-proof.ts`  Acceptance 3 atomic failure and retry: `tests/core/source-onboarding.test.ts` — NOTIFY-003 opt-in personal mention DMs recheck identity and access, withdraw on deletion and hold uncertainty; REPORT-004 explicitly enabled Slack schedules respect DST, hold uncertainty and never resume; email stays paused; INTEGRATE-005 INTEGRATE-009 INTEGRATE-010 INTEGRATE-011 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions; BOUNDARY-001 current USD sales journey respects product boundaries and exposes unresolved provider setup; SIGNAL-001 SIGNAL-009 OPP-004 OPP-007 OUT-001 source onboarding authenticates inert connection tests, ranks real evidence and preserves customer reply through reviewed send (extended `tests/support/slack-actions-proof.ts`: a real D1 trigger aborts task insertion through the signed action route; background completion leaves the issued token, prior notice, action, task, series and timeline unchanged; removing the fault and resubmitting the same issued action creates one attributed Slack task and consumes once; replay adds no effect).| Unasserted in the carried evidence: foreign app refused; foreign enterprise refused; foreign user.team_id refused; lost native access refused; changed timestamp cannot reuse spent action id; no mail editing; no mail approval; acknowledgment cannot accept proposed handoff; mapping grants no native/content/delegation authority. Asserted: unsigned signature refusal; stale signature refusal; unmapped/foreign/revoked/removed identities leave state unchanged; acknowledgment names operator; task names creator/owner; task retains Slack source attribution.; no customer send from Slack. Atomic action consumption rolls back with failed task insertion, and the same issued action retries once without replay effects. |
| `INTEGRATE-010` | Slack delivery failures and destination safety | target | done | Acceptance 1 through 4: `tests/core/source-onboarding.test.ts` — NOTIFY-003 opt-in personal mention DMs recheck identity and access, withdraw on deletion and hold uncertainty; REPORT-004 explicitly enabled Slack schedules respect DST, hold uncertainty and never resume; email stays paused; INTEGRATE-005 INTEGRATE-009 INTEGRATE-010 INTEGRATE-011 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions; BOUNDARY-001 current USD sales journey respects product boundaries and exposes unresolved provider setup; SIGNAL-001 SIGNAL-009 OPP-004 OPP-007 OUT-001 source onboarding authenticates inert connection tests, ranks real evidence and preserves customer reply through reviewed send (extended `tests/support/slack-notices-proof.ts`, `tests/support/dashboard-slack-proof.ts` and `tests/support/slack-archive-proof.ts`: a pending share before delivery and signed channel_shared, channel_unshared and member_left_channel events suspend the route with no post and never resume it; signed safety-event replay has one effect; a rate limit then one send with visible notice and channel state; an unaccepted failure held failed until an administrator retries; a timeout held uncertain with no resend and retry refused; shared, archived, frozen and departed-bot channels refused at the pre-post check with no post, and setup refusing shared, pending-shared, org-shared, frozen, archived and foreign-context channels; revoked credentials show unresolved setup in Settings and Connected products while an in-app stage move works and notices pause; the reconnect sends no old notice, and with the mapping and route re-confirmed after it, every unused action from a message posted before the reconnect answers Not changed and changes no Slack action or task); push Verify core-3 in shards (batch-12); `src/core/features/slack/`; `migrations/core/0051_slack_notices.sql` |  |
| `INTEGRATE-011` | Slack portable definitions and deletion | target | partial | `src/core/features/slack/`; `migrations/core/0051_slack_notices.sql`; `tests/core/source-onboarding.test.ts`; `tests/support/slack-notices-proof.ts`; `tests/support/slack-actions-proof.ts`; `tests/support/slack-archive-proof.ts` | Unasserted in the carried evidence: restored pending deletion held for fresh confirmation; Settings/status/unresolved at 1440; Settings/status/unresolved at 390; call/meeting notice; exact allowed field/link safety. Asserted: history portable exactly; bot/signing credentials absent; routing restored paused; mapping provenance portable without authority; no restored action credentials; stored notice content redacted; provider deletion requested; nonempty deletion set has confirmed outcomes; booking notice; won-deal and handoff notices. |
| `INTEGRATE-006` | QuickBooks Online and Xero accounting handoff | target | missing |  | No implementation found. No implementation of this complete target flow was found. |
| `INTEGRATE-007` | Mailchimp audience and suppression handoff | target | partial | `src/core/features/marketing/`; `src/core/features/settings/connected-products.ts`; `src/core/features/operator/ui/mailchimp-settings.tsx`; `src/core/features/operator/ui/mailchimp-preview.tsx`; `tests/core/launch-suppression.test.ts`; `tests/core/source-onboarding.test.ts`; `tests/evidence/contract/INTEGRATE-007/mailchimp-live-2026-10-27.json` | Remaining: the consent and member ledger is not yet reconciled by a populated DATA-003 export and restore comparison; refusals for a non-owner administering the connection and for a collaborator handing off are not asserted; Settings reads connected before Mailchimp has checked the webhook address; an unchanged member gets no provider read; Orbit shows its webhook address and the owner adds it in Mailchimp (Orbit does not register it), and only a quick tunnel to a loopback harness has received Mailchimp’s calls, not a hosted installation; Mailchimp’s optional webhook signing is not verified, so the unguessable address is the authority; merging contacts does not carry consent or member links to the survivor, which previews as unknown until consent is recorded again; one handoff makes at most 100 provider requests and reports what remains; the installation owner administers the connection until TEAM-005; Mailchimp deletions are sent after Orbit’s accepted changes and on the owner’s confirmation, not by the scheduled Worker run. The third Acceptance sentence, the complete US buyer walk, belongs to whichever BOUNDARY-001 clause ships last and is not met here: INTEGRATE-001, CALL-001 and CALL-002 are partial, and INTEGRATE-002, INTEGRATE-003, INTEGRATE-004, INTEGRATE-006, INTEGRATE-008 and QUOTE-001 are missing. |
| `INTEGRATE-008` | Buoy post-sale handoff | target | missing |  | No implementation found. No implementation of this complete target flow was found. |
| `ENRICH-001` | Licensed enrichment and change signals | target | partial | `src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts` | Captured evidence proposes field changes; licensed sources, scheduled news/job signals and enrichment waterfalls are missing. |
| `API-001` | Versioned public record API | target | partial | `src/core/features/ingestion/routes.ts`; `src/core/features/delegation/protocol.ts`; `tests/core/source-onboarding.test.ts`; `tests/delegation/authority-regressions.test.ts`; `src/core/features/api/credentials.ts`; `src/core/features/api/routes.ts`; `migrations/core/0065_api_credentials.sql`; `tests/support/api-credentials-proof.ts`; `tests/core/archive-transfer.test.ts`; `tests/core/onboarding-archive.test.ts`; `tests/core/operator-erasure.test.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/core/contact-erasure.test.ts` | API-001: the remaining original versioned resource surface and complete acceptance journey, outbound subscription security, delivery and replay controls, their custody and erasure, provider security and legal qualification remain unproved. The standalone scoped deal credential journey is asserted; current inbound-source authority remains SIGNAL-009; narrow application delegation remains DELEGATE-001; later resource behavior remains with its named owning clauses. API-004 now proves live scoped close-date, owner-id and buying-context product reads across two installations; the remaining original resource obligations above stay unproved. |
| `API-002` | Named API credential lifecycle | target | partial | `src/core/features/ingestion/routes.ts`; `src/core/features/delegation/protocol.ts`; `tests/core/source-onboarding.test.ts`; `tests/delegation/authority-regressions.test.ts`; `src/core/features/api/credentials.ts`; `src/core/features/api/routes.ts`; `migrations/core/0065_api_credentials.sql`; `tests/support/api-credentials-proof.ts`; `tests/core/archive-transfer.test.ts`; `tests/core/onboarding-archive.test.ts`; `tests/core/operator-erasure.test.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/core/contact-erasure.test.ts` | API-001: the remaining original versioned resource surface and complete acceptance journey, outbound subscription security, delivery and replay controls, their custody and erasure, provider security and legal qualification remain unproved. The standalone scoped deal credential journey is asserted; current inbound-source authority remains SIGNAL-009; narrow application delegation remains DELEGATE-001; later resource behavior remains with its named owning clauses. API-004 now proves live scoped close-date, owner-id and buying-context product reads across two installations; the remaining original resource obligations above stay unproved. |
| `API-003` | Outgoing webhooks and safe replay | target | partial | `src/core/features/ingestion/routes.ts`; `src/core/features/delegation/protocol.ts`; `tests/core/source-onboarding.test.ts`; `tests/delegation/authority-regressions.test.ts`; `src/core/features/api/credentials.ts`; `src/core/features/api/routes.ts`; `migrations/core/0065_api_credentials.sql`; `tests/support/api-credentials-proof.ts`; `tests/core/archive-transfer.test.ts`; `tests/core/onboarding-archive.test.ts`; `tests/core/operator-erasure.test.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/core/contact-erasure.test.ts` | API-001: the remaining original versioned resource surface and complete acceptance journey, outbound subscription security, delivery and replay controls, their custody and erasure, provider security and legal qualification remain unproved. The standalone scoped deal credential journey is asserted; current inbound-source authority remains SIGNAL-009; narrow application delegation remains DELEGATE-001; later resource behavior remains with its named owning clauses. |
| `API-004` | A scoped integration reads a deal's close date, owner and product fields | target | done | Acceptance 1 through 5: `tests/delegation/authority-regressions.test.ts` — API-002 native credential lifecycle and delegation D1 reject ambient cookies, scope escalation, expiration, disable and revocation on every read and write; extended `tests/support/api-credentials-proof.ts` — proveScopedDealFields; push Verify core-6 in shards (batch-9). | |
| `MOBILE-001` | Sales on mobile and desktop | target | partial | `tests/e2e/operator.spec.mjs`; `tests/delegation-browser/viewport.test.ts`; `newtests/t096/report-disclosure.test.ts` | Responsive native web journeys exist; native mobile apps, offline conflict handling, push reminders and phone composing under OUT-017/OUT-019 are missing. |
| `DATA-003` | Full-target portability, privacy and audit | target | done | Acceptance 1: `tests/core/source-onboarding.test.ts` — NOTIFY-003 opt-in personal mention DMs recheck identity and access, withdraw on deletion and hold uncertainty; REPORT-004 explicitly enabled Slack schedules respect DST, hold uncertainty and never resume; email stays paused; INTEGRATE-005 INTEGRATE-009 INTEGRATE-010 INTEGRATE-011 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions; BOUNDARY-001 current USD sales journey respects product boundaries and exposes unresolved provider setup; SIGNAL-001 SIGNAL-009 OPP-004 OPP-007 OUT-001 source onboarding authenticates inert connection tests, ranks real evidence and preserves customer reply through reviewed send (extended `tests/support/slack-notices-proof.ts` and `tests/support/slack-archive-proof.ts`: a contact erased while Slack is revoked leaves a provider deletion pending at the Records export; the restore holds it as needing administrator confirmation, and after the restored installation reconnects and processes, Settings still lists it held and no chat.delete is sent); push Verify core-3 in shards (batch-12). Acceptance 2 and 3: `tests/core/capture-data.test.ts` — DATA-003 current sales capabilities round-trip without authority and erase across public reads (extended `tests/support/current-sales-data.ts` and `tests/support/current-sales-archive.ts`: every current category populated; part and category content digests reconcile after export, empty restore and export again; anonymous audit retained; export permission independent and anonymous export refused; credentials, sessions, collaborator, publication and agent authority and scheduled dispatch approval do not travel; after a contact erasure every current read, search, report, AI preview, form, export and replay fence holds; `tests/support/current-sales-local.ts`); push Verify core-7 in shards (batch-1); `scripts/installer/portability-policy.mjs`; `newtests/t096/forms-native.test.ts`; `tests/core/crm-import-erasure.test.ts` |  |
| `OPS-001` | Owned operation and explicit provider failures | target | partial | `src/core/features/identity/accounts.ts`; `src/core/features/identity/domain-policy.ts`; `src/core/features/identity/store.ts`; `tests/core/provider-redirects.test.ts`; `tests/support/sign-in-domains.ts`; `tests/delegation-browser/records-layout.test.ts` | Implemented first slice: installation-owner per-domain requirements on the linked OIDC provider; atomic active full-operator and matching verified-email admission; policy, operator and linked-provider fences on subsequent requests; an uninvited or unverified identity is refused. The existing `/auth/oidc/auth/callback` remains unchanged. Required domains fence non-owner email sessions while owner email recovery and unrestricted-domain magic links remain available. Policy and refused sign-in screens are exercised at 1440 and 390. Direct Google Workspace/Microsoft Entra account proof and the remaining operational, connector and mobile surface remain gaps. |
| `BOUNDARY-001` | Separate products and US-first delivery | target | partial | `tests/core/source-onboarding.test.ts` — INTEGRATE-005 INTEGRATE-009 INTEGRATE-010 INTEGRATE-011 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions (extended `tests/support/slack-notices-proof.ts` — proveSlackNotices: a person-authored native handoff and the won transition correlate their exact source identities to one stored notice and one complete Slack submission each; distinctive saved products, commitments, handoff content, closing reason and USD amount are absent from stored content and submitted text, blocks and metadata; fixed permitted fields and token-free Orbit links; linked record data refuses an anonymous read; stale native handoff review and repeated processing add no notice); `src/core/features/settings/connected-products.ts`; `src/core/features/operator/ui/connected-products.tsx`; `src/core/features/ingestion/booking-webhooks.ts`; `tests/core/signals-outreach.test.ts`; `tests/support/sales-tasks.ts`; `tests/evidence/contract/BOUNDARY-001/` | Unasserted in the carried evidence: product states and owned jobs; 1440 browser proof; 390 browser proof; full CRM scope retained. Asserted: no products, commitments or amounts in the exact won-deal and person-authored internal handoff Slack notices; Slack disconnected state; signed Calendly intake links deal; manual call log on deal; exact review and send; USD amount unchanged; booking, manual work and setup send no mail; connected and awaiting Calendly and Cal.com state; unavailable products enumerated; Slack actual state; no substituted connector. The complete buyer walk stays with the last-shipping named clause; live Slack and TEAM-005 qualification and all existing provider, consent and receiving-product prerequisites remain unchanged. |
| `AGENT-001` | Keep the customer graph current with evidence | push-further | partial | `src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts`; `tests/delegation/brief-handoff.test.ts` | Reviewed provenance-bound capture updates exist; call/enrichment graph maintenance and stakeholder inference are not complete. |
| `AGENT-002` | Explain stalled deals and contradictory commitments | push-further | done | `tests/delegation-browser/today-brief.test.ts` — a seller starts the day from the brief, plans a meeting, reviews an agent handoff and a colleague opens a mention that keeps its entry in view, in the browser at 1440 and 390: riskJourney in `tests/delegation-browser/risk-journey.mjs` inspects recorded roles, reported opens without a reply, overdue promise and task, stale stage and contradictory commitment and call dates, exact citations and working source links, observation apart from inference and proposed tasks, invalid AI quote refusal, dismissal with reason and reload, attributed required-role adjustment and approved task readback; unchanged sales, stakeholder, commitment, forecast, draft and mail inventories in `tests/support/browser-risk-data.ts`; `tests/core/today-brief.test.ts` — BRIEF-003 AI-001 AI-002 AI-003 AI-004 an account summary is sent only as previewed, must cite the brief, and fails visibly without disturbing the brief; AGENT-002 absent decision-maker and conflicting recorded commitments yield cited risks, dismissal and reviewed tasks; `tests/core/launch-reply-authority.test.ts` — AGENT-002 reported opens without a reply become an inferred, cited deal risk (within the OUT-015 journey) | |
| `AGENT-003` | Follow the next action through to a customer outcome | push-further | partial | `src/core/features/today/promises.ts`; `src/core/features/today/plan-actions.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/today-brief.test.ts`; `tests/core/signals-outreach.test.ts` | Brief promises, handoffs and reviewed scheduled outreach exist; durable cross-step quote-to-close outcome supervision is missing. |
| `AGENT-004` | Controlled research and workflow evidence | push-further | partial | `src/core/features/assistance/provider.ts`; `src/core/features/delegation/protocol.ts`; `tests/core/assistance.test.ts`; `tests/delegation/authority-regressions.test.ts` | AGENT-004: configurable selected-account research, licensed adapter qualification, allowlisted MCP tools, exact egress preview, enforceable USD budgets, cited schema-valid workflow proposals, hostile-content and revocation journeys, custody, provider retention and legal qualification remain unproved. Purchased enrichment remains ENRICH-001, workflow execution AUTO-001 and AUTO-002, narrow delegation DELEGATE-001 and expanded roles TEAM-005. |
| `AGENT-005` | Licensed research adapters and bounded spend | push-further | partial | `src/core/features/assistance/provider.ts`; `src/core/features/delegation/protocol.ts`; `tests/core/assistance.test.ts`; `tests/delegation/authority-regressions.test.ts` | AGENT-004: configurable selected-account research, licensed adapter qualification, allowlisted MCP tools, exact egress preview, enforceable USD budgets, cited schema-valid workflow proposals, hostile-content and revocation journeys, custody, provider retention and legal qualification remain unproved. Purchased enrichment remains ENRICH-001, workflow execution AUTO-001 and AUTO-002, narrow delegation DELEGATE-001 and expanded roles TEAM-005. |
| `SURFACE-001` | Registry and complete sales jobs | target | partial | `agent-surface.json`; `scripts/agent-surface.ts`; `tests/agent-door/native-journey.mjs`; `tests/support/agent-door-proof.ts` | Implemented: a registry of 23 tools, 10 resources and two non-tool reasons, and a seller-day journey on Orbit's own fixtures. Remaining: tools for customer messages, sequences, quotes, files and integrations, and Core ids and non-tool reasons covering every row of this table; the Base conformance result for the complete registry is not asserted by a cited test. |
| `SURFACE-002` | Internal sales work | target | partial | `src/core/features/agent-door/records.ts`; `src/core/features/agent-door/drafts.ts`; `src/core/features/agent-door/handoffs.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts` | Implemented: record, draft, handoff, forecast and report-definition writes compute standard under company policy. Remaining: no task, deal-move or Undo tool is declared, and read item counts are not asserted. |
| `SURFACE-003` | Customer and provider exposure | target | missing |  | No complete MCP registry, class computation and company-policy conformance journey proves this Orbit delta. |
| `SURFACE-004` | Money and commitments | target | missing |  | No complete MCP registry, class computation and company-policy conformance journey proves this Orbit delta. |
| `SURFACE-005` | Provider person-only steps | target | missing |  | No complete MCP registry, class computation and company-policy conformance journey proves this Orbit delta. |
| `SURFACE-006` | Access and protective settings | target | missing |  | No complete MCP registry, class computation and company-policy conformance journey proves this Orbit delta. |
| `SURFACE-007` | Irreversible and sensitive data | target | missing |  | No complete MCP registry, class computation and company-policy conformance journey proves this Orbit delta. |
| `SURFACE-008` | Running automation | target | partial | `src/core/features/agent-door/workflow-management.ts`, `agent-surface.json`, `tests/agent-door/workflow-delegation.mjs`, `tests/agent-door/workflow-authority.mjs` and `tests/agent-door/workflow-custody.mjs`, with `tests/agent-door/workflow-conversation.mjs` | Drafts and preview compute standard. Activating or pausing scheduled literal changes to the triggering contact’s timezone or job title computes live for workflows. Signed company policy can allow, hold or block the exact version. This grants no outreach authority. Changing contact evidence invalidates pending first and follow-up email approvals. Broader workflow actions and provider routing including Slack remain open. |
| `SURFACE-009` | Saved sales actions under company policy | target | missing |  | No complete MCP registry, class computation and company-policy conformance journey proves this Orbit delta. |
| `SURFACE-010` | Sales events and handoffs | target | partial | `src/core/features/agent-door/evidence.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts` | Implemented: orbit.events.list returns attributed native activity, and records, signals, drafts, reports and operations read as resources. Remaining: the declared contact, company, deal, message, sequence, workflow, quote and file resources, and booking, reply, stage, quote and Buoy handoff events by one identity across channels. |
| `SURFACE-011` | Sales overview and provider spend | target | partial | `src/base/modules/agent-door/audit.ts`; `src/base/modules/agent-door/pages.ts`; `tests/agent-door/native-journey.mjs` | Implemented: the /agents audit reads every call of the seller-day journey with its policy decision and reports no difference from policy. Remaining: reconciliation by class and decision for customer messages, binding quotes and financial work, reserved and actual provider cost with explicit caps, and the seeded fixture week. |
| `SURFACE-012` | Embedded sales agents | target | missing |  | No complete MCP registry, class computation and company-policy conformance journey proves this Orbit delta. |
| `SURFACE-013` | Stranger specialist’s seeded week | target | partial | `tests/agent-door/native-journey.mjs`; `agent-surface.json`; `docs/AGENT-DOOR.md` | Implemented: a seller-day journey that reads fixtures, updates a record, replays a write and refuses a stale handoff, then reads the audited write. Remaining: link arrivals, explain a stalled deal, follow a promise, send permitted follow-up and hand a won deal to Buoy; the held-policy leg and the cross-run comparison. |
| `BASE-AGENT-001` | One MCP door per seed | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert initialize on both the 2026-07-28 and 2025-11-25 revisions. Not asserted in the cited seed tests: server / discover, unsupported-version refusal, tools / list order and cache fields, foreign Origin 403, HeaderMismatch and the 413 oversize refusal. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-002` | The seed's jobs are tools, through the UI's own actions | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert tools that call the native record, draft and handoff actions and refuse with stable codes such as revision_conflict and policy_blocked. Not asserted in the cited seed tests: core clause coverage by tools or non-tool reasons for the planned jobs (messages, sequences, quotes, files, integrations), outputSchema validation of every fixture result and embedded agents appearing as calls to the same tools. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-003` | Records are resources | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/support/agent-door-local-proof.ts` via the existing managed owner claim in `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert ten resource templates, the untrusted marker on report data and one refusal for an unregistered resource. The native selected-opportunity consent and PKCE journey also reads the selected resource and proves identical complete public responses for an existing unselected company and a missing company under autonomous and held company policies, retaining permitted review and audit records, native state, scope refusals and revocation. Not asserted in the cited seed tests: complete primary-type template coverage, two-role read parity with the UI, out-of-scope and missing parity beyond this selected-grant company slice, remaining write resource_link read-back, file byte-budget refusal with no partial content, and full customer-text untrusted marking qualification. Carried company resource-link proof is retained. Expanded-role qualification remains subject to TEAM-005 contract cleanup and new-main qualification; published-client and enterprise authorization receipts remain unclaimed. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-004` | Business identity and short-lived, audience-bound tokens | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert RFC 9728 protected-resource metadata, Business-bound owner tokens, 401 for a wrong audience or unmapped subject, and refusal of an outstanding token after the sponsor changes email. Not asserted in the cited seed tests: token lifetime and consent-revocation limits. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-005` | An agent acts as a person in a role, never more | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert 403 when a scope is missing, action as the mapped person and refusal after native teammate removal. Not asserted in the cited seed tests: role narrowing per record and grant self-escalation probes. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-006` | Every action declares its risk class | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert standard and sensitive classes computed for orbit tools and sensitive calls blocked by company policy. Not asserted in the cited seed tests: the external, money, commitment, destructive, access, security, live and gated classes, which no declared tool computes (SURFACE-003 to SURFACE-008). The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-007` | The company's policy decides, at one chokepoint | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert policy_unset before a company policy is adopted, then autonomous, paused and blocked decisions at the one door. Not asserted in the cited seed tests: held-class approvals executed through the door for a sales action. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-008` | Truthful attribution | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert a native timeline entry naming the agent for its sponsor (for example "Ari for Morgan Lee"). Not asserted in the cited seed tests: attribution for provider steps and the person-only approval path. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-009` | Every agent action is audited with its class and decision | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert audit rows with tool, outcome, idempotency key and the actual resource, and an audit page with no difference from policy. Not asserted in the cited seed tests: class and decision columns across every class. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-010` | Agents can follow changes | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert orbit.events.list returning attributed native activity. Not asserted in the cited seed tests: change-following subscriptions and signed outbound event delivery. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-011` | Limits are policy, and Pause stops everything | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert Pause stopping replays and a blocked class refusing without effect. Not asserted in the cited seed tests: capacity limits and provider-spend caps. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
| `BASE-AGENT-012` | Writes are idempotent and conflict-safe | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` — sellerDay: accepted native record update followed by changed declared value with the same key, target and expected revision under a new JSON-RPC id returns idempotency_conflict, with no successful structured content and unchanged operation witness, native record and history | The door ships and the cited tests assert one retained outcome for a replayed idempotency key, revision_conflict for a stale revision, and paused or blocked replays leaving the record unchanged. Remaining seed qualification: dropped-stream recovery, 24-hour outcome retention, stale-refusal current-revision details, cross-person job isolation and general concurrent writes. No clause-specific hold is released; TEAM-005 contract cleanup and qualification prerequisites remain unchanged. The full acceptance depends on the Base conformance runner in the source verification gate and the remaining seed qualification. |
| `BASE-AGENT-013` | Manifest, docs and the conformance journey | target | partial | `src/base/modules/agent-door/index.ts`; `src/core/features/agent-door/index.ts`; `agent-surface.json`; `tests/support/agent-door-proof.ts`; `tests/core/managed-owner.test.ts`; `tests/agent-door/native-journey.mjs` | The door ships and the cited tests assert a manifest generated from the registry (scripts/agent-surface.ts) and a seeded seller-day journey run by the Base harness. Not asserted in the cited seed tests: the generated /docs/agents page content for the planned jobs and the held-policy leg of the journey. The full acceptance is proven only by the Base conformance runner in the source verification gate, which this audit did not re-run. |
