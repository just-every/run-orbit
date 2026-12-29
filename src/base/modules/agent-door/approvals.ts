import { authorityGuard, businessHold, unbound } from './saved-authority.ts'
import { businessRunning } from './business-state.ts'
import { unproven } from './person-proof.ts'
import type { BusinessAuthority } from './credentials.ts'
import { retire } from './retired-refs.ts'
import { erasedResult } from './erasure.ts'
import type { Evidence } from './audit.ts'
import { recoverAudit } from './audit.ts'
import type { ClassAndFacts, CallResult, Person, PolicyState, Principal, Runtime, ToolContext, ApprovalDisplaySummary } from './types.ts'
import { appendEvents } from './events.ts'
import { BodyTooLarge, REQUEST_BYTES, boundedText } from './body.ts'
import { error, json, tooLateSince } from './errors.ts'
import { matchingRefs, preparedBy, businessRole } from './people.ts'
import { queueResponse, queueWindow } from './queue.ts'
import type { Confirmation } from './approval-offer.ts'
import { decidedEvent, executeApproval } from './approval-execution.ts'
import { dropFinishedPayloads, keptSummary, payloadDropped } from './held-payload.ts'
import { quietSince, settled, settleListed } from './interrupted.ts'
import { agentStopped, closeDead, closeLapsed, closeReplaced, closeStopped } from './lapsed-requests.ts'
import { canonical } from './policy/document.ts'
import { policyRefusal, policyState } from './policy-store.ts'
import { addressees } from './page-words.ts'
import { savedTool } from './resource-tool.ts'
import { itemName } from './item-names.ts'
import { waitingNotice } from './request-reads.ts'
import { BUSINESS_REQUEST_TOOL, businessRequest, carried, type BusinessRequest } from './business-today.ts'
import { arrival, EFFECT_CHANGED, isYes, kindWords, ownerId, yesEffect, type Arrival, type Returned, type StandingKind, type Yes } from './standing.ts'

export interface SavedApproval {
  businessAuthority?: BusinessAuthority
  /** Set only by the migration that added original-grant bindings. */
  carried?: number
  withdrawn?: string
  nativeCommitted?: number
  decision_id: string; revision: number | null; tool: string; /** Gone once the call can no longer run (held-payload.ts). */ args?: Record<string, unknown>; digest: string; key: string | null; claimKey?: string | null
  classes: ClassAndFacts[]; principal: Principal; approvers: string[]; expires_at: string; door: ToolContext['door']; evidence: Evidence
  /** Today's facts, where they ended a request before anybody answered it. */ classes_now?: ClassAndFacts[]
  result: CallResult; expected_revision?: string | number; /** A digest of each record the request rests on, by the tool's name for it (request-reads.ts). Gone with `args`. */ reads?: Record<string, string>; summary: ApprovalDisplaySummary; summary_sha256: string
  declined?: Declined
  /** Set while it waits again after a yes that carried nothing out. */
  returned?: Returned
  /** Set when the door held the first of a kind the tool declared, and not when company policy asked. */
  standing?: StandingKind
  /** Set when the Business can show it to its owner, who alone answers it. Kept after the answer: ids and digests only. */
  today?: BusinessRequest & { grant_expires: number }
}
/** Who declined, and why when they said so. The reason is that person's text: the agent that asked reads it with the refusal. */
export interface Declined { person: string; name: string; at: string; reason?: string }
export const DECLINE_REASON_LENGTH = 1000
export interface ApprovalRecord { id: string; state: string; saved: string; approvals: string; result: string | null; version: number }
/** `yes` is kept for a first send: whether it was for that one only, or lasting. A lasting one also keeps the version of the giver's
 * access: it stands while that is unchanged. `run` names the audit row the run that this yes began writes before it does anything. */
