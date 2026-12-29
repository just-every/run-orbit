import { approvalState } from './approvals.ts'
import type { AuditRow } from './audit.ts'
import { activityOutcome, approvalStatus, approvedDid, ranUnasked } from './page-words.ts'
import { kindWords } from './standing.ts'
import type { Runtime } from './types.ts'

/** The newest calls the page looks through, so that one page view never scans the whole audit. */
const recent = 'SELECT * FROM agent_door_audit ORDER BY sequence DESC LIMIT 2000'
// A read nobody was asked about. One that waited for a person is work.
const reading = `(json_extract(a.row,'$.tool')='resources/read' OR json_extract(a.row,'$.tool') IN (SELECT value FROM json_each(?)))
  AND json_extract(a.row,'$.approval') IS NULL`

export interface Work {
  row: string; state: string | null; expires: string; yes: string | null; code: string | null; did: string | null; item: string | null
  uncertain?: number | null; started?: number | null
  /** The kind of send a lasting yes let go. */ surface: string | null
}
// A request that ran is one entry, at the time it ran: its question and its repeats are left out.
const ranApart = `EXISTS(SELECT 1 FROM agent_door_audit ran WHERE ran.id=json_extract(p.result,'$.execution_id') AND ran.id<>a.id)`
/** `unran`: a request on which nothing ran, so this row is its question. `answered` is when a person closed it. */
export interface Asked { unran: number; answered: string | null }
export interface Reading { row: string; count: number }

/** The kind of send whose lasting yes the audit row `from` names. */
export const lastingKind = (from: string) => `(SELECT s.surface FROM agent_door_standing_approvals s WHERE s.id=json_extract(${from}.row,'$.standing_approval')) AS surface`

/** What became of a call. The admission audit stays as history; a request that waited shows its current state. */
export function workStatus(rt: Runtime, record: Work, row: AuditRow): string {
  // Older audit rows can predate the flag. The saved answer still knows whether the effect is in doubt.
  if (record.state === 'refused' && record.uncertain) return approvalStatus('uncertain', record.code, false, false)
  if (record.state && (row.outcome === 'pending' || row.outcome === 'running')) return approvalStatus(approvalState(record.state, record.expires, rt.now(), record.yes), record.code, false, false, { did: record.did, started: record.started !== 0 })
  if (row.outcome === 'done' && (row.standing_approval || row.decision === 'autonomous')) return ranUnasked(row, record.surface && kindWords(rt, record.surface))
  return row.outcome === 'done' && record.did ? approvedDid(record.did) : activityOutcome(row)
}

// Only a waiting request supplies its target name, even before cleanup or on a store from an earlier door.
const told = `a.row,p.state,json_extract(p.saved,'$.expires_at') AS expires,json_extract(p.approvals,'$[#-1].at') AS yes,json_extract(p.result,'$.code') AS code,json_extract(p.result,'$.did') AS did,
        json_type(p.result,'$.fields.uncertain')='true' AS uncertain,json_type(p.result,'$.fields.started')<>'false' AS started,
        json_extract(p.result,'$.execution_id') IS NULL AS unran,coalesce(json_extract(p.saved,'$.declined.at'),json_extract(p.approvals,'$[#-1].at')) AS answered,
        coalesce(json_extract(v.saved,'$.summary.target.name'),
          CASE WHEN p.state='pending' AND json_extract(p.saved,'$.expires_at')>? THEN json_extract(p.saved,'$.summary.target.name') END,
          json_extract(p.result,'$.resources[0].name'),json_extract(c.outcome,'$.resources[0].name')) AS item,${lastingKind('a')}`
const records = `LEFT JOIN agent_door_approvals p ON p.id=json_extract(a.row,'$.approval.id')
        LEFT JOIN agent_door_reviews v ON v.id=json_extract(a.row,'$.review.id')
        LEFT JOIN agent_door_calls c ON c.agent=a.agent AND c.key=json_extract(a.row,'$.idempotency_key')
          AND c.decision_id=coalesce(json_extract(a.row,'$.replay_of'),a.id)`

/** The agents' latest work, and their own reading apart from it with one entry for each kind of read, agent and outcome. */
export async function recentActivity(rt: Runtime): Promise<{ work: Array<Work & Asked>; reading: Reading[] }> {
  const { db } = rt.options, reads = JSON.stringify(rt.tools.filter(tool => tool.readOnly).map(tool => tool.name))
  const [work, read] = await Promise.all([
    db.prepare(`SELECT ${told}
      FROM (${recent}) a ${records}
      WHERE NOT (${reading}) AND NOT ${ranApart} ORDER BY a.sequence DESC LIMIT 20`).bind(new Date(rt.now()).toISOString(), reads).all<Work & Asked>(),
    // SQLite takes the other columns from the row that holds max(sequence).
    db.prepare(`SELECT a.row,count(*) AS count,max(a.sequence) AS latest FROM (${recent}) a WHERE ${reading}
      GROUP BY a.agent,json_extract(a.row,'$.tool'),json_extract(a.row,'$.code'),json_extract(a.row,'$.outcome') ORDER BY latest DESC LIMIT 20`).bind(reads).all<Reading>(),
  ])
  return { work: work.results, reading: read.results }
}

/** Every call before `before`, the newest first, the agents' own reading among them. */
export async function everyCall(rt: Runtime, before: number, limit: number): Promise<Array<Work & Asked & { sequence: number }>> {
  return (await rt.options.db.prepare(`SELECT a.sequence,${told}
    FROM (SELECT * FROM agent_door_audit WHERE sequence<? ORDER BY sequence DESC LIMIT ?) a ${records} ORDER BY a.sequence DESC`)
    .bind(new Date(rt.now()).toISOString(), before, limit).all<Work & Asked & { sequence: number }>()).results
}
