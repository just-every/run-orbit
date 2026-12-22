import type { SqlGuard } from './audit.ts'
import { decide, type Decision, type PolicyCall } from './policy/decide.ts'
import type { ApproverRef, PolicyDocument, Rule } from './policy/document.ts'
import type { ClassId } from './policy/catalogue.ts'
import type { ClassAndFacts, CompanyPolicyDecision, Person, PolicyState, Principal, Runtime, ToolContext, ToolDefinition } from './types.ts'
import type { SavedApproval } from './approvals.ts'
import { businessRunning } from './business-state.ts'

/**
 * The tool's own hold on a customer-reaching kind. When the owner's policy would let his agent's call run, the
 * first call of a kind the tool declares in `standing` waits for his yes on the exact words. His yes sends it and
 * writes one standing row in the same batch as his approval mark; later calls of the kind send while the row is
 * active; his take-back revokes it. A cap, review, approval rule, block or company hold in his policy is stricter,
 * so it keeps deciding and the hold stays out of its way. The row lives in the tool's database, so a tool update
 * leaves it standing.
 */
export interface StandingKind { surface: string; rule: string; classes: ClassId[] }
export interface StandingRow {
  id: string; business: string; installation: string; owner: string; native_owner: string; surface: string
  rule: string; classes: string; granted_at: string; granted_by_approval: string
}

/** The hold's rule id in decisions, approval reads and rows: no policy rule asked, the tool did. */
export const STANDING_RULE = 'ask-customer-send'
const limits = ['max', 'max_per_day', 'counterparty', 'direction'] as const
/** The class a customer send carries under the /1 catalogue. */
const SENDS = 'external'
/** Who is calling, as far as it is known: a rule scoped to another seed, specialist or agent cannot decide the call. */
export type StandingCall = Pick<PolicyCall, 'seed'> & Partial<Pick<PolicyCall, 'specialist' | 'agent'>>
export const standingCall = (rt: Runtime, principal: Principal): StandingCall =>
  ({ seed: rt.options.seed, specialist: principal.agent.specialist ?? null, agent: principal.agent.id })
const reaches = (rule: Rule, call: StandingCall) => (['seed', 'specialist', 'agent'] as const)
  .every(key => rule[key] === undefined || call[key] === undefined || rule[key] === call[key])

/** A rule that names customer sends, reaches this call and lets it run is itself the owner's yes. A `*` rule names nothing.
 * Every scope the rule has must be known to match, so a rule for one agent says nothing about the others. */
const saysYes = (rule: Rule, call: StandingCall) => rule.class === SENDS && rule.do === 'autonomous'
  && (['seed', 'specialist', 'agent'] as const).every(key => rule[key] === undefined || rule[key] === call[key])

/** The one eligibility predicate, used at the call, at the yes and on the owner's page: his policy lets the call run,
 * no cap, counterparty or direction sits on a `*` or customer-send rule that reaches this call, no rule already says
 * yes to customer sends, and no company hold.
 * Differs from the recorded Base original, which still asks when a rule names customer sends and lets them run. */
export function standingApplies(tool: Pick<ToolDefinition, 'standing'> | undefined, surface: string | null, document: PolicyDocument | null,
  decision: Pick<Decision, 'result'>, call: StandingCall, company?: CompanyPolicyDecision | null): boolean {
  if (!surface || !tool?.standing || !Object.hasOwn(tool.standing.words, surface) || !document || company && company.decision !== 'allow') return false
  if (decision.result !== 'autonomous') return false
  return !document.rules.some(rule => saysYes(rule, call)
    || (rule.class === '*' || rule.class === SENDS) && reaches(rule, call) && limits.some(field => rule[field] !== undefined))
}

/** The kind this call sends, while the installation answers to a Business. Local installations keep their own policy. */
export async function callKind(rt: Runtime, tool: ToolDefinition, args: Record<string, unknown>, ctx: ToolContext, classes: ClassAndFacts[]) {
  return tool.standing && rt.options.trust ? await tool.standing.kind(args, ctx, classes) : null
}

/** His policy let the call run; the tool holds the first of the kind for the Business owner's yes. The hold waits for an
 * owner who is away, so his yes rechecks the person, agent, consent, policy and exact words. */
export function holdDecision(decision: Decision): Decision {
  const ref: ApproverRef = 'role:owner'
  const held = decision.classes.findIndex(item => item.do === 'autonomous')
  return { ...decision, result: 'approval', approvers: [ref], wait: 'P30D', deciding: { class: decision.classes[held]!.class, rule: STANDING_RULE },
    classes: decision.classes.map((item, index) => index === held ? { ...item, rule: STANDING_RULE, do: 'approval' } : item) }
}

const activeRow = `FROM agent_door_standing_approvals WHERE business=? AND installation=? AND surface=? AND revoked_at IS NULL`

/** The active row of the kind, while the person who said yes is still the Business owner. */
export async function activeStanding(rt: Pick<Runtime, 'options'>, surface: string, business: string, installation: string) {
  const row = await rt.options.db.prepare(`SELECT * ${activeRow}`).bind(business, installation, surface).first<StandingRow>()
  if (!row) return null
  const person = await rt.options.people.person(row.native_owner)
  const member = person?.active ? await rt.options.people.businessMember?.(person) : null
  return member?.role === 'owner' && member.id === row.owner ? row : null
}

