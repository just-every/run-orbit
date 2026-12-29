import type { ApprovalMark, ApprovalRecord, SavedApproval } from './approvals.ts'
import { decidedEvent, endRun, runRow } from './approval-execution.ts'
import { audit, outcomeRow, type AuditRow, type Evidence } from './audit.ts'
import { appendEvents } from './events.ts'
import { completed, context, type Effect } from './execution.ts'
import { dropFinishedPayloads, erasedPayload } from './held-payload.ts'
import { preparedBy } from './people.ts'
import { policyState } from './policy-store.ts'
import { savedPrincipal } from './principal.ts'
import { savedTool } from './resource-tool.ts'
import { retire } from './retired-refs.ts'
import { businessHold } from './saved-authority.ts'
import { activeStanding, dropGrant, type Returned } from './standing.ts'
import type { CallResult, Recorded, Runtime, ToolDefinition } from './types.ts'

const QUIET_MS = 60_000

/** Since when a run that a yes began has not reported back, once that is a minute. Silence alone says nothing about what it did. */
export const quietSince = (state: string, yes: string | null | undefined, now: number) =>
  state === 'executing' && yes && now - Date.parse(yes) >= QUIET_MS ? yes : undefined

type Run = { row: AuditRow; evidence: Evidence }
const reread = async (rt: Runtime, id: string) => (await rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(id).first<ApprovalRecord>())!

/** Look again at a yes whose run ended without an answer. Nothing runs here, and silence decides nothing. The request
 * - waits for the person again where no run ever began: the mark of the yes names the audit row a run has to write first, and
 *   it can only write that while it still holds the request (approval-execution.ts). A read, which changes nothing, does too;
 * - ends as done, or waits again, where the tool's own record says so (`reconcile`);
 * - and otherwise stays closed as it is, whoever asks and however often. The mark of an older door names no run.
 * An erasure can empty the tool's record too, and it marks a request only by the words that one still holds. So an empty record proves
 * nothing once those are gone, except to the run that has just ended (`ended`). */
export async function settled(rt: Runtime, row: ApprovalRecord, ended = false): Promise<ApprovalRecord> {
  const { db } = rt.options, marks: ApprovalMark[] = JSON.parse(row.approvals), last = marks.at(-1), quiet = quietSince(row.state, last?.at, rt.now())
  if (!last?.run || !quiet && row.state !== 'uncertain') return row
  const saved: SavedApproval & { tombstone?: object } = JSON.parse(row.saved)
  if (saved.tombstone) return row
  const tool = savedTool(rt, saved.tool, saved.args ?? {})
  if (!quiet && !tool?.reconcile) return row
  const stored = await db.prepare('SELECT row,evidence FROM agent_door_audit WHERE id=?').bind(last.run).first<{ row: string; evidence: string }>()
  if (!stored) {
    if (quiet) await undecided(rt, row, saved, marks, last, 'The app was interrupted before this started.')
    return quiet ? reread(rt, row.id) : row
  }
  const run: Run = { row: JSON.parse(stored.row), evidence: JSON.parse(stored.evidence) }
  if (run.row.tombstone) return row
  if (quiet && tool?.readOnly) {
    await undecided(rt, row, saved, marks, last, 'The app was interrupted while it read this, and changed nothing.', run)
    return reread(rt, row.id)
  }
  if (saved.withdrawn === 'subject_erased') {
    // The tool's record can be empty for the erasure alone, so the outcome stays unknown. What the request carried goes now.
    if (saved.args) await db.prepare(`UPDATE agent_door_approvals SET saved=${erasedPayload} WHERE id=? AND state='executing' AND version=?`).bind(row.id, row.version).run()
    return saved.args ? reread(rt, row.id) : row
  }
  if (!tool?.reconcile) return row
  let found = await recorded(rt, tool, saved, marks)
  if (found.what === 'nothing') {
    if (!ended && !saved.args) return row
    if (quiet) {
      // The run can still be alive, and only a Business request asks at each write whether the run still holds it.
      if (!businessHold(saved)) return row
      const held = await db.prepare(`UPDATE agent_door_approvals SET version=version+1 WHERE id=? AND state='executing' AND version=? AND json_extract(saved,'$.nativeCommitted') IS NULL`).bind(row.id, row.version).run()
      if (!held.meta.changes) return reread(rt, row.id)
      // From here on that run writes nothing more. What it wrote until now, a second look finds.
      row = { ...row, version: row.version + 1 }
      found = await recorded(rt, tool, saved, marks)
    }
    if (found.what === 'nothing') await undecided(rt, row, saved, marks, last, 'The app was interrupted. Its own record shows that nothing was done.', run, "AND json_extract(saved,'$.withdrawn') IS NOT 'subject_erased'")
  }
  if (found.what && found.what !== 'nothing') await finished(rt, row, saved, marks, last, run, tool, found.what, found.effects)
  return reread(rt, row.id)
}

/** What the tool's own record says. An error is no knowledge. */
async function recorded(rt: Runtime, tool: ToolDefinition, saved: SavedApproval, marks: ApprovalMark[]): Promise<{ what: Recorded; effects: Effect[] }> {
  const principal = savedPrincipal({ ...saved.principal, operationId: saved.principal.operationId ?? saved.decision_id, idempotencyKey: saved.key }, saved.door), effects: Effect[] = []
  const approvers = [...new Map(marks.map(({ person, name }) => [person, { id: person, name }])).values()]
  try { return { what: await tool.reconcile!(context(rt, principal, saved.door, effects, approvers)), effects } } catch { return { what: null, effects } }
}