export interface ApprovalMark { ref: string; person: string; name: string; at: string; yes?: Yes; access?: string; run?: string }
export async function openApproval(rt: Runtime, saved: SavedApproval, state: PolicyState): Promise<CallResult> {
  const binding = saved.businessAuthority
  const erased = await rt.options.db.prepare("SELECT json_extract(row,'$.tombstone') AS tombstone FROM agent_door_audit WHERE id=?").bind(saved.decision_id).first<{ tombstone: string | null }>()
  if (erased?.tombstone) return erasedResult(JSON.parse(erased.tombstone))
  await closeReplaced(rt, saved)
  await dropFinishedPayloads(rt)
  const id = crypto.randomUUID(), requestState = crypto.randomUUID()
  const approval = { id, url: `${rt.options.origin}/agents/approvals/${id}`, expires_at: saved.expires_at }
  const today = await businessRequest(rt, id, saved, state)
  if (today) saved.today = { ...today, grant_expires: binding!.exp }
  saved.result = { ...saved.result, outcome: 'pending', approval, requestState, ...(today ? { business_request: { tool: BUSINESS_REQUEST_TOOL, arguments: carried(today) } } : {}) }
  const stored = await retire(rt.options.db, saved)
  // Only asking needs a live bearer. From here on the request has its own deadline.
  const guard = binding ? authorityGuard(rt, saved, state.seq, saved.revision, binding.exp * 1000) : { sql: '1', bindings: [] }
  const inserted = await rt.options.db.prepare(`INSERT INTO agent_door_approvals(id,state,saved) SELECT ?,?,${stored.sql}
    WHERE NOT EXISTS(SELECT 1 FROM agent_door_audit WHERE id=? AND json_extract(row,'$.tombstone') IS NOT NULL)
      AND ${guard.sql}`).bind(id, 'pending', stored.value, saved.decision_id, ...guard.bindings).run()
  if (!inserted.meta.changes) return { outcome: 'refused', decision: saved.result.decision, code: 'approval_authority_lost' }
  return saved.result
}
/** The request that this decision left waiting, if it was written. */
export async function requestFor(rt: Runtime, decision: string): Promise<CallResult | null> {
  const saved = await rt.options.db.prepare("SELECT saved FROM agent_door_approvals WHERE state='pending' AND json_extract(saved,'$.decision_id')=?").bind(decision).first<string>('saved')
  return saved ? (JSON.parse(saved) as SavedApproval).result : null
}
/** `yes` is when the last person said yes. A run that has not reported back is no longer called running (interrupted.ts). */
export function approvalState(state: string, expires: string, now: number, yes?: string | null) {
  if (quietSince(state, yes, now)) return 'uncertain'
  if (now < Date.parse(expires)) return state
  return state === 'pending' ? 'expired' : state === 'executing' ? 'uncertain' : state
}
const lastYes = (row: Pick<ApprovalRecord, 'approvals'>) => (JSON.parse(row.approvals) as ApprovalMark[]).at(-1)?.at
/** What is known of an outcome the door cannot confirm: its guarded write is in this store, or since when the run has said nothing, and
 * whether the tool looks in its own record each time somebody asks. */
