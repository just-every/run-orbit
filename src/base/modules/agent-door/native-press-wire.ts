import { boundedText } from './body.ts'
import { verifyJws } from './credentials.ts'
import { digest } from './execution.ts'
import { json } from './errors.ts'
import { pullBody } from './relay.ts'
import type { Runtime } from './types.ts'

export const PRESS_HEADER = 'Rer-Native-Approval-Press'
export const PRESS_PATH = '/api/rer/native-approval-press'
export const NATIVE_APPROVAL_READ_PATH = '/api/rer/native-approval-read'

export interface PrivatePull {
  v: 1; iss: string; aud: string; sub: string; business: string; manager: string; owner: string
  approval: string; decision: string; jti: string; iat: number; exp: number; press: true
}
export interface OwnerPress extends Omit<PrivatePull, 'press'> {
  native_owner: string; tool: string; rule: string; summary_sha256: string; effect: string
  version: string; standing: boolean; answer: 'yes' | 'no'; note?: string
}
export interface PressContent {
  action: string
  allows?: string
  notices?: string[]
  /** An earlier yes to this same request carried nothing out. The Business then preselects no answer. Left out otherwise. */
  returned?: true
  preview: { kind: 'article'; title: string; summary: string; markdown: string }
    | { kind: 'reply'; to: string[]; subject: string; text: string }
    | { kind: 'other'; title: string; lines: string[] }
}
export type PressStatus = 'executed' | 'rejected' | 'executing' | 'uncertain' | 'failed' | 'changed' | 'withdrawn' | 'expired' | 'blocked' | 'already_executed' | 'already_rejected'

const words = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const hash = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const common = ['v', 'iss', 'aud', 'sub', 'business', 'manager', 'owner', 'approval', 'decision', 'jti', 'iat', 'exp']
const details = ['native_owner', 'tool', 'rule', 'summary_sha256', 'effect', 'version', 'standing', 'answer']

async function signedBody(request: Request) {
  try {
    const body = JSON.parse(await boundedText(request, 16_384))
    return body && Object.keys(body).join() === 'signed' && words(body.signed) ? body.signed as string : null
  } catch { return null }
}

/** Same wire as HappyToHelp. A signed owner read and an answer are separate purposes.
 * Neither an agent credential nor a header can upgrade an ordinary pull. */
export function verifyPress(rt: Runtime, request: Request, mode: 'read'): Promise<(PrivatePull & { kid: string }) | null>
export function verifyPress(rt: Runtime, request: Request, mode: 'press'): Promise<(OwnerPress & { kid: string }) | null>
export async function verifyPress(rt: Runtime, request: Request, mode: 'read' | 'press') {
  const { origin, trust } = rt.options, read = mode === 'read'
  if (!trust || request.method !== 'POST' || request.headers.has('authorization') || request.headers.has('cookie') ||
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
    !origin.startsWith('https://') || origin !== trust.appOrigin || request.url !== origin + (read ? NATIVE_APPROVAL_READ_PATH : PRESS_PATH) ||
    read && request.headers.get(PRESS_HEADER) !== 'v1') return null
  const token = await (read ? pullBody(request) : signedBody(request))
  const by: { kid?: string } = {}
  const c = token && await verifyJws(token, read ? 'rer-native-approval-read+jwt' : 'rer-native-approval-press+jwt', trust.publicKeys, by)
  if (!c || !by.kid) return null
  const note = Object.hasOwn(c, 'note')
  const keys = read ? [...common, 'press'] : [...common, ...details, ...note ? ['note'] : []]
  const now = rt.now() / 1000
  if (Object.keys(c).length !== keys.length || !keys.every(key => Object.hasOwn(c, key)) ||
    c.v !== 1 || c.iss !== trust.issuer || c.aud !== origin || c.sub !== trust.installationId ||
    ![c.iss, c.sub, c.business, c.manager, c.owner, c.approval, c.decision, c.jti].every(words) ||
    typeof c.iat !== 'number' || !Number.isSafeInteger(c.iat) || typeof c.exp !== 'number' || !Number.isSafeInteger(c.exp) ||
    !Number.isFinite(now) || c.iat > now || now >= c.exp || c.exp - c.iat > 60) return null
  if (read) return c.press === true ? { ...c as unknown as PrivatePull, kid: by.kid } : null
  if (![c.native_owner, c.tool, c.rule].every(words) || ![c.summary_sha256, c.effect, c.version].every(hash) ||
    typeof c.standing !== 'boolean' || c.answer !== 'yes' && c.answer !== 'no' ||
    note && (c.answer !== 'no' || typeof c.note !== 'string' || c.note.length > 1000)) return null
  return { ...c as unknown as OwnerPress, kid: by.kid }
}

type Subject = Pick<OwnerPress, 'business' | 'owner' | 'native_owner' | 'approval' | 'decision' | 'tool' | 'rule' | 'summary_sha256' | 'effect'> & { installation: string; actor: string }
export function sameRequest(c: OwnerPress, p: Subject) {
  return c.sub === p.installation && c.manager === p.actor && c.business === p.business && c.owner === p.owner && c.native_owner === p.native_owner &&
    c.approval === p.approval && c.decision === p.decision && c.tool === p.tool && c.rule === p.rule && c.summary_sha256 === p.summary_sha256 && c.effect === p.effect
}

export async function reviewedPress(content: PressContent, binding: unknown) {
  return { ...content, version: await digest({ content, binding }) }
}

/** Never echo the signed token, note, arguments or any private result. */
export function pressResult({ jti, approval, decision, answer }: OwnerPress, status: PressStatus, standing = false) {
  return json({ v: 1, jti, approval, decision, answer, status, standing })
}
