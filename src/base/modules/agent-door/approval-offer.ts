import type { ApprovalRecord, SavedApproval } from './approvals.ts'
import type { SqlGuard } from './audit.ts'
import { businessRequest } from './business-today.ts'
import { sameRequest } from './execution.ts'
import { fixedRead } from './fixed-read.ts'
import { nativeProof } from './native-proof.ts'
import { reviewedPress } from './native-press-wire.ts'
import { ownerPreview } from './owner-preview.ts'
import { canonical } from './policy/document.ts'
import { policyRefusal } from './policy-store.ts'
import { authorityGuard } from './saved-authority.ts'
import type { ClassAndFacts, CompanyPolicyDecision, Person, PolicyState, Runtime, ToolContext, ToolDefinition } from './types.ts'

export interface Confirmation {
  lease: string
  access: string
  guard: SqlGuard
  owner: SqlGuard
  source: SqlGuard | null
  matches(state: PolicyState, ctx: ToolContext, classes: ClassAndFacts[], standing: boolean, company?: CompanyPolicyDecision): Promise<boolean>
}

export function together(...guards: Array<SqlGuard | null | undefined>): SqlGuard {
  const all = guards.filter((guard): guard is SqlGuard => !!guard)
  return { sql: all.map(({ sql }) => `(${sql})`).join(' AND '), bindings: all.flatMap(guard => guard.bindings) }
}

/** A take-back between viewing and answering must not create a new lasting yes, even if another request granted it. */
async function standingHistory(rt: Runtime, saved: SavedApproval) {
  const { business, installation } = saved.today!
  const from = 'FROM agent_door_standing_approvals WHERE business=? AND installation=? AND surface=?'
  const bindings = [business, installation, saved.standing!.surface]
  const sql = `SELECT json_array(count(*),max(CASE WHEN revoked_at IS NULL THEN id END)) AS history ${from}`
  const history = await rt.options.db.prepare(sql).bind(...bindings).first<string>('history')
  return { sql: `(${sql})=?`, bindings: [...bindings, history] }
}

/** Reconstruct the original challenge, including the digest of the actual call, also for requests saved before this door.
 * The asking bearer may have expired. Revocation of that same bearer still withdraws the hold. */
async function bound(rt: Runtime, row: ApprovalRecord, saved: SavedApproval, state: PolicyState) {
  const { grant_expires, ...challenge } = saved.today!, { businessAuthority: authority } = saved
  if (row.result || row.approvals !== '[]' || saved.withdrawn || saved.nativeCommitted || !authority || !saved.args ||
    !saved.evidence.document || authority.exp !== grant_expires || saved.result.approval?.id !== row.id ||
    saved.result.decision?.id !== saved.decision_id || saved.principal.person.id !== challenge.native_owner) return false
  const original = await businessRequest(rt, row.id, saved, { ...state, revision: saved.revision, seq: challenge.policy.sequence, document: saved.evidence.document })
  if (canonical(original) !== canonical(challenge)) return false
  const args = { ...saved.args, ...saved.key === null ? {} : { idempotency_key: saved.key },
    ...saved.expected_revision === undefined ? {} : { expected_revision: saved.expected_revision } }
  return sameRequest(rt, saved, { name: saved.tool, arguments: args })
}

/** Called only on an owner-signed pull or answer. The guard and the hook's source are private to this Worker. */
export async function approvalOffer(rt: Runtime, row: ApprovalRecord, kid: string, saved: SavedApproval, state: PolicyState,
  person: Person, tool: ToolDefinition, ctx: ToolContext, classes: ClassAndFacts[], standing: boolean, company?: CompanyPolicyDecision) {
  const { people } = rt.options, asked = saved.today!
  if (!people.ownerGuard || !people.businessRunningSql || policyRefusal(rt, state, tool.classes) ||
    person.email.trim().toLowerCase() !== saved.principal.person.email.trim().toLowerCase() ||
    canonical(classes) !== canonical(saved.classes) || !await bound(rt, row, saved, state) ||
    saved.returned?.again_from && Date.parse(saved.returned.again_from) > rt.now()) return null
  const access = await people.accessVersion?.(person.id)
  if (!access) return null
  // Some installations withdraw a signing key locally before it leaves their configured ring.
  const revocations = await rt.options.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='ik_door_revoked_keys' AND type='table'").first()
  const owner = together(people.ownerGuard(asked.owner, person, access), revocations
    ? { sql: 'NOT EXISTS(SELECT 1 FROM ik_door_revoked_keys WHERE kid=?)', bindings: [kid] } : null)
  const grant = together(authorityGuard(rt, saved, state.seq, state.revision),
    { sql: "EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND json_extract(envelope,'$.exp')*1000=?)", bindings: [state.expires] })
  if (!await rt.options.db.prepare(`SELECT 1 WHERE (${grant.sql}) AND (${owner.sql})`).bind(...grant.bindings, ...owner.bindings).first()) return null
  if (tool.proof) await nativeProof(rt, tool, saved.args!, saved.principal, saved.principal.nativeProof?.reference)
  if (await fixedRead(tool, saved.args!, ctx, saved.summary.nativeTarget ?? null) !== saved.evidence.fixedRead) return null
  const value = await ownerPreview(rt, tool, saved, ctx, standing)
  if (!value) return { guard: together(grant, owner), press: null }
  const history = standing ? await standingHistory(rt, saved) : null
  const guard = together(grant, owner, value.guard, history)
  // Each return moves the row's version on, so an answer to an earlier offer no longer counts, also where both read the same.
  const press = await reviewedPress({ ...value.content, ...saved.returned ? { returned: true as const } : {} }, {
    version: row.version, ...saved.returned ? { returned: saved.returned } : {}, asked, grant: saved.businessAuthority, principal: saved.principal, access,
    digest: saved.digest, args: saved.args, reads: saved.reads ?? null, fixed: saved.evidence.fixedRead ?? null,
    summary: saved.summary, standing, history, company: company ?? null, source: value.source, guard: value.guard,
    policy: { seq: state.seq, revision: state.revision, expires: state.expires },
  })
  const matches: Confirmation['matches'] = async (now, current, facts, stands, policy) =>
    state.seq === now.seq && state.revision === now.revision && state.expires === now.expires && standing === stands &&
    canonical(classes) === canonical(facts) && canonical(company ?? null) === canonical(policy ?? null) &&
    canonical(value) === canonical(await ownerPreview(rt, tool, saved, current, stands))
  return { press, guard, owner, access, source: value.guard, matches }
}
