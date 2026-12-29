import type { approvalView, SavedApproval } from './approvals.ts'
import { appendEvents } from './events.ts'
import { classify, context, livePrincipal, summary } from './execution.ts'
import { dropFinishedPayloads, expireWaiting } from './held-payload.ts'
import { preparedBy } from './people.ts'
import { policyRefusal, policyState, setupUrl } from './policy-store.ts'
import { savedPrincipal } from './principal.ts'
import { sinceAsked, sinceShown } from './request-reads.ts'
import { savedTool } from './resource-tool.ts'
import { retire } from './retired-refs.ts'
import { weigh } from './standing.ts'
import { overtaken } from './waiting.ts'
import type { CallResult, ClassAndFacts, Runtime } from './types.ts'

type Waiting = { id: string; saved: string; version: number }

/** Whether the owner stopped this agent. Stopping an own key stops the one agent that has it. */
export const agentStopped = async (rt: Runtime, agent: string) => !!await rt.options.db.prepare('SELECT 1 FROM agent_door_agents WHERE id=? AND revoked=1').bind(agent).first()

/** One batch. An unanswered request at its deadline has already expired. Of the rest, the withdrawal trigger
 * closes only waiting requests. A run in progress keeps its own outcome and cannot go back to waiting. */
export function endStopped(rt: Runtime, agent: string) {
  const { db } = rt.options
  return [
    ...expireWaiting(db, new Date(rt.now()).toISOString(), { stopped: agent }),
    db.prepare(`UPDATE agent_door_approvals SET saved=json_set(saved,'$.withdrawn','agent_revoked')
      WHERE state IN ('pending','executing') AND result IS NULL AND json_extract(saved,'$.principal.agent.id')=?1
        AND json_extract(saved,'$.withdrawn') IS NULL AND json_extract(saved,'$.nativeCommitted') IS NULL
        AND json_extract(saved,'$.tombstone') IS NULL AND EXISTS(SELECT 1 FROM agent_door_agents WHERE id=?1 AND revoked=1)
      RETURNING state`).bind(agent),
  ]
}

/** Repair requests left by an older door using the same transaction as Stop. */
export async function closeStopped(rt: Runtime, agent: string) {
  const results = await rt.options.db.batch(endStopped(rt, agent))
  return results.some(result => result.meta.changes)
}

/** Whether a request needs an editor's yes and the last editor left. One who is invited can still answer it. */
const editorsGone = async (rt: Runtime, approvers: readonly string[]) => approvers.includes('role:editor') && await rt.options.people.holds?.('editor') === false

/** Why a yes could no longer carry this request out, judged as the yes itself judges it (approval-execution.ts). Null: it still can,
 * or nothing can be said now, and it keeps waiting. A first send of a kind also depends on the owner, so only its records are compared.
 * `classes` holds today's facts, where they are what ended it. */
async function whyLapsed(rt: Runtime, saved: SavedApproval): Promise<{ code: 'no_approver' | 'revision_conflict' | 'approval_evidence_changed' | 'policy_blocked' | 'company_policy_denied'; fields: Record<string, unknown>; classes?: ClassAndFacts[] } | null> {
  const args = saved.args, tool = args && savedTool(rt, saved.tool, args)
  const principal = await livePrincipal(rt, savedPrincipal({ ...saved.principal, operationId: saved.principal.operationId ?? saved.decision_id, idempotencyKey: saved.key }, saved.door))
  if (!args || !tool || !principal) return null
  try {
    if (await editorsGone(rt, saved.approvers)) return { code: 'no_approver', fields: {} }
    const ctx = context(rt, principal, saved.door, []), { lapsed } = await sinceAsked(tool, saved, args, ctx)
    if (lapsed) return { code: 'revision_conflict', fields: lapsed }
    if (saved.standing) return null
    const classes = await classify(tool, args, ctx), shown = { ...await summary(tool, args, ctx), ...(saved.evidence.company_policy ? { company_policy: saved.evidence.company_policy } : {}) }
    const { moved, ended } = await sinceShown(saved, shown, classes)
    if (ended) return { code: 'approval_evidence_changed', fields: ended, ...(moved.length ? { classes } : {}) }
    if (!moved.length) return null
    // Policy may block it on today's facts, whoever says yes and however little of a day's limit is used.
    const state = await policyState(rt)
    if (policyRefusal(rt, state, tool.classes)) return null
    const { company, unspent } = await weigh(rt, saved, state, principal, classes, saved.summary.nativeTarget ?? null, ctx), changed = { changed: moved }
    if (company?.decision === 'deny') return { code: 'company_policy_denied', fields: { rule: company.rule, revision: company.revision, ...changed }, classes }
    return unspent.result === 'blocked' ? { code: 'policy_blocked', fields: { class: unspent.deciding!.class, rule: unspent.deciding!.rule, revision: state.revision, setup_url: setupUrl(rt, state), ...changed }, classes } : null
  } catch {
    // The tool cannot say now. Reading a request, or asking for something else, does not depend on that: the yes itself will find out.
    return null
  }
}

/** Close a waiting request that a yes could no longer carry out, so that the owner and the agent both read why. A decision made at the
 * same moment wins. The answer is what the request ended with, or null while it still waits or is being decided. */
