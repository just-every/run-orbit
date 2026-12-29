import { auditInsert, newAudit } from './audit.ts'
import { lastingKind, type Work } from './activity.ts'
import { BodyTooLarge, REQUEST_BYTES, boundedText } from './body.ts'
import { error, json } from './errors.ts'
import { connectionSuffix, OWN_KEY_TOKEN, ownKeyConnection } from './own-key-connection.ts'
import { businessRole } from './people.ts'
import { narrowPrincipal } from './principal.ts'
import { policyState } from './policy-store.ts'
import { unproven } from './person-proof.ts'
import type { AgentDoorOptions, Person, Principal, Runtime } from './types.ts'

/** The scopes an owner's own agent gets: `look` for "Look only", and `work` on top of it for "Look and work". `ask`, on top of both, is
 * what an agent asks for: each such call waits for the owner's own yes, unless a rule the owner saved in the app lets what leaves the
 * company go (modules/business-access).
 * `words` is the tool's own sentence under each choice, as plain text. */
export interface OwnKeyOptions { look: string[]; work?: string[]; ask?: string[]; words?: { look?: string; work?: string; ask?: string } }

// Keep these with the door. The CLI also consumes types.ts on its own.
declare module './types.ts' {
  interface AgentDoorOptions {
    /** Lets the signed-in owner make keys for agents they run themselves, on /agents/keys. */
    ownKeys?: OwnKeyOptions
  }
  interface PeopleAdapter {
    /** A value that changes whenever this person's role or status changes, so that access given back is new access. */
    accessVersion?(id: string): Promise<string | null>
    /** Whether this session may make a key, which outlives it: it holds a fresh proof of the person, or no mail reaches them to give one with. */
    provenNow?(request: Request): Promise<boolean>
    /** Another way than mail in which this person can give that proof and come back to `returnTo`, or null: their owner key, or an app's own password. */
    provenWithoutMail?(request: Request, returnTo: string): Promise<{ href: string; label: string } | null>
  }
}

export const OWN_KEYS_PAGE = '/agents/keys'
export const OWN_KEYS_API = '/agents/api/keys'
export const KEY_DAYS = [7, 30, 90] as const
export const KEY_NAME_LENGTH = 60
const OWN_WORDS_LENGTH = 300, MAX_DAYS = 90, DAY = 86400000
const MADE = 'agent-door.agent-key.made', REPLACED = 'agent-door.agent-key.replaced'
/** The owner's own rows about a key. They are no action of the agent that has it. */
export const KEY_STOPPED = 'agent-door.agent-key.stopped'
// An agent keeps the id of its first key. Each subsequent grant has its own id and names the exact
// predecessor in request_jti. As before, job holds the choice and kid the maker's access version.
const REPLACES = 'own:replace:'
const OWN = "g.agent GLOB 'own:*'"
export type KeyAccess = 'look' | 'work' | 'ask'
export const accessWords: Record<KeyAccess, string> = { look: 'Look only', work: 'Look and work', ask: 'Look, work and ask' }
export type KeyState = 'active' | 'stopped' | 'expired' | 'access_ended' | 'not_offered'
interface KeyRow { id: string; request_jti: string; revoked_by: string | null; kid: string; agent: string; agent_name: string; job: KeyAccess; scopes: string; sponsor: string; issued_at: number; expires_at: number; revoked_at: number | null; agent_revoked: number }

