import { approvalState, type ApprovalMark, type ApprovalRecord, type SavedApproval } from './approvals.ts'
import { approvalOffer } from './approval-offer.ts'
import { settled } from './interrupted.ts'
import { answerPull, describes } from './business-pull.ts'
import { businessRunning } from './business-state.ts'
import { describeRequest } from './business-today.ts'
import { againFrom, error, json, ToolRefusal } from './errors.ts'
import { classify, context, livePrincipal, selfEscalation, summary } from './execution.ts'
import { canonical, document_sha256 } from './policy/document.ts'
import { policyState } from './policy-store.ts'
import { sinceAsked, sinceShown } from './request-reads.ts'
import { savedTool } from './resource-tool.ts'
import { callKind, kindOf, ownerId, weigh, yesCounts } from './standing.ts'
import { nativeTarget } from './target.ts'
import type { Person, PolicyState, Runtime } from './types.ts'
import { PRESS_HEADER, verifyPress, type PrivatePull } from './native-press-wire.ts'
import { actionName } from './page-words.ts'

export { NATIVE_APPROVAL_READ_PATH } from './native-press-wire.ts'
const OWNER_AUTHORITY = 'Rer-Native-Approval-Owner-Authority', POLICY_CHANGE = 'Rer-Native-Approval-Policy-Change'
type Offer = Awaited<ReturnType<typeof approvalOffer>>
type Waiting = 'once' | 'standing' | 'ended'

/** What the owner's yes would do now, decided as the yes itself decides it (approval-execution.ts): the same act on the same words under
 * the policy in force. `ended`: a yes can no longer carry it out. Null: nothing can be said now, and the request keeps waiting. */
async function waiting(rt: Runtime, saved: SavedApproval, state: PolicyState, owner: Person, privateView?: { row: ApprovalRecord; kid: string; offer: Offer }): Promise<Waiting | null> {
  const principal = await livePrincipal(rt, saved.principal), tool = savedTool(rt, saved.tool, saved.args!)
  if (!tool) return 'ended'
  if (!principal || tool.scope && !principal.scopes.includes(tool.scope) || saved.principal.scopes.some(scope => !principal.scopes.includes(scope))) return null
  const args = saved.args!, first = saved.standing, ctx = context(rt, principal, saved.door, [])
  let classes = saved.classes, target = saved.summary.nativeTarget ?? null, later = false
  try {
    const authority = typeof tool.authority === 'function' ? await tool.authority(args, ctx) : null
    if (tool.widens === false && authority?.widens || selfEscalation(authority, principal) || saved.evidence.fixedRead && state.revision !== saved.revision ||
      (await sinceAsked(tool, saved, args, ctx)).lapsed) return 'ended'
    target = await nativeTarget(tool, args, ctx); classes = await classify(tool, args, ctx)
    const surface = first && await callKind(tool, args, ctx, classes), member = await ownerId(rt, owner)
    const kind = first && surface === first.surface && member ? await kindOf(tool, args, saved.classes, surface, member) : undefined
    const shown = { ...await summary(tool, args, ctx, target), ...(saved.evidence.company_policy ? { company_policy: saved.evidence.company_policy } : {}) }
    if (first && !kind || (await sinceShown(saved, shown, classes, kind)).ended ||
      privateView && canonical(JSON.parse(JSON.stringify(shown))) !== canonical(saved.summary)) return 'ended'
  } catch (cause) {
    // The tool refuses now for a reason that ends by itself. A yes would be given back, so the request waits as it was asked.
    if (!(cause instanceof ToolRefusal) || againFrom(cause.details) === undefined) throw cause
    classes = saved.classes; target = saved.summary.nativeTarget ?? null; later = true
  }
  const now = await weigh(rt, saved, state, principal, classes, target, ctx), { decision: fresh, spent, stands } = now
  // The same for a limit that is used up today: it lets a yes through again tomorrow.
  if (spent) return 'once'
  if (fresh.result === 'blocked' || fresh.result === 'unset') return 'ended'
  const counts = await yesCounts(rt, now, [owner], principal.person.id)
  if (counts !== 'now') return counts === 'tomorrow' ? 'once' : 'ended'
  const standing = !later && stands && !tool.standing!.once
  if (!later && privateView) privateView.offer = await approvalOffer(rt, privateView.row, privateView.kid, saved, state, owner, tool, ctx, classes, standing, now.company)
  return standing ? 'standing' : 'once'
}

type Identity = Pick<PrivatePull, 'business' | 'manager' | 'owner' | 'approval' | 'decision'>
interface Options { owned: boolean; follows: boolean; describes: boolean; signed?: { kid: string; jti: string } }