export async function closeLapsed(rt: Runtime, row: Waiting): Promise<CallResult | null> {
  const saved: SavedApproval = JSON.parse(row.saved), why = await whyLapsed(rt, saved)
  return why && closeWaiting(rt, row, saved, why)
}
interface Why { code: string; fields: Record<string, unknown>; classes?: ClassAndFacts[] }
/** Close this version of a waiting request before anybody answered it. */
export async function closeWaiting(rt: Runtime, row: Waiting, saved: SavedApproval, why: Why): Promise<CallResult | null> {
  const { db, origin } = rt.options
  // The trigger agent_door_approval_withdrawn ends the request and the saved call with this code and these fields.
  const fields = await retire(db, why.fields), classes = why.classes && await retire(db, why.classes)
  const closed = await db.prepare(`UPDATE agent_door_approvals SET saved=json_set(saved,'$.result.fields',json(${fields.sql}),${classes ? `'$.classes_now',json(${classes.sql}),` : ''}'$.withdrawn',?)
    WHERE id=? AND version=? AND state='pending' AND json_extract(saved,'$.expires_at')>?`)
    .bind(fields.value, ...(classes ? [classes.value] : []), why.code, row.id, row.version, new Date(rt.now()).toISOString()).run()
  const ended = await db.prepare("SELECT result FROM agent_door_approvals WHERE id=? AND version=? AND state='refused' AND json_extract(saved,'$.withdrawn')=?")
    .bind(row.id, row.version + 1, why.code).first<string>('result')
  if (!ended) return null
  // The same request read twice at once closes once, and is told once.
  if (!closed.meta.changes) return JSON.parse(ended)
  await dropFinishedPayloads(rt)
  await appendEvents(rt, [{ type: 'approval.decided', uri: `${origin}/agents/approvals/${row.id}`, actor: { kind: 'agent', ...preparedBy(saved.principal) },
    data: { decision_id: saved.decision_id, classes: saved.classes, decision: 'approval', state: 'refused', code: why.code } }], saved.decision_id)
  return JSON.parse(ended)
}

/** Takes off a list what no yes can carry out: requests of an agent that was stopped, which an older door left waiting, and those whose
 * item a later request has changed since, and those that only an editor could answer where none is left. Each closes with its reason. True when the list has to be read again. */
export async function closeDead(rt: Runtime, items: readonly ReturnType<typeof approvalView>[]): Promise<boolean> {
  const { db } = rt.options, pending = items.filter(item => item.state === 'pending')
  const waiting = items.filter(item => item.state === 'pending' || item.state === 'expired' && !item.code)
  if (!waiting.length) return false
  const { results: stopped } = await db.prepare(`SELECT DISTINCT g.id FROM agent_door_agents g JOIN agent_door_approvals p ON p.id IN (SELECT value FROM json_each(?))
    AND g.id=json_extract(p.saved,'$.principal.agent.id') WHERE g.revoked=1 AND p.state='pending'`).bind(JSON.stringify(waiting.map(item => item.id))).all<{ id: string }>()
  let closed = 0
  for (const { id } of stopped) if (await closeStopped(rt, id)) closed++
  if (closed) await dropFinishedPayloads(rt)
  const passed = [...overtaken(items)].filter(([, later]) => later.state === 'executed').map(([id]) => id).slice(0, 20)
  const editors = pending.filter(item => item.approvers.includes('role:editor'))
  if (editors.length && await editorsGone(rt, ['role:editor'])) passed.push(...editors.slice(0, 20).map(({ id }) => id))
  const { results } = passed.length ? await db.prepare("SELECT id,saved,version FROM agent_door_approvals WHERE state='pending' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(passed)).all<Waiting>() : { results: [] }
  for (const row of results) if (await closeLapsed(rt, row)) closed++
  return closed > 0
}

/** The agent asks again, or one of its requests ran: its other requests for the same call, or for the same action on the same record,
 * end when they have lapsed. One that a yes can still carry out is left for the owner, who alone knows whether the later one replaces it. */
export async function closeReplaced(rt: Runtime, next: SavedApproval): Promise<void> {
  const { nativeTarget: target } = next.summary, named = 'target' in next.summary ? next.summary.target?.id : undefined
  const { results } = await rt.options.db.prepare(`SELECT id,saved,version FROM agent_door_approvals WHERE state='pending' AND json_extract(saved,'$.tool')=?1
    AND json_extract(saved,'$.principal.agent.id')=?2 AND json_extract(saved,'$.principal.person.id')=?3
    AND (json_extract(saved,'$.args')=json(?4) OR (json_extract(saved,'$.summary.nativeTarget.kind')=?5 AND json_extract(saved,'$.summary.nativeTarget.id')=?6)
      OR (json_type(saved,'$.summary.nativeTarget') IS NULL AND json_extract(saved,'$.summary.target.id')=?7)) ORDER BY rowid DESC LIMIT 20`)
    .bind(next.tool, next.principal.agent.id, next.principal.person.id, JSON.stringify(next.args), target?.kind ?? null, target?.id ?? null, target ? null : named ?? null).all<Waiting>()
  for (const row of results) await closeLapsed(rt, row)
}