const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
const digest = async (token: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
export const isOwnKeyAgent = (agent: string) => agent.startsWith('own:')

/** The scopes a choice opens now, or none when the seed no longer offers it. */
export function offeredScopes({ look, work = [], ask = [] }: OwnKeyOptions, access: KeyAccess): string[] {
  return access === 'look' ? look : access === 'work' ? work.length ? [...look, ...work] : [] : ask.length ? [...look, ...work, ...ask] : []
}

/** Construction-time checks: every scope opens something, and "Look only" opens nothing that writes. */
export function validateOwnKeys({ options, tools }: Runtime) {
  if (options.ownKeys === undefined) return
  const { look, work = [], ask = [], words = {} } = options.ownKeys ?? {}
  if (!Array.isArray(look) || !look.length || !Array.isArray(work) || !Array.isArray(ask) || new Set([...look, ...work, ...ask]).size !== look.length + work.length + ask.length) throw new TypeError('Invalid own key options')
  for (const said of [words.look, words.work, words.ask]) if (said !== undefined && (typeof said !== 'string' || !said.trim() || said.length > OWN_WORDS_LENGTH)) throw new TypeError(`Own key words take one sentence of at most ${OWN_WORDS_LENGTH} characters`)
  if (typeof options.people.accessVersion !== 'function') throw new TypeError('Own keys need people.accessVersion')
  const open = tools.filter(tool => tool.exposure !== 'invoke')
  const served = new Set([...open.map(tool => tool.scope), ...options.resources?.map(resource => resource.scope) ?? []])
  for (const scope of [...look, ...work, ...ask]) if (typeof scope !== 'string' || !scope || !served.has(scope)) throw new TypeError(`Own key scope opens nothing: ${scope}`)
  const writer = open.find(tool => !tool.readOnly && look.includes(tool.scope))
  if (writer) throw new TypeError(`Own key scope ${writer.scope} is not only for looking: ${writer.name}`)
}

/** The version of an active owner's access. Read it before the person: a change in between then ends the key, never extends it. */
async function ownerAccess({ people }: AgentDoorOptions, id: string): Promise<{ person: Person | null; version: string | null }> {
  const version = await people.accessVersion!(id), person = await people.person(id)
  return { person, version: person?.active && person.id === id && businessRole(people, person) === 'owner' ? version : null }
}

/** One rule for admission and for the owner's list. */
function keyState(options: AgentDoorOptions, row: KeyRow, version: string | null): KeyState {
  if (row.agent_revoked || row.revoked_at !== null) return 'stopped'
  if (row.expires_at <= (options.now ?? Date.now)()) return 'expired'
  if (version === null || version !== row.kid) return 'access_ended'
  return liveScopes(options, row).length ? 'active' : 'not_offered'
}
function liveScopes(options: AgentDoorOptions, row: KeyRow): string[] {
  const offered = offeredScopes(options.ownKeys!, row.job)
  return (JSON.parse(row.scopes) as string[]).filter(scope => offered.includes(scope))
}

/** Adds own keys to the seed's local credentials, so that a call with one takes the same path as any other local agent's. */
export function withOwnKeys(options: AgentDoorOptions): AgentDoorOptions {
  if (options.ownKeys === undefined) return options
  return { ...options, async localCredentials(request) {
    const token = request.headers.get('authorization')?.match(/^Bearer[ \t]+(rerk_\S*)$/i)?.[1]
    if (token === undefined) return await options.localCredentials?.(request) ?? null
    if (!OWN_KEY_TOKEN.test(token)) return null
    const row = await options.db.prepare(`SELECT g.*,COALESCE(a.revoked,0) AS agent_revoked FROM agent_door_installer_grants g
      LEFT JOIN agent_door_agents a ON a.id=g.agent WHERE g.token_hash=? AND ${OWN}`).bind(await digest(token)).first<KeyRow>()
    if (!row || keyState(options, row, (await ownerAccess(options, row.sponsor)).version) !== 'active') return null
    return { sponsor: { id: row.sponsor }, agent: { id: row.agent, name: row.agent_name }, scopes: liveScopes(options, row), clientId: `own-key:${row.id}` }
  } }
}

/** Capacity and last use belong to the agent. The last action belongs to the particular credential. */
export async function ownKeys(rt: Runtime) {
  const now = rt.now()
  const { results } = await rt.options.db.prepare(`SELECT g.*,COALESCE(a.revoked,0) AS agent_revoked,CASE WHEN a.requests>0 THEN a.window*60000 END AS used,
      l.row,p.state,json_extract(p.saved,'$.expires_at') AS expires,json_extract(p.approvals,'$[#-1].at') AS yes,json_extract(p.result,'$.code') AS code,json_extract(p.result,'$.did') AS did,NULL AS item,${lastingKind('l')}
    FROM agent_door_installer_grants g LEFT JOIN agent_door_agents a ON a.id=g.agent
      LEFT JOIN agent_door_audit l ON l.sequence=(SELECT sequence FROM agent_door_audit WHERE agent=g.agent
        AND json_extract(row,'$.client_id')='own-key:'||g.id AND json_extract(row,'$.tool') NOT IN (?,?) ORDER BY sequence DESC LIMIT 1)
      LEFT JOIN agent_door_approvals p ON p.id=json_extract(l.row,'$.approval.id')
    WHERE ${OWN} ORDER BY g.revoked_at IS NULL AND g.expires_at>? DESC,g.issued_at DESC,g.rowid DESC LIMIT 200`)
    .bind(MADE, REPLACED, now).all<KeyRow & Omit<Work, 'row'> & { used: number | null; row: string | null }>()
  const makers = new Map(await Promise.all([...new Set(results.map(row => row.sponsor))].map(async id => [id, await ownerAccess(rt.options, id)] as const)))
  const iso = (value: number | null) => value === null ? null : new Date(value).toISOString()
  return results.map(row => ({
    id: row.id, agent: row.agent, name: row.agent_name, access: row.job, scopes: JSON.parse(row.scopes) as string[],
    replaces: row.request_jti.startsWith(REPLACES) ? row.request_jti.slice(REPLACES.length) : null, replaced: row.revoked_by === 'superseded',
    state: keyState(rt.options, row, makers.get(row.sponsor)!.version), made_by: { id: row.sponsor, name: makers.get(row.sponsor)!.person?.name ?? null },
    made_at: iso(row.issued_at)!, ends_at: iso(row.expires_at)!, stopped_at: iso(row.revoked_at), last_used_at: iso(row.used),
    last: row.row === null ? null : { row: row.row, state: row.state, expires: row.expires, yes: row.yes, code: row.code, did: row.did, item: row.item, surface: row.surface } satisfies Work,
  }))
}

/** Whether a key can be made in this session now. An app whose people adapter has no `provenNow` asks for no fresh proof. */
export const confirmed = async (rt: Runtime, request: Request) => !rt.options.people.provenNow || await rt.options.people.provenNow(request) === true

interface KeyChoice { name: string; access: KeyAccess; scopes: string[]; prior?: { id: string; agent: string } }
const unavailable = () => error('key_unavailable', 409)

/** The caller can name a key, never an agent or a rule. Resolve the grant under its original maker's current authority. */
async function replacement(rt: Runtime, person: Person, version: string, id: string): Promise<KeyChoice | Response> {
  const row = await rt.options.db.prepare(`SELECT g.*,COALESCE(a.revoked,0) AS agent_revoked FROM agent_door_installer_grants g
    LEFT JOIN agent_door_agents a ON a.id=g.agent WHERE g.id=? AND g.sponsor=? AND ${OWN}`).bind(id, person.id).first<KeyRow>()
  if (!row || keyState(rt.options, row, version) !== 'active' || (await policyState(rt)).revoked.agents.includes(row.agent)) return unavailable()
  const { scopes } = await narrowPrincipal(rt, { person, source: 'local', agent: { id: row.agent, name: row.agent_name },
    clientId: `own-key:${id}`, scopes: liveScopes(rt.options, row) })
  return scopes.length ? { name: row.agent_name, access: row.job, scopes, prior: { id, agent: row.agent } } : unavailable()
}

async function makeOwnKey(rt: Runtime, request: Request, maker: Person): Promise<Response> {
  let body: { name?: unknown; access?: unknown; days?: unknown; replace?: unknown }
  try { body = JSON.parse(await boundedText(request, REQUEST_BYTES)) }
  catch (cause) { return cause instanceof BodyTooLarge ? cause.response : error('invalid_arguments') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return error('invalid_arguments')
  const fields = 'replace' in body ? ['replace', 'days'] : ['name', 'access', 'days']
  if (Object.keys(body).some(key => !fields.includes(key))) return error('invalid_arguments')
  const { days } = body
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > MAX_DAYS) return error('invalid_arguments', 400, { field: 'days' })
  const { person, version } = await ownerAccess(rt.options, maker.id)
  if (!person || version === null) return error('forbidden', 403)
  if ('replace' in body) {
    if (typeof body.replace !== 'string' || !body.replace) return error('invalid_arguments', 400, { field: 'replace' })
    const choice = await replacement(rt, person, version, body.replace)
    return choice instanceof Response ? choice : issue(rt, person, version, days, choice)
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '', { access } = body
  if (!name || name.length > KEY_NAME_LENGTH || /\p{C}/u.test(name)) return error('invalid_arguments', 400, { field: 'name' })
  if (access !== 'look' && access !== 'work' && access !== 'ask' || !offeredScopes(rt.options.ownKeys!, access).length) return error('invalid_arguments', 400, { field: 'access' })
  return issue(rt, person, version, days, { name, access, scopes: offeredScopes(rt.options.ownKeys!, access) })
}

async function issue(rt: Runtime, person: Person, version: string, days: number, { name, access, scopes, prior }: KeyChoice) {
  const { db } = rt.options, id = crypto.randomUUID(), agent = prior?.agent ?? `own:${id}`
  const token = `rerk_${hex(crypto.getRandomValues(new Uint8Array(32)))}`, hash = await digest(token)
  const principal: Principal = { person, source: 'local', agent: { id: agent, name }, scopes, clientId: `own-key:${id}` }
  const row = newAudit(rt, principal, prior ? REPLACED : MADE, 'mcp', null)
  row.resource = { kind: 'agent-key', id }
  row.classes = [{ class: 'access', facts: { measure: 1, direction: 'widens' } }]
  row.decision = 'owner'; row.outcome = 'done'
  // A simultaneous Stop, second replacement or stale page must never mint another key. Condition the whole
  // batch on this exact predecessor still being live. Only the winning insert can retire it or leave history.
  const inserted = { sql: 'EXISTS(SELECT 1 FROM agent_door_installer_grants WHERE id=? AND token_hash=?)', bindings: [id, hash] }
  const record = await auditInsert(rt, row, undefined, inserted)
  const madeAt = Math.floor(rt.now()), endsAt = madeAt + days * DAY
  // Keep suggestions distinct from earlier keys in this installation. Client names are outside the door.
  const source = prior ? ` AND EXISTS(SELECT 1 FROM agent_door_installer_grants g WHERE g.id=? AND g.agent=? AND g.sponsor=? AND g.kid=?
    AND g.revoked_at IS NULL AND g.expires_at>? AND NOT EXISTS(SELECT 1 FROM agent_door_agents WHERE id=g.agent AND (revoked=1 OR sponsor<>g.sponsor)))` : ''
  const [made] = await db.batch([
    db.prepare(`INSERT INTO agent_door_installer_grants(id,token_hash,request_jti,kid,agent,agent_name,job,scopes,sponsor,issued_at,expires_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM agent_door_installer_grants g WHERE g.id GLOB ? AND ${OWN})${source}`)
      .bind(id, hash, prior ? REPLACES + prior.id : agent, version, agent, name, access, JSON.stringify(scopes), person.id, madeAt, endsAt, connectionSuffix(id) + '*',
        ...prior ? [prior.id, agent, person.id, version, madeAt] : []),
    ...prior ? [db.prepare(`UPDATE agent_door_installer_grants SET revoked_at=?,revoked_by='superseded',revoked_person=? WHERE id=? AND ${inserted.sql}`)
      .bind(madeAt, person.id, prior.id, ...inserted.bindings)] : [],
    record,
  ])
  if (!made!.meta.changes) return unavailable()
  return json({ key: { id, agent, name, access, scopes, ends_at: new Date(endsAt).toISOString(), token }, connect: ownKeyConnection(rt.options, { id, token }) }, 201)
}

/** POST {name, access, days} starts a new agent. POST {replace: keyId, days} renews the same agent.
 * `POST /agents/api/agents/<agent>/revoke` stops the agent, including its current key. */
export async function ownKeyDoor(rt: Runtime, request: Request, person: Person): Promise<Response> {
  if (rt.options.ownKeys === undefined) return error('not_found', 404)
  if (businessRole(rt.options.people, person) !== 'owner') return error('forbidden', 403)
  // Letting an agent in is a decision, as it is to let paused ones go on. Stopping one only takes away.
  if (request.method === 'POST') return await unproven(rt, request)
    ?? (await confirmed(rt, request) ? makeOwnKey(rt, request, person) : error('step_up_required', 403))
  if (request.method !== 'GET') return error('method_not_allowed', 405)
  const keys = await ownKeys(rt)
  return json({ keys: keys.map(({ last, ...key }) => ({ ...key, last_action: last && lastAction(last) })) })
}
function lastAction(last: Work) {
  const { tool, at, outcome, code, approval } = JSON.parse(last.row) as import('./audit.ts').AuditRow
  return { tool, at, outcome, code, approval: approval && { id: approval.id, state: last.state } }
}