/** One native record for the capability probe, the owner view and the re-read at consumption. Only `answer` goes on the wire. */
export async function readNativeApproval(rt: Runtime, { business, manager, owner, approval, decision }: Identity, options: Options) {
  const { db, people } = rt.options, { owned, follows } = options, privateRead = !!options.signed
  let row = await db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(approval).first<ApprovalRecord>()
  let saved: SavedApproval | null = row && JSON.parse(row.saved)
  const asked = saved?.today, state = await policyState(rt)
  if (!row || !saved || !asked || asked.decision !== decision || asked.actor !== manager || asked.business !== business || asked.owner !== owner ||
    asked.id !== approval || asked.installation !== rt.options.trust!.installationId ||
    state.business !== business || state.paused || state.localPaused || !state.document || !state.revision || state.seq === null ||
    !state.expires || state.expires <= rt.now() || !await businessRunning(people)) return null
  const person = await people.sponsor({ sub: owner })
  if (!person?.active || person.id !== asked.native_owner || await ownerId(rt, person) !== owner) return null
  row = await settled(rt, row); saved = JSON.parse(row.saved) as SavedApproval
  let status = approvalState(row.state, saved.expires_at, rt.now(), (JSON.parse(row.approvals) as ApprovalMark[]).at(-1)?.at), stands = false
  if (status === 'expired' && !privateRead) status = 'ended'
  if (privateRead && saved.withdrawn && status === 'refused') status = 'withdrawn'
  // A yes can be given back before it starts. Do not retire a waiting referral on an ordinary poll in that interval.
  if (!privateRead && status === 'executing') return null
  const view = { row, kid: options.signed?.kid ?? '', offer: null as Offer }
  if (status === 'pending') {
    if (!follows && state.revision !== asked.policy.revision || !saved.args || saved.withdrawn) return null
    const now = await waiting(rt, saved, state, person, privateRead ? view : undefined)
    if (!now) return null
    stands = now === 'standing'
    if (now === 'ended') status = now
  }
  const { offer } = view, deadline = Math.min(Date.parse(saved.expires_at), state.expires, owned ? Infinity : asked.grant_expires * 1000)
  const under = follows && { catalogue: state.document.catalogue, revision: state.revision, sequence: state.seq, digest: await document_sha256(state.document) }
  // No private words on an ordinary pull, regardless of any headers added to it.
  const ask = options.describes && status === 'pending' && (offer ? describeRequest(rt, saved)
    : { title: actionName(rt, saved.tool, 'uri' in saved.summary ? saved.summary.uri : undefined).slice(0, 120), more: true })
  const guard = offer?.guard
  if (!await db.prepare(`SELECT 1 FROM agent_door_approvals WHERE id=? AND version=? AND state=? AND saved=?
    AND EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND local_paused=0 AND json_extract(envelope,'$.seq')=?)
    AND (${guard?.sql ?? '1'})`).bind(approval, row.version, row.state, row.saved, state.seq, ...guard?.bindings ?? []).first()) return null
  const now = rt.now(), iso = (at: number) => new Date(at).toISOString()
  if (now >= (status === 'pending' ? deadline : state.expires)) return null
  const answer = { business, installation: asked.installation, owner, native_owner: person.id, sponsor: saved.principal.person.id, actor: manager,
    approval, decision, tool: asked.tool, rule: asked.rule, summary_sha256: asked.summary_sha256, effect: asked.effect,
    named_approver: 'person:' + owner, path: '/agents/approvals/' + approval, policy: asked.policy, state: status,
    local_stopped: false, business_stopped: false, observed_at: iso(now), grant_expires_at: iso(asked.grant_expires * 1000), lease_expires_at: iso(state.expires),
    approval_expires_at: saved.expires_at, act_by: iso(deadline), standing: stands,
    ...(owned ? { owner_authority: 'native_owner' } : {}), ...(under ? { decided_under: under } : {}),
    ...(options.describes ? { classes: asked.classes, ...(ask ? { ask } : {}) } : {}) }
  // Enforce the same whole-document limit at consumption, even on a signed answer sent without first pulling.
  const fits = options.signed && offer?.press && new TextEncoder().encode(
    JSON.stringify({ v: 1, jti: options.signed.jti, ...answer, press: offer.press })).length <= 2 * 1024 * 1024
  return { answer, offer: fits && offer?.press ? offer : null, person, saved, state, row, deadline }
}

async function ownerRead(rt: Runtime, request: Request, options: Options) {
  const c = await verifyPress(rt, request, 'read')
  if (!c) return error('native_approval_read_unauthenticated', 401)
  const read = await readNativeApproval(rt, c, { ...options, signed: c })
  if (!read || rt.now() >= c.exp * 1000) return error('native_approval_unavailable', 404)
  return json({ v: 1, jti: c.jti, ...read.answer, ...read.offer ? { press: read.offer.press } : {} })
}

export async function relayNativeApproval(rt: Runtime, request: Request): Promise<Response> {
  const options = { owned: request.headers.get(OWNER_AUTHORITY) === 'v1', follows: request.headers.get(POLICY_CHANGE) === 'v1',
    describes: describes(request) }
  let response: Response
  try {
    response = request.headers.get(PRESS_HEADER) === 'v1' ? await ownerRead(rt, request, options)
      : await answerPull(rt, request, { type: 'rer-native-approval-read+jwt', name: 'native_approval',
        claims: ['business', 'manager', 'owner', 'approval', 'decision'],
        async answer(c) { return (await readNativeApproval(rt, c, options))?.answer ?? null } })
  } catch (cause) { response = error('native_approval_unavailable', cause instanceof ToolRefusal ? 404 : 503) }
  response.headers.set(PRESS_HEADER, 'v1')
  if (options.follows) response.headers.set(POLICY_CHANGE, 'v1')
  return response
}
