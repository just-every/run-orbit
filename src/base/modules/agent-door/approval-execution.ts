import { together, type Confirmation } from './approval-offer.ts'
import { checkApproval, type ApprovalExecution } from './saved-authority.ts'
import { HELD_BYTES, payloadDropped, textBytes, withoutPayload } from './held-payload.ts'
import { retire } from './retired-refs.ts'
import { captureFence, REPLAY_WINDOW_MS } from './erasure.ts'
import type { SavedApproval, ApprovalMark } from './approvals.ts'
import type { CallResult, Person, Runtime } from './types.ts'
import { audit, newAudit, nextDay, recordDecision, outcomeRow } from './audit.ts'
import { classify, context, livePrincipal, runTool, selfEscalation, summary, revoked, type Effect } from './execution.ts'
import { appendEvents } from './events.ts'
import { matchingRefs, preparedBy } from './people.ts'
import { acquireDecision, releaseDecision, startExecution } from './counting.ts'
import { holdDecision } from './company-policy.ts'
import { againFrom, ToolRefusal } from './errors.ts'
import { refused } from './answers.ts'
import { canonical } from './policy/document.ts'
import { policyRefusal, policyState, setupUrl } from './policy-store.ts'
import { savedTool } from './resource-tool.ts'
import { agentStopped } from './lapsed-requests.ts'
import { factsStand, sinceAsked, sinceShown } from './request-reads.ts'
import { nativeTarget } from './target.ts'
import { narrowPrincipal, savedPrincipal } from './principal.ts'
import { fixedRead, readResult } from './fixed-read.ts'
import { activeStanding, type Arrival, callKind, dropGrant, EFFECT_CHANGED, giveBack, grantStatements, kindOf, NOT_USED_UP, ownerId, weigh, yesCounts, type Returned, type Yes } from './standing.ts'

/** Everyone who approved, still active and still entitled to the approval they gave. */
async function currentApprovers(rt: Runtime, approvals: ApprovalMark[], sponsor: string) {
  const people = new Map<string, Person>()
  for (const mark of approvals) {
    const person = await rt.options.people.person(mark.person)
    if (!person?.active || !(await matchingRefs(rt, person, sponsor, [mark.ref])).length) throw refused('approval_evidence_changed')
    people.set(person.id, person)
  }
  return [...people.values()]
}
/** The scopes the request was made with, or its tool needs, that the grant no longer includes. The agent held or can see each of them. */
const lostScopes = (saved: SavedApproval, tool: { scope: string }, held: readonly string[]) =>
  [...new Set([...saved.principal.scopes, ...tool.scope ? [tool.scope] : []])].filter(scope => !held.includes(scope)).join(' ')
const named = (people: Person[]) => people.map(({ id, name }) => ({ id, name }))

/** The audit row of the run a yes began, apart from the row of the held call. */
export function runRow(rt: Runtime, saved: SavedApproval, run: string) {
  const row = newAudit(rt, saved.principal, saved.tool, saved.door, null)
  row.id = run
  row.decision_id = saved.decision_id
  row.operation_id = saved.principal.operationId ?? saved.decision_id
  row.idempotency_key = saved.key
  row.resource = saved.tool === 'resources/read' ? String(saved.args?.uri ?? '') : saved.summary.nativeTarget ?? null
  return row
}

/** The one write that ends a request after a yes, for the call and its key alike. False where the request is no longer as `held`. */
export async function endRun(rt: Runtime, id: string, held: { state: string; version: number }, saved: SavedApproval, state: string, result: CallResult) {
  const { db } = rt.options, stored = await retire(db, result), dropped = await payloadDropped(db, saved.summary)
  const [ended] = await db.batch([
    db.prepare(`UPDATE agent_door_approvals SET state=?,result=${stored.sql},saved=${dropped.sql} WHERE id=? AND state=? AND version=? AND json_extract(saved,'$.tombstone') IS NULL`)
      .bind(state, stored.value, dropped.value, id, held.state, held.version),
    ...(saved.key === null ? [] : [db.prepare(`UPDATE agent_door_calls SET state=?,outcome=${stored.sql},expires_at=coalesce(expires_at,?) WHERE changes()=1 AND agent=? AND key=? AND decision_id=?`)
      .bind(state === 'uncertain' ? 'uncertain' : result.outcome, stored.value, rt.now() + REPLAY_WINDOW_MS, saved.principal.agent.id, saved.claimKey ?? saved.key, saved.decision_id)]),
    // Refused for certain, by the door or by the tool: a send that did not go out leaves no lasting yes behind.
    ...(state === 'refused' ? [dropGrant(rt, id)] : []),
  ])
  return ended!.meta.changes > 0
}