/** The tool has the outcome: the request ends as its run would have ended it. */
async function finished(rt: Runtime, row: ApprovalRecord, saved: SavedApproval, marks: ApprovalMark[], last: ApprovalMark, { row: audited, evidence }: Run, tool: ToolDefinition, value: Exclude<Recorded, 'nothing' | null>, effects: Effect[]) {
  const by = [...new Set(marks.map(mark => mark.person))], decision = { ...(audited.company_policy ? { company_policy: audited.company_policy } : {}), id: saved.decision_id, disposition: audited.decision, revision: audited.revision,
    classes: audited.rules.map(rule => ({ ...rule, facts: audited.classes.find(item => item.class === rule.class)!.facts })) }
  const result: CallResult | null = completed(tool, { ...saved.result, decision }, value, true)
  if (!result) return
  const lasting = last.yes === 'standing' && saved.standing ? await activeStanding(rt, await policyState(rt), saved.standing.surface) : null
  result.receipt = { id: last.run!, decision_id: saved.decision_id, approval_id: row.id, prepared_by: preparedBy(saved.principal), approved_by: by,
    ...(saved.standing ? { yes: lasting ? 'standing' : 'once', ...(lasting ? { standing_approval: lasting.id } : {}) } : {}) }
  result.execution_id = last.run
  // Two looks at once end it once.
  if (!await endRun(rt, row.id, row, saved, 'executed', result)) return
  audited.outcome = 'running'; outcomeRow(audited, result); audited.approval = { id: row.id, by }
  await audit(rt, audited, evidence)
  await appendEvents(rt, effects.map(effect => ({ ...effect, actor: { kind: 'agent', ...preparedBy(saved.principal) } })), last.run!)
  await appendEvents(rt, [decidedEvent(rt, row.id, saved, { id: last.person, name: last.name }, 'executed', saved.standing && last.yes)], saved.decision_id)
}

/** Certain that nothing was done: the yes is given back, with whatever it had reserved. Where the request ended meanwhile, by a Stop, an
 * erasure, its deadline or because its words are gone, it closes with that reason instead (trigger agent_door_approval_withdrawn). */
async function undecided(rt: Runtime, row: ApprovalRecord, saved: SavedApproval, marks: ApprovalMark[], last: ApprovalMark, message: string, run?: Run, unless = '') {
  const { db } = rt.options, at = new Date(rt.now()).toISOString()
  const returned: Returned = { code: 'approval_interrupted', message, again_from: at, at: last.at, name: last.name }
  const [before, why] = await Promise.all([retire(db, marks.filter(mark => mark.run !== last.run)), retire(db, returned)])
  const waits = "json_extract(saved,'$.withdrawn') IS NULL AND json_type(saved,'$.args') IS NOT NULL AND json_extract(saved,'$.expires_at')>?"
  const free = "EXISTS(SELECT 1 FROM agent_door_approvals WHERE id=? AND state IN ('pending','refused'))"
  const [changed] = await db.batch([
    db.prepare(`UPDATE agent_door_approvals SET state='pending',result=NULL,version=version+1,approvals=CASE WHEN ${waits} THEN ${before.sql} ELSE approvals END,
      saved=CASE WHEN ${waits} THEN json_set(saved,'$.returned',json(${why.sql}))
        ELSE json_set(saved,'$.result.fields',json(?),'$.withdrawn',coalesce(json_extract(saved,'$.withdrawn'),'approval_interrupted')) END
      WHERE id=? AND state=? AND version=? AND json_extract(saved,'$.nativeCommitted') IS NULL AND json_extract(saved,'$.tombstone') IS NULL
        ${run ? unless : 'AND NOT EXISTS(SELECT 1 FROM agent_door_audit WHERE id=?)'}`)
      .bind(at, before.value, at, why.value, JSON.stringify(run ? {} : { started: false }), row.id, row.state, row.version, ...(run ? [] : [last.run!])),
    db.prepare(`DELETE FROM agent_door_usage WHERE decision_id=? AND ${free}`).bind(last.run!, row.id),
    dropGrant(rt, row.id),
    // An erasure that came while it ran could not clear it then.
    db.prepare(`UPDATE agent_door_approvals SET saved=${erasedPayload} WHERE id=? AND state='refused' AND json_extract(saved,'$.withdrawn')='subject_erased'`).bind(row.id),
  ])
  if (!changed!.meta.changes) return
  const audited = run?.row ?? runRow(rt, saved, last.run!), now = await reread(rt, row.id)
  audited.outcome = 'refused'; outcomeRow(audited, { outcome: 'refused', code: 'approval_interrupted', decision: null })
  audited.approval = { id: row.id, by: [last.person] }
  await audit(rt, audited, run?.evidence)
  await dropFinishedPayloads(rt)
  await appendEvents(rt, [decidedEvent(rt, row.id, saved, { id: last.person, name: last.name }, now.state, saved.standing && last.yes, 'approval_interrupted')], saved.decision_id)
}

/** The same for what a list shows with an unknown outcome. True when the list has to be read again. */
export async function settleListed(rt: Runtime, items: readonly { id: string; state: string }[]): Promise<boolean> {
  const unknown = items.filter(item => item.state === 'uncertain').slice(0, 20)
  if (!unknown.length) return false
  const { results } = await rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(unknown.map(item => item.id))).all<ApprovalRecord>()
  let moved = false
  for (const row of results) if ((await settled(rt, row)).state !== row.state) moved = true
  return moved
}
