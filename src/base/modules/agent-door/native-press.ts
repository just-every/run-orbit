import { together } from './approval-offer.ts'
import { answerApproval, approvalState, type ApprovalMark, type ApprovalRecord, type SavedApproval } from './approvals.ts'
import { acquireDecision, releaseDecision } from './counting.ts'
import { error, ToolRefusal } from './errors.ts'
import { digest } from './execution.ts'
import { readNativeApproval } from './native-approval-read.ts'
import { pressResult, sameRequest, verifyPress, type OwnerPress, type PressStatus } from './native-press-wire.ts'
import { matchingRefs } from './people.ts'
import { policyState } from './policy-store.ts'
import { activeStanding, arrival, type Arrival } from './standing.ts'
import type { Runtime } from './types.ts'

/** Consume even a refused answer. No pause, changed record or passing hold can revive the same signature.
 * The nonce is scoped to the one immutable decision it signs. Only digests and expiries stay with that request. */
async function reservePress(rt: Runtime, c: OwnerPress) {
  const key = await digest([c.iss, c.sub, c.jti])
  const used = await rt.options.db.prepare(`UPDATE agent_door_approvals SET saved=json_set(saved,'$.pressUses',
    json_set((SELECT json_group_object(key,value) FROM json_each(saved,'$.pressUses') WHERE value>?),?,?))
    WHERE id=? AND state='pending' AND json_extract(saved,'$.decision_id')=?
      AND json_extract(saved,'$.today.business')=? AND json_extract(saved,'$.today.installation')=?
      AND json_extract(saved,'$.today.actor')=? AND json_extract(saved,'$.today.owner')=?
      AND NOT EXISTS(SELECT 1 FROM json_each(saved,'$.pressUses') WHERE key=?)`)
    .bind(rt.now() / 1000, '$.' + key, c.exp, c.approval, c.decision, c.business, c.sub, c.manager, c.owner, key).run()
  return used.meta.changes === 1
}

/** The stored outcome, including a concurrent local answer, is authoritative. A counted vote is not success. */
function outcome(rt: Runtime, row: ApprovalRecord, saved: SavedApproval, won: boolean): PressStatus {
  const result = row.result && JSON.parse(row.result)
  switch (approvalState(row.state, saved.expires_at, rt.now(), (JSON.parse(row.approvals) as ApprovalMark[]).at(-1)?.at)) {
    case 'executed': return result?.outcome === 'done' ? won ? 'executed' : 'already_executed' : 'uncertain'
    case 'rejected': return won ? 'rejected' : 'already_rejected'
    case 'expired': return 'expired'
    case 'executing': return 'executing'
    case 'pending': return 'changed'
    case 'refused': return saved.withdrawn ? 'withdrawn' : result?.code === 'approval_expired' ? 'expired' : 'failed'
    default: return 'uncertain'
  }
}

async function actual(rt: Runtime, c: OwnerPress, won = false) {
  const row = await rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(c.approval).first<ApprovalRecord>()
  const saved: SavedApproval | null = row && JSON.parse(row.saved)
  if (!row || !saved || saved.decision_id !== c.decision) return pressResult(c, 'uncertain')
  const grant = saved.standing && await activeStanding(rt, await policyState(rt), saved.standing.surface)
  return pressResult(c, outcome(rt, row, saved, won), !!grant && grant.granted_by_approval === row.id)
}

async function answer(rt: Runtime, c: OwnerPress & { kid: string }, lease: string, unused: boolean, said: Arrival) {
  if (rt.now() >= c.exp * 1000) return pressResult(c, 'expired')
  const read = await readNativeApproval(rt, c, { signed: c, owned: true, follows: true, describes: true })
  if (!read) return pressResult(c, 'blocked')
  const { answer, person, row, saved, offer, deadline } = read
  if (!sameRequest(c, answer)) return pressResult(c, 'changed')
  if (row.state !== 'pending' || answer.state === 'expired') return actual(rt, c)
  if (!unused) return pressResult(c, 'blocked')
  if (!offer || offer.press.version !== c.version || answer.standing !== c.standing || c.exp * 1000 > deadline) return pressResult(c, 'changed')
  const refs = await matchingRefs(rt, person, saved.principal.person.id, saved.approvers)
  if (refs.length !== 1 || refs.length !== saved.approvers.length) return pressResult(c, 'blocked')
  const guard = together(offer.guard, { sql: `EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND decision_lock=?
    AND min(decision_until,?)>max(?,unixepoch('subsec')*1000))`, bindings: [lease, c.exp * 1000, rt.now()] })
  const decided = await answerApproval(rt, row, saved, person, refs, {
    action: c.answer === 'no' ? 'reject' : 'approve', yes: c.answer === 'yes' && c.standing ? 'standing' : 'once',
    reason: c.note, said, confirmed: { ...offer, lease, guard },
  })
  return actual(rt, c, !!decided)
}

export async function relayNativePress(rt: Runtime, request: Request) {
  const c = await verifyPress(rt, request, 'press')
  if (!c) return error('native_approval_press_unauthenticated', 401)
  const lease = crypto.randomUUID()
  try {
    const said = await arrival(rt, c.approval), unused = await reservePress(rt, c)
    if (!await acquireDecision(rt, lease)) return pressResult(c, 'blocked')
    // The same lease serializes the re-read, the mark and admission. startExecution releases it before tool code runs.
    try { return await answer(rt, c, lease, unused, said) }
    finally { await releaseDecision(rt, lease) }
  } catch (cause) { return pressResult(c, cause instanceof ToolRefusal ? 'blocked' : 'uncertain') }
}