/** Asserted inside the send's own write: a take-back that lands first refuses the whole write. */
export function standingGuard(row: StandingRow): SqlGuard & { standing: string } {
  return { sql: `EXISTS(SELECT 1 ${activeRow} AND id=? AND owner=? AND native_owner=?)`,
    bindings: [row.business, row.installation, row.surface, row.id, row.owner, row.native_owner], standing: row.id }
}
export const stillStanding = async (db: D1Database, guard: SqlGuard) =>
  !!await db.prepare(`SELECT 1 WHERE ${guard.sql}`).bind(...guard.bindings).first()

/** What a yes to a waiting first ask does under the policy in force. The page shows it and posts it, and the yes is marked
 * only while it is still so. `once`: these words alone. `standing`: these words, and the kind from then on. */
export type YesEffect = 'once' | 'standing'
export async function yesEffect(rt: Runtime, saved: SavedApproval, state: PolicyState, person: Person): Promise<YesEffect> {
  return await standingKind(rt, saved, person, state) ? 'standing' : 'once'
}

/** His yes writes the row only from the Business owner, only where the policy it is given under would let the next call run, and
 * never while his Business or this installation is stopped: that yes cannot send, so it cannot stand either. */
export async function standingYes(rt: Runtime, saved: SavedApproval, person: Person, state: PolicyState) {
  if (state.paused || state.localPaused || !await businessRunning(rt.options.people)) return null
  return standingKind(rt, saved, person, state)
}
async function standingKind(rt: Runtime, saved: SavedApproval, person: Person, state: PolicyState) {
  const kind = saved.standing, trust = rt.options.trust, { principal } = saved
  if (!kind || !trust || !state.business) return null
  const member = await rt.options.people.businessMember?.(person)
  if (member?.role !== 'owner') return null
  const decision = decide({ document: state.document, revision: state.revision, call: { seed: rt.options.seed,
    specialist: principal.agent.specialist ?? null, agent: principal.agent.id, classes: saved.classes }, usageToday: () => 0 })
  if (!standingApplies(rt.tools.find(tool => tool.name === saved.tool), kind.surface, state.document, decision,
    standingCall(rt, principal), saved.evidence.company_policy)) return null
  return { kind: { ...kind, owner: member.id }, business: state.business, installation: trust.installationId, revision: state.revision }
}

/** Written by his yes, in the same batch as the approval mark it depends on. One approval grants at most once, so a late
 * duplicate of the same yes cannot stand the kind again after he took it back. Other requests of the kind keep waiting:
 * he read their words too, and each is carried out or declined by its own answer. */
export function grantStatements(rt: Runtime, approval: { id: string; version: number }, granted: NonNullable<Awaited<ReturnType<typeof standingYes>>>, nativeOwner: string) {
  const { kind, business, installation, revision } = granted, at = new Date(rt.now()).toISOString()
  const db = rt.options.db, marked = `EXISTS(SELECT 1 FROM agent_door_approvals WHERE id=? AND version=? AND state='executing')`
  // A Stop or another policy that lands after the yes was read still refuses the grant in the same batch.
  const running = `EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND local_paused=0 AND json_extract(envelope,'$.paused')=0
    AND json_extract(envelope,'$.revision') IS ?) AND (${rt.options.people.businessRunningSql ?? '1'})`
  return [
    // A former owner's yes answers nothing any more. It gives way to the present owner's.
    db.prepare(`UPDATE agent_door_standing_approvals SET revoked_at=?,revoked_by=? WHERE business=? AND installation=? AND surface=?
      AND revoked_at IS NULL AND (owner IS NOT ? OR native_owner IS NOT ?) AND ${marked} AND ${running}`)
      .bind(at, nativeOwner, business, installation, kind.surface, kind.owner, nativeOwner, approval.id, approval.version, revision),
    db.prepare(`INSERT INTO agent_door_standing_approvals(id,business,installation,owner,native_owner,surface,rule,classes,granted_at,granted_by_approval)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${marked} AND ${running} AND NOT EXISTS(SELECT 1 FROM agent_door_standing_approvals
        WHERE business=? AND installation=? AND surface=? AND revoked_at IS NULL)
        AND NOT EXISTS(SELECT 1 FROM agent_door_standing_approvals WHERE granted_by_approval=?)`)
      .bind(crypto.randomUUID(), business, installation, kind.owner, nativeOwner, kind.surface, kind.rule, JSON.stringify(kind.classes),
        at, approval.id, approval.id, approval.version, revision, business, installation, kind.surface, approval.id),
  ]
}

export async function takeBack(rt: Runtime, id: string, person: { id: string }) {
  const changed = await rt.options.db.prepare(`UPDATE agent_door_standing_approvals SET revoked_at=?,revoked_by=?
    WHERE id=? AND native_owner=? AND revoked_at IS NULL`).bind(new Date(rt.now()).toISOString(), person.id, id, person.id).run()
  return changed.meta.changes === 1
}
