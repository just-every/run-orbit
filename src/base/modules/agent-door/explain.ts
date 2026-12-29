import { answerFor, type DoorCode } from './answers.ts'
import type { SavedApproval } from './approvals.ts'
import { ownerReads, type OwnerReads } from './business-today.ts'
import { againFrom, tooLateSince } from './errors.ts'
import { accessWords, isOwnKeyAgent, offeredScopes, type KeyAccess } from './own-keys.ts'
import { actionName, approverNames } from './page-words.ts'
import type { CallResult, Runtime } from './types.ts'
import { marks, unclearNext } from './unclear.ts'
import { withdrawName } from './withdraw.ts'

/** The words every refused or held answer carries: `{code, message, next}`. */
export type Said = { code: string; message?: string; next?: string; owner_reads?: OwnerReads }

/** A door refusal raised outside a tool run (transport, read guard): its words and fields. */
export function said(rt: Runtime, code: DoorCode, fields: Record<string, unknown> = {}): Said & Record<string, unknown> {
  return { code, ...answerFor(code, { ...fields, origin: rt.options.origin }, rt.options.answers), ...fields }
}

/** A refused credential. Only the owner replaces a key they made here, and an authorization server knows nothing of it. */
export function refusedCredential(rt: Runtime, request: Request): Said {
  const own_key = rt.options.ownKeys !== undefined && /^Bearer[ \t]+rerk_/i.test(request.headers.get('authorization') ?? '')
  return { code: 'unauthenticated', ...answerFor('unauthenticated', { origin: rt.options.origin, own_key }, rt.options.answers) }
}

/** For an agent with an owner's own key: that it has one, and the choice for a new key that opens the scope this call lacks, if one does. */
function ownKey({ options: { ownKeys } }: Runtime, agent: string, scope: unknown) {
  if (!ownKeys || !isOwnKeyAgent(agent)) return {}
  const opens = (access: KeyAccess) => typeof scope === 'string' ? scope.split(' ').every(item => offeredScopes(ownKeys, access).includes(item)) : access === 'work' && !!ownKeys.work?.length
  return { own_key: true, wider: opens('look') ? accessWords.look : opens('work') ? accessWords.work : undefined }
}

/** What a refused or held call result tells this agent, from the seed's table, then the door's. */
export async function explain(rt: Runtime, result: CallResult, agent: string): Promise<Said | null> {
  if (result.outcome === 'done') return null
  if (result.outcome === 'pending') {
    const row = await rt.options.db.prepare('SELECT saved FROM agent_door_approvals WHERE id=?').bind(result.approval!.id).first<{ saved: string }>()
    const saved = JSON.parse(row!.saved) as SavedApproval
    const answer = answerFor('approval_required', { url: result.approval!.url, expires_at: result.approval!.expires_at, requestState: result.requestState,
      approvers: await approverNames(rt, saved.approvers), action: actionName(rt, saved.tool), withdraw: withdrawName(rt),
      ...(result.business_request ? { business_tool: result.business_request.tool } : {}),
      ...(saved.returned ? { returned: saved.returned } : {}),
      ...(saved.standing && !rt.tools.find(tool => tool.name === saved.tool)?.standing?.once ? { first: true } : {}) }, rt.options.answers)!
    return { code: 'approval_required', ...answer, owner_reads: ownerReads(rt, saved) }
  }
  const code = result.code!
  const answer = answerFor(code, { ...result.fields, origin: rt.options.origin, decision_id: result.decision?.id, ...(result.approval ? { approved: true } : {}), ...ownKey(rt, agent, result.fields?.scope) }, rt.options.answers)
  // A tool's own word that something may have left, under any code, ends in the one safe step, unless the tool names another.
  const uncertain = result.fields?.uncertain === true && !marks(code) && !Object.hasOwn(rt.options.answers ?? {}, code)
  const late = result.approval && tooLateSince(result.fields) ? 'The yes came after the time this was for, and nothing was done. This request is closed. If it is still wanted, call again with a time that is still to come and a new idempotency_key: a person is asked again.' : undefined
  const message = result.message ?? answer?.message, next = typeof result.fields?.next === 'string' ? result.fields.next : late ?? (uncertain ? unclearNext : answer?.next ?? refusedNext(result))
  return { code, ...(message === undefined ? {} : { message }), ...(next === undefined ? {} : { next }) }
}
/** What comes next after a tool's own refusal that does not say it. */
function refusedNext(result: CallResult): string | undefined {
  if (result.approval) return 'This request is closed. If the reason no longer holds and the work is still wanted, call again with a new idempotency_key: a person is asked again.'
  const again = againFrom(result.fields)
  const waits = result.fields?.approval as CallResult['approval']
  if (again !== undefined && waits) return `Your request still waits for a person at ${waits.url}. This ends by itself: a yes can work ${again ? `from ${again}` : 'later'}. Tell the person you work for why, keep the idempotency_key and do not start another action.`
  if (again !== undefined) return `This ends by itself. Make the same call again ${again ? `from ${again}` : 'later'}, with the same arguments and idempotency_key.`
}