export function unconfirmed(rt: Runtime, row: ApprovalRecord, saved: SavedApproval) {
  const last = (JSON.parse(row.approvals) as ApprovalMark[]).at(-1), since = quietSince(row.state, last?.at, rt.now())
  return { ...(saved.nativeCommitted ? { saved: true } : {}), ...(since ? { since } : {}),
    ...(last?.run && saved.withdrawn !== 'subject_erased' && rt.tools.find(tool => tool.name === saved.tool)?.reconcile ? { checks: true } : {}) }
}
/** Expiry and a concurrent answer compete for the same pending row. Report the winner. */
async function expireRequest(rt: Runtime, id: string) {
  await dropFinishedPayloads(rt, id)
  return (await rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(id).first<ApprovalRecord>())!
}
export async function approvalReplay(rt: Runtime, result: CallResult): Promise<CallResult> {
  if (!result.approval) return result
  const found = await rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(result.approval.id).first<ApprovalRecord>()
  if (!found) return { ...result, outcome: 'refused', code: 'approval_expired' }
  let row = await settled(rt, found), saved: SavedApproval = JSON.parse(row.saved)
  const elapsed = rt.now() >= Date.parse(saved.expires_at)
  if (row.state === 'pending' && !row.result && elapsed && !unbound(saved) || row.state === 'expired' && saved.args) {
    row = await expireRequest(rt, row.id)
    saved = JSON.parse(row.saved)
  }
  if (row.result) {
    const completed: CallResult = JSON.parse(row.result)
    if (row.state === 'expired' && completed.code === 'approval_expired') return { ...completed, ...outOfTime(rt, saved, result.approval.url) }
    if (completed.execution_id) await recoverAudit(rt, completed.execution_id, completed)
    return completed.code === 'approval_uncertain' ? { ...completed, fields: { ...completed.fields, ...unconfirmed(rt, row, saved) } } : completed
  }
  if (row.state === 'executing' || row.state === 'uncertain' || row.state === 'executed') {
    const state = approvalState(row.state, saved.expires_at, rt.now(), lastYes(row))
    return { ...result, outcome: 'refused', ...(state === 'executing' ? { code: 'approval_executing' } : { code: 'approval_uncertain', fields: unconfirmed(rt, row, saved) }) }
  }
  if (row.state === 'pending' && unbound(saved)) return { ...result, outcome: 'refused', code: 'approval_unbound' }
  if (row.state === 'rejected') return { ...result, outcome: 'refused', code: 'approval_rejected',
    ...(saved.declined?.reason ? { fields: { reason: saved.declined.reason } } : {}) }
  if (row.state === 'expired' || elapsed) {
    return { ...result, outcome: 'refused', code: 'approval_expired', ...outOfTime(rt, saved, result.approval.url) }
  }
  const lapsed = await closeLapsed(rt, row)
  if (lapsed) return lapsed
  if (!saved.returned) return result
  const { name: _name, untrusted, ...returned } = saved.returned
  return { ...result, ...(untrusted ? { untrusted } : {}), approval: { ...result.approval, returned } }
}
/** Why a request that ran out of time did nothing, where a person can see it and how to ask anew. A request closed
 * before its deadline ended for another reason, and a seed's own words for the code stand. */