export const decidedEvent = (rt: Runtime, id: string, saved: SavedApproval, person: { id: string; name: string }, state: string, yes?: Yes | false, code?: string) =>
  ({ type: 'approval.decided', uri: `${rt.options.origin}/agents/approvals/${id}`, actor: { kind: 'person' as const, person }, data: { decision_id: saved.decision_id, classes: saved.classes, decision: 'approval', state, ...(yes ? { yes } : {}), ...(code ? { code } : {}) } })

/** This person request executes once and has an audit separate from the held call. A yes that carried nothing out, for a reason that says
 * nothing about the request, is given back: the request waits again, with the marks it had `before`. `closing` is an answer that can only
 * close the request. `version` is the request as this yes left it: once anything else moved the request on (interrupted.ts), this run can
 * neither start, nor write through the door, nor record an outcome, and answers `overtaken`. */
export async function executeApproval(rt: Runtime, id: string, version: number, saved: SavedApproval, approvals: ApprovalMark[], before: ApprovalMark[], said: Arrival, closing = false, confirmed?: Confirmation): Promise<{ state: string; code?: string; returned?: Returned; overtaken?: true }> {
  const row = runRow(rt, saved, approvals.at(-1)!.run!), args = saved.args!
  const holds = { sql: "EXISTS(SELECT 1 FROM agent_door_approvals WHERE id=? AND state='executing' AND version=?)", bindings: [id, version] }
  let result = { ...saved.result }, locked = false, started = false, unconfirmed = false, effects: Effect[] = [], evidence = saved.evidence
  let execution: ApprovalExecution | undefined
  const by = [...new Set(approvals.map(mark => mark.person))]
  let people: Person[] = [], given: { yes?: Yes; standing_approval?: string } | undefined
  try {
    let principal = await livePrincipal(rt, savedPrincipal({ ...saved.principal, operationId: saved.principal.operationId ?? saved.decision_id, idempotencyKey: saved.key }, saved.door)), state = await policyState(rt)
    const tool = savedTool(rt, saved.tool, args), scopes = principal?.scopes ?? []
    if (tool?.authority === 'none') row.authority = 'none'
    const refusal = policyRefusal(rt, state, tool?.classes)
    if (saved.principal.consent && state.revoked.consents.includes(saved.principal.consent)) result = { ...result, outcome: 'refused', code: 'consent_revoked' }
    else if (closing || !principal || !tool) result = { ...result, outcome: 'refused', code: !closing && await agentStopped(rt, saved.principal.agent.id) ? 'agent_revoked' : 'sponsor_unavailable' }
    else if (lostScopes(saved, tool, scopes)) result = { ...result, outcome: 'refused', code: 'insufficient_scope', fields: { scope: lostScopes(saved, tool, scopes) } }
    else if (refusal) result = { ...result, outcome: 'refused', ...refusal }
    // A fixed read is paid once and collected under the policy it was asked under.
    else if (saved.evidence.fixedRead && state.revision !== saved.revision) result = { ...result, outcome: 'refused', code: 'approval_evidence_changed' }
    else {
      execution = { id, saved, version, seq: state.seq, revision: state.revision, confirmed }
      await checkApproval(rt, execution)
      people = await currentApprovers(rt, approvals, principal.person.id)
      let ctx = context(rt, principal, saved.door, [], named(people))
      const target = await nativeTarget(tool, args, ctx)
      if (saved.tool !== 'resources/read') row.resource = target
      const authority = typeof tool.authority === 'function' ? await tool.authority(args, ctx) : null
      let since = await sinceAsked(tool, saved, args, ctx)
      if (tool.widens === false && authority?.widens) result = { ...result, outcome: 'refused', code: 'narrowing_contract_violation' }
      else if (selfEscalation(authority, principal)) result = { ...result, outcome: 'refused', code: 'self_escalation' }
      else if (since.lapsed) result = { ...result, outcome: 'refused', code: 'revision_conflict', fields: since.lapsed }
      else {
        let classes = await classify(tool, args, ctx)
        row.classes = classes
        const admission = confirmed ? 'acquired' : await acquireDecision(rt, row.id)
        locked = !!admission
        if (!locked) throw new Error('decision_busy')
        if (admission === 'waited') {
          const current = await livePrincipal(rt, principal)
          state = await policyState(rt)
          if (principal.consent && state.revoked.consents.includes(principal.consent)) throw refused('consent_revoked')
          const agent = await rt.options.db.prepare('SELECT revoked,sponsor FROM agent_door_agents WHERE id=?').bind(principal.agent.id).first<{ revoked: number; sponsor: string }>()
          if (agent?.revoked) throw refused('agent_revoked')
          if (!current || revoked(state, principal) || agent && agent.sponsor !== principal.person.id) throw refused('sponsor_unavailable')
          const lost = lostScopes(saved, tool, current.scopes)
          if (lost) throw refused('insufficient_scope', { scope: lost })
          const refusal = policyRefusal(rt, state, tool.classes)
          if (refusal) throw refused(refusal.code, refusal.fields)
          if (saved.evidence.fixedRead && state.revision !== saved.revision) throw refused('approval_evidence_changed')
          if (rt.now() >= Date.parse(saved.expires_at)) throw refused('approval_expired')
          principal = current
          people = await currentApprovers(rt, approvals, principal.person.id)
          ctx = context(rt, principal, saved.door, [], named(people))
          const authority = typeof tool.authority === 'function' ? await tool.authority(args, ctx) : null
          if (tool.widens === false && authority?.widens) throw refused('narrowing_contract_violation')
          if (selfEscalation(authority, principal)) throw refused('self_escalation')
          since = await sinceAsked(tool, saved, args, ctx)
          if (since.lapsed) throw refused('revision_conflict', since.lapsed)
          classes = await classify(tool, args, ctx)
          row.classes = classes
        }
        const weighed = await weigh(rt, saved, state, principal, classes, target, ctx), { sums, company, decision, spent, stands } = weighed
        const first = saved.standing, yes = approvals.at(-1)?.yes, owner = first ? await ownerId(rt, people[0]!) : null
        const fresh = stands ? holdDecision(decision) : decision
        evidence = { ...(stands ? { firstSend: first!.surface } : {}), document: state.document!, usage: sums, classes, result: fresh.result, rules: fresh.classes, ...(company ? { company_policy: company } : {}) }
        result.decision = { ...(company ? { company_policy: company } : {}), id: saved.decision_id, disposition: fresh.result, revision: state.revision, classes: fresh.classes.map(item => ({ ...item, facts: classes.find(value => value.class === item.class)!.facts })) }
        recordDecision(row, result.decision)
        // What the person saw must still be what runs. The policy is decided again as it stands now, on today's facts: it can forbid
        // the action or ask for someone else, and a yes already given is enough where it asks for less.
        const shown = { ...await summary(tool, args, ctx, target), ...(saved.evidence.company_policy ? { company_policy: saved.evidence.company_policy } : {}) }
        // A first send must also still be the same kind on the same action, asked of whoever is the owner now. The tool
        // answers as it did when it was asked, before anybody had approved.
        const surface = first && await callKind(tool, args, context(rt, principal, saved.door, []), classes)
        const kind = first && surface === first.surface && owner ? await kindOf(tool, args, saved.classes, surface, owner) : undefined
        const { moved, ended } = await sinceShown(saved, shown, classes, kind), changed = moved.length ? { changed: moved } : {}
        if (ended || first && !kind) throw refused('approval_evidence_changed', ended)
        if (confirmed && !await confirmed.matches(state, ctx, classes, stands && !tool.standing!.once, company)) throw refused(EFFECT_CHANGED)
        if (yes === 'standing' && (!stands || tool.standing!.once)) throw refused(EFFECT_CHANGED)
        if (company?.decision === 'deny') throw refused('company_policy_denied', { rule: company.rule, revision: company.revision, ...changed })
        const blocked = (again: boolean) => refused('policy_blocked', { class: fresh.deciding!.class, rule: fresh.deciding!.rule, revision: state.revision, setup_url: setupUrl(rt, state), ...(again ? { again_from: nextDay(rt) } : changed) })
        if (fresh.result === 'blocked') throw blocked(spent)
        if (fresh.result === 'unset') throw refused('policy_unset', { unanswered: fresh.unset, setup_url: setupUrl(rt, state) })
        const counts = await yesCounts(rt, { ...weighed, decision: fresh }, people, principal.person.id)
        if (counts !== 'now') throw counts === 'tomorrow' ? blocked(true) : refused('approval_evidence_changed', { changed: ['who has to approve it', ...moved] })
        if (tool.fixedRead || saved.evidence.fixedRead) {
          evidence.fixedRead = await fixedRead(tool, args, ctx, target)
          if (evidence.fixedRead !== saved.evidence.fixedRead) throw refused('approval_evidence_changed')
        }
        row.approval = { id, by }
        if (rt.now() >= Date.parse(saved.expires_at)) throw refused('approval_expired')
        execution.seq = state.seq
        execution.revision = state.revision
        await checkApproval(rt, execution)
        await startExecution(rt, row, principal, classes, state, evidence, true, undefined, undefined,
          yes === 'standing' ? await grantStatements(rt, state, row.id, id, said, kind!, owner!, people[0]!) : undefined, together(confirmed?.guard, holds))
        locked = false
        started = true
        // The receipt says what the yes did: a lasting one that was taken back before this started covered this send alone.
        const lasting = first && yes === 'standing' ? await activeStanding(rt, state, first.surface) : null
        given = first ? { yes: lasting ? 'standing' : 'once', ...(lasting ? { standing_approval: lasting.id } : {}) } : {}
        const admitted = principal
        execution.runner = { id: row.id, audit: JSON.stringify(row), marks: JSON.stringify(approvals), revision: since.revision, async recheck() {
          const current = await narrowPrincipal(rt, admitted)
          const lost = lostScopes(saved, tool, current.scopes)
          if (lost) throw refused('insufficient_scope', { scope: lost })
          await currentApprovers(rt, approvals, admitted.person.id)
          await captureFence(rt, saved.tool, args, ctx)
          if (!tool.revision || (await sinceAsked(tool, saved, args, ctx)).lapsed ||
              canonical(await nativeTarget(tool, args, ctx)) !== canonical(target)) throw refused('approval_evidence_changed')
          // The facts can move once more on the way: the same yes has to cover them, under the same use of the day's limits.
          const latest = await classify(tool, args, ctx)
          if (!factsStand(saved, latest)) throw refused('approval_evidence_changed')
          const now = await weighed.again(latest)
          if (canonical(now.company ?? null) !== canonical(company ?? null) || await yesCounts(rt, now, people, admitted.person.id) !== 'now') throw refused('approval_evidence_changed')
        } }
        const run = await runTool(rt, tool, args, principal, result, saved.door, named(people), row.id, execution)
        result = run.result; effects = run.effects; unconfirmed = !!run.uncertain
      }
    }
  } catch (cause) {
    const kept = ['decision_busy', 'approval_evidence_changed', 'consent_revoked', 'approval_unbound', 'approval_authority_lost', 'sponsor_unavailable', 'agent_revoked']
    // Until the call starts a refusal is the whole story, the tool's own included: nothing ran.
    const own = cause instanceof ToolRefusal && (!started || kept.includes(cause.code) || rt.options.companyPolicy && ['company_policy_invalid', 'company_policy_unavailable'].includes(cause.code))
    if (cause instanceof ToolRefusal && !started) result.fields = cause.details
    // Also before the start: the tool says that an earlier send of the same may have left.
    if (own && cause.uncertain) unconfirmed = true
    result = { ...result, outcome: 'refused', code: own ? cause.code : cause instanceof Error && kept.includes(cause.message) ? cause.message : 'execution_failed', message: own ? cause.message : undefined,
      // As in runTool: a refusal in the tool's own words keeps the tool's mark on them.
      ...(own && (cause.untrusted ?? savedTool(rt, saved.tool, args)?.untrusted) ? { untrusted: true } : {}) }
    // The words of any other error stay in the app. That nothing had started is safe to say.
    if (!started && result.code === 'execution_failed') result.fields = { started }
  } finally { if (locked) await releaseDecision(rt, row.id) }
  // Nothing was carried out, for a reason that says nothing about this request: it waits for the owner again.
  const again = result.outcome === 'refused' && !execution?.committed && !unconfirmed ? againFrom(result.fields) : undefined
  const { again_from: _again, ...fields } = result.fields ?? {}
  const returned: Returned | undefined = again === undefined ? undefined
    : { code: result.code!, message: result.message!, ...(Object.keys(fields).length ? { fields } : {}), ...(result.untrusted ? { untrusted: true } : {}), again_from: again, at: approvals.at(-1)!.at, name: approvals.at(-1)!.name }
  if (returned || (saved.standing || confirmed) && !started && NOT_USED_UP.includes(result.code!)) {
    if (await giveBack(rt, id, version, before, returned, started && approvals.at(-1)!.yes === 'standing')) {
      if (returned) {
        row.outcome = 'refused'; outcomeRow(row, result); row.approval = { id, by }
        await audit(rt, row, evidence)
      }
      return { state: 'pending', code: result.code, returned }
    }
    // Something ended the request meanwhile: that is how it closed, and not the tool's passing reason. A write whose answer was lost landed.
    const ended = await rt.options.db.prepare("SELECT json_extract(saved,'$.withdrawn') AS code,json_extract(saved,'$.nativeCommitted') AS committed FROM agent_door_approvals WHERE id=?")
      .bind(id).first<{ code: string | null; committed: number | null }>()
    if (execution && ended?.committed) execution.committed = true
    else if (ended?.code) result = { ...saved.result, decision: result.decision, outcome: 'refused', code: ended.code }
  }
  const stored = await retire(rt.options.db, result)
  if (result.outcome === 'done' && savedTool(rt, saved.tool, args)?.readOnly && textBytes(stored.value) > HELD_BYTES) {
    result = { ...saved.result, outcome: 'refused', code: 'answer_too_large', fields: { max_bytes: HELD_BYTES, sent_bytes: textBytes(stored.value) } }
  }
  // A thrown error after dispatch cannot prove that no native effect landed, nor can a tool that says it does not know.
  const uncertain = result.outcome !== 'done' && (unconfirmed || execution?.dispatched &&
    (execution.committed || result.code === 'execution_failed' || result.code === 'output_invalid'))
  if (uncertain) result = { ...saved.result, outcome: 'refused', code: 'approval_uncertain', ...(unconfirmed ? { message: result.message, untrusted: result.untrusted } : {}) }
  if (result.outcome === 'done') result.receipt = { id: crypto.randomUUID(), decision_id: saved.decision_id, approval_id: id, prepared_by: preparedBy(saved.principal), approved_by: by, ...given }
  result.execution_id = row.id
  const state = result.outcome === 'done' ? 'executed' : uncertain ? 'uncertain' : 'refused'
  // Keep the recorded outcome durable before attempting the final audit write.
  if (!await endRun(rt, id, { state: 'executing', version }, saved, state, result)) return { state, code: result.code, overtaken: true }
  if (row.outcome === 'running') row.outcome = result.outcome
  outcomeRow(row, result); row.approval = { id, by }
  if (evidence.fixedRead && result.outcome === 'done') evidence.readResult = await readResult(withoutPayload(saved), approvals, result, row, evidence)
  await audit(rt, row, evidence)
  await appendEvents(rt, effects.map(effect => ({ ...effect, actor: { kind: 'agent', ...preparedBy(saved.principal) } })), row.id)
  return { state, code: result.code }
}