function outOfTime(rt: Runtime, saved: SavedApproval, url: string): Pick<CallResult, 'message' | 'fields'> {
  if (rt.now() < Date.parse(saved.expires_at)) return {}
  const fields = { url, expires_at: saved.expires_at }
  if (rt.options.answers && Object.hasOwn(rt.options.answers, 'approval_expired')) return { fields }
  return { message: `This request lapsed: the approval it needed did not come by ${saved.expires_at}. Nothing ran.`,
    fields: { ...fields, next: `If it is still wanted, ${saved.key === null ? 'make the same call without requestState' : 'read the current record and make the same call with a new idempotency_key'}: that asks for approval again. Tell the person you work for that the earlier request at ${url} lapsed.` } }
}
/** A web address a person can open. Record URIs are for agents. */
const opens = (rt: Runtime, uri: string) => /^https:\/\//i.test(uri) || uri.startsWith(rt.options.origin + '/')
/** Results the tool named by such an address. */
function resultLinks(rt: Runtime, result: string | null): Array<{ url: string; name: string }> {
  const resources = result ? (JSON.parse(result) as CallResult).resources ?? [] : []
  return resources.filter(({ uri }) => opens(rt, uri)).map(({ uri, name }) => ({ url: uri, name }))
}
/** The facts a finished request was decided on, where they are not those it was asked on. */
function factsNow(saved: SavedApproval, result: CallResult | null): { classes_now?: ClassAndFacts[] } {
  const now = saved.classes_now ?? result?.decision?.classes.map(({ class: cls, facts }) => ({ class: cls, facts }) as ClassAndFacts), was = new Map(saved.classes.map(item => [item.class, canonical(item.facts)]))
  return now?.length && (now.length !== was.size || now.some(item => was.get(item.class) !== canonical(item.facts))) ? { classes_now: now } : {}
}
export function approvalView(rt: Runtime, row: ApprovalRecord) {
  const saved: SavedApproval = JSON.parse(row.saved)
  if ((saved as SavedApproval & { tombstone?: object }).tombstone) return { id: row.id, decision_id: '', revision: null, state: row.state, code: 'subject_erased',
    summary: {}, summary_sha256: '', tool: saved.tool, classes: [] as ClassAndFacts[], approvers: [] as string[], approvals: [],
    expires_at: saved.expires_at, prepared_by: { agent: { id: '', name: '' }, for: { id: '', name: '' }, label: '' }, rules: [] as Array<{ class: string; rule: string | null; do: string }> }
  const legacy = row.state === 'pending' && unbound(saved)
  const result: CallResult | null = row.result ? JSON.parse(row.result) : null, stands = result?.receipt?.standing_approval as string | undefined
  // A yes that nothing followed, because the time for it was over: the tool's own time, or the deadline of the request.
  // A tool said that it may have been sent, and an older door closed the request as refused.
  const unclear = row.state === 'refused' && result?.fields?.uncertain === true
  const state = unclear ? 'uncertain' : approvalState(row.state, saved.expires_at, rt.now(), lastYes(row)), late = row.state === 'refused' && row.approvals !== '[]' && (tooLateSince(result?.fields) ?? (result?.code === 'approval_expired' ? saved.expires_at : undefined))
  // Older records and expired requests awaiting cleanup can still contain the full preview.
  const summary = !legacy && state === 'pending' ? saved.summary : keptSummary(saved.summary)
  return { id: row.id, decision_id: saved.decision_id, revision: saved.revision, state: legacy ? 'refused' : state,
    code: legacy ? 'approval_unbound' : result?.code ?? null, summary, summary_sha256: saved.summary_sha256,
    tool: saved.tool, classes: saved.classes, approvers: saved.approvers, approvals: JSON.parse(row.approvals), expires_at: saved.expires_at,
    ...(row.state === 'executed' && result?.did ? { did: result.did } : {}),
    ...(row.state === 'executed' && result?.planned ? { planned: { at: result.planned.at, ...(result.planned.stop && opens(rt, result.planned.stop) ? { stop: result.planned.stop } : {}) } } : {}),
    ...(late ? { late } : {}), ...(state === 'uncertain' ? { unconfirmed: unconfirmed(rt, row, saved) } : {}),
    ...(result?.outcome === 'refused' && result.message ? { message: result.message } : {}), ...(result?.fields?.started === false ? { started: false } : {}),
    ...(row.state === 'refused' && Array.isArray(result?.fields?.changed) ? { changed: result.fields.changed as string[] } : {}), ...factsNow(saved, result),
    ...(saved.returned && state === 'pending' ? { returned: saved.returned } : {}),
    ...(saved.declined ? { declined: saved.declined } : {}), ...(row.state === 'executed' ? { links: resultLinks(rt, row.result) } : {}),
    ...(saved.standing ? { standing: { surface: saved.standing.surface, words: kindWords(rt, saved.standing.surface) } } : {}), ...(stands ? { standing_approval: stands } : {}),
    prepared_by: preparedBy(saved.principal), rules: saved.result.decision?.classes.map(({ class: cls, rule, do: action }) => ({ class: cls, rule, do: action })) }
}
const rank = (rt: Runtime, person: Person) => ({ owner: 2, editor: 1 })[businessRole(rt.options.people, person) as string] ?? 0
/** Who may answer a request reads it: a first send is the owner's to answer, so the person it names must still be one. The person a request
 * was made for reads it too, while their role here is no smaller than it was then. */
export async function canReadApproval(rt: Runtime, person: Person, saved: SavedApproval): Promise<boolean> {
  if ((saved as any).tombstone) return !!businessRole(rt.options.people, person)
  const sponsor = saved.principal.person
  if (person.id === sponsor.id && rank(rt, person) >= rank(rt, sponsor)) return true
  return (!saved.standing || !!await ownerId(rt, person)) && (await matchingRefs(rt, person, sponsor.id, saved.approvers)).length > 0
}
/** Whether this person still has a decision to give on a request. */
export async function undecidedBy(rt: Runtime, person: Person, item: ReturnType<typeof approvalView>) {
  return (await matchingRefs(rt, person, item.prepared_by.for.id, item.approvers)).some(ref => !(item.approvals as ApprovalMark[]).some(mark => mark.ref === ref))
}
/** Whether this request waits now for an answer of this person's. An unknown, finished or other person's request does not. */
export async function approvalWaits(rt: Runtime, { approval, person }: { approval: string; person: string }): Promise<boolean> {
  const row = await rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(approval).first<ApprovalRecord>()
  const item = row && approvalView(rt, row)
  if (item?.state !== 'pending') return false
  const asked = await rt.options.people.person(person)
  return !!asked?.active && await canReadApproval(rt, asked, JSON.parse(row!.saved)) && await undecidedBy(rt, asked, item)
}
/** `hidden` holds the requests of the same window that this person may not read. Only a page that may say that they exist uses it. */
export async function approvalQueue(rt: Runtime, person: Person, after?: number) {
  const read = async () => {
    const { items: found, next } = await queueWindow(rt, person, 'approvals', after, async (viewer, row: ApprovalRecord) =>
      ({ item: approvalView(rt, row), readable: await canReadApproval(viewer, person, JSON.parse(row.saved)) }))
    return { found, next, items: found.filter(({ readable }) => readable).map(({ item }) => item), hidden: found.filter(({ readable }) => !readable).map(({ item }) => item) }
  }
  const all = (seen: Awaited<ReturnType<typeof read>>) => rank(rt, person) ? seen.found.map(({ item }) => item) : seen.items
  let seen = await read()
  if (await settleListed(rt, all(seen))) seen = await read()
  return await closeDead(rt, all(seen)) ? read() : seen
}
/** SQL for the `saved` column of a declined request: its payload goes, and who declined it and why stays with it. */
async function declined(rt: Runtime, saved: SavedApproval, person: Person, reason = '') {
  const said = reason.trim(), mark: Declined = { person: person.id, name: person.name, at: new Date(rt.now()).toISOString(), ...(said ? { reason: said } : {}) }
  const [dropped, kept] = await Promise.all([payloadDropped(rt.options.db, saved.summary), retire(rt.options.db, mark)])
  return { sql: `json_set(${dropped.sql},'$.declined',json(${kept.sql}))`, values: [dropped.value, kept.value] }
}
/** The answer to a yes whose run was interrupted and carried nothing out: the request waits for the person again. */
function waitsAgain(rt: Runtime, row: ApprovalRecord) {
  const { code, message, again_from } = (JSON.parse(row.saved) as SavedApproval).returned!
  return error(code, 409, { message, again_from, approval: approvalView(rt, row) })
}
/** What a person sent, read once, and how often another answer landed before it. */
interface Sent { revision?: unknown; summary_sha256?: unknown; reason?: unknown; yes?: unknown }
export async function approvalDoor(rt: Runtime, request: Request, person: Person, id?: string, action?: string, sent?: Sent, overtaken = 0, said?: Arrival): Promise<Response> {
  if (!id) return queueResponse(request, 'approvals', after => approvalQueue(rt, person, after))
  const load = () => rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(id).first<ApprovalRecord>()
  if (action === 'approve') said ??= await arrival(rt, id)
  let row = await load()
  if (!row) return error('not_found', 404)
  let saved: SavedApproval = JSON.parse(row.saved)
  if (!await canReadApproval(rt, person, saved)) return error('forbidden', 403)
  const known = row.state
  row = await settled(rt, row)
  saved = JSON.parse(row.saved)
  // This answer was given to a page from before the interruption. The person reads first that nothing ran.
  if (known !== 'pending' && row.state === 'pending' && request.method !== 'GET') return waitsAgain(rt, row)
  // An older door stopped agents and left their requests waiting. Nobody is asked for a yes that can carry nothing out.
  if (row.state === 'pending' && saved.principal && await agentStopped(rt, saved.principal.agent.id)) {
    if (await closeStopped(rt, saved.principal.agent.id)) await dropFinishedPayloads(rt)
    row = (await load())!
    saved = JSON.parse(row.saved)
  }
  // Nobody is shown an Approve that can only be refused.
  if (row.state === 'pending' && request.method === 'GET' && !action && saved.principal && !unbound(saved) && rt.now() < Date.parse(saved.expires_at) && await closeLapsed(rt, row)) {
    row = (await load())!
    saved = JSON.parse(row.saved)
  }
  if ((saved as any).tombstone && request.method !== 'GET') return error('subject_erased', 409)
  if (request.method === 'GET' && !action) {
    const found = approvalView(rt, row), approval = found.state === 'pending' && saved.args ? { ...found, ...await waitingNotice(rt, saved) } : found
    // For the page that says what was saved when somebody left another one while it was saving.
    const read = { ...approval, name: itemName(rt, approval), waits_for_you: approval.state === 'pending' && await undecidedBy(rt, person, approval) }
    // Under a Business that ended, any answer only closes the request.
    if (approval.state === 'pending' && saved.principal && businessHold(saved) && !await businessRunning(rt.options.people)) return json({ approval: { ...read, only_closes: true } })
    if (saved.standing && approval.state === 'pending') return json({ approval: { ...read, ...await yesEffect(rt, saved, await policyState(rt), person) } })
    const ran = approval.state === 'executed' && await rt.options.db.prepare('SELECT at FROM agent_door_audit WHERE id=?').bind(JSON.parse(row.result!).execution_id ?? null).first<string>('at')
    return json({ approval: ran ? { ...read, ran_at: ran } : read })
  }
  if (request.method !== 'POST' || !['approve', 'reject'].includes(action ?? '')) return error('method_not_allowed', 405)
  let body: Sent
  try { body = sent ?? JSON.parse(await boundedText(request, REQUEST_BYTES)) } catch (cause) { return cause instanceof BodyTooLarge ? cause.response : error('invalid_arguments') }
  // Without `yes`, as before it existed, an approval covers this one request.
  const yes = action === 'approve' ? body.yes ?? 'once' : 'once'
  if (!isYes(yes)) return error('invalid_arguments', 400, { field: 'yes', accepts: ['once', 'standing'] })
  if (action === 'reject' && body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > DECLINE_REASON_LENGTH))
    return error('invalid_arguments', 400, { field: 'reason', max_length: DECLINE_REASON_LENGTH })
  if (body.summary_sha256 !== saved.summary_sha256) return error('approval_summary_mismatch', 409)
  if (body.revision !== saved.revision) return error('revision_conflict', 409, { current_revision: saved.revision })
  if (row.state === 'expired' || row.state === 'pending' && (rt.now() >= Date.parse(saved.expires_at) || !saved.args)) {
    // A Stop records expiry in its own transaction. Its bounded cleanup may not have reached this payload.
    if (row.state === 'pending' || saved.args) row = await expireRequest(rt, id)
    return row.state === 'expired' ? error('approval_expired', 409) : json({ approval: approvalView(rt, row) })
  }
  const approvals: ApprovalMark[] = JSON.parse(row.approvals)
  const refs = await matchingRefs(rt, person, saved.principal.person.id, saved.approvers)
  if (!refs.length) return error('forbidden', 403)
  if (row.state !== 'pending') return json({ approval: approvalView(rt, row) })
  // A call whose Business has stopped cannot run any more: any answer closes it. One from a session that only reads
  // never does more than that, even if the Business is running again a moment later.
  const unshown = await unproven(rt, request)
  if (unshown && !(businessHold(saved) && !await businessRunning(rt.options.people))) return unshown
  if (unbound(saved)) {
    // Also close a hold left by an old Worker after the migration ran.
    await rt.options.db.prepare(`UPDATE agent_door_approvals SET saved=json_set(saved,'$.withdrawn','approval_unbound')
      WHERE id=? AND state='pending' AND version=?`).bind(id, row.version).run()
    return json({ approval: approvalView(rt, row) })
  }
  const unsatisfied = refs.filter(ref => !approvals.some(mark => mark.ref === ref))
  if (!unsatisfied.length) return json({ approval: approvalView(rt, row) })
  if (action === 'approve') {
    // A late or missing policy envelope is no decision about this request: keep it waiting for the next one.
    const refusal = policyRefusal(rt, await policyState(rt), savedTool(rt, saved.tool, saved.args!)?.classes ?? [])
    if (refusal && refusal.code !== 'agents_paused') return error(refusal.code, 409, refusal.fields)
    if (yes === 'standing' && !saved.standing) return error(EFFECT_CHANGED, 409, { approval: approvalView(rt, row) })
  }
  // A session allowed only to close a request cannot leave a partial mark.
  if (unshown && action === 'approve' && saved.approvers.some(ref => !unsatisfied.includes(ref) && !approvals.some(mark => mark.ref === ref))) return unshown
  const answered = await answerApproval(rt, row, saved, person, unsatisfied, { action: action as 'approve' | 'reject', yes, reason: body.reason as string | undefined, closing: !!unshown, said })
  // A local answer can contribute a different mark on a multi-person request. A signed press is never retried.
  if (!answered) return overtaken < 5 ? approvalDoor(rt, request, person, id, action, body, overtaken + 1, said) : error('approval_conflict', 409)
  const { current, final } = answered
  if (final.state === 'pending' && final.code && !final.returned) return error(final.code, 409, { approval: approvalView(rt, current) })
  if (final.overtaken && current.state === 'pending') return waitsAgain(rt, current)
  if (final.returned) return error(final.code!, 409, { message: final.returned.message, again_from: final.returned.again_from, approval: approvalView(rt, current) })
  // The closing answer can name the recipients from the waiting preview.
  const to = current.state === 'executed' && saved.classes.some(item => item.class === 'external') ? addressees(saved.summary) : []
  return json({ approval: { ...approvalView(rt, current), ...(to.length ? { to } : {}) } })
}

/** Both doors prove the person and the references before this single compare-and-set. No second way to run a tool. */
export async function answerApproval(rt: Runtime, row: ApprovalRecord, saved: SavedApproval, person: Person, unsatisfied: string[],
  { action, yes, reason, closing, said, confirmed }: { action: 'approve' | 'reject'; yes: Yes; reason?: string; closing?: boolean; said?: Arrival; confirmed?: Confirmation }) {
  const { id } = row, before: ApprovalMark[] = JSON.parse(row.approvals), approvals = [...before]
  // Read before the send checks this person again: a change in between ends the lasting yes, never extends it.
  const access = yes === 'standing' ? confirmed?.access ?? await rt.options.people.accessVersion?.(person.id) : null
  const complete = action === 'approve' && saved.approvers.every(ref => unsatisfied.includes(ref) || before.some(mark => mark.ref === ref)), run = complete ? confirmed?.lease ?? crypto.randomUUID() : null
  if (action === 'approve') approvals.push(...unsatisfied.map(ref => ({ ref, person: person.id, name: person.name, at: new Date(rt.now()).toISOString(), ...(saved.standing ? { yes } : {}), ...(access ? { access } : {}), ...(run ? { run } : {}) })))
  if (confirmed && action === 'approve' && !complete) return null
  const nextState = action === 'reject' ? 'rejected' : complete ? 'executing' : 'pending'
  const stored = await retire(rt.options.db, approvals), closed = nextState === 'rejected' ? await declined(rt, saved, person, reason) : { sql: 'saved', values: [] }
  const guard = confirmed?.guard
  const changed = await rt.options.db.prepare(`UPDATE agent_door_approvals SET state=?,approvals=${stored.sql},saved=${closed.sql},version=version+1
    WHERE id=? AND version=? AND state='pending' AND saved=? AND json_extract(saved,'$.expires_at')>? AND (${guard?.sql ?? '1'})`)
    .bind(nextState, stored.value, ...closed.values, id, row.version, row.saved, new Date(rt.now()).toISOString(), ...guard?.bindings ?? []).run()
  if (!changed.meta.changes) return null
  const final: Awaited<ReturnType<typeof executeApproval>> = complete ? await executeApproval(rt, id, row.version + 1, saved, approvals, before, said!, closing, confirmed) : { state: nextState }
  const current = (await rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(id).first<ApprovalRecord>())!
  if (final.overtaken || complete && final.state === 'pending' && !final.returned) return { current, final }
  // What this one changed can end others that waited for the same item. This one ran, whatever comes of closing those.
  if (final.state === 'executed') await closeReplaced(rt, saved).catch(() => {})
  await appendEvents(rt, [decidedEvent(rt, id, saved, { id: person.id, name: person.name }, final.state, saved.standing && action === 'approve' ? yes : undefined, final.code)], saved.decision_id)
  // The tool can know what its broken run could not say.
  return { current: await settled(rt, current, true), final }
}
