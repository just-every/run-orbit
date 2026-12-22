import { decide } from './policy/decide.ts'
import { error, json } from './errors.ts'
import { appendEvents } from './events.ts'
import { policyState } from './policy-store.ts'
import { standingApplies, takeBack, type StandingRow } from './standing.ts'
import type { ClassId } from './policy/catalogue.ts'
import type { Person, Runtime } from './types.ts'

type Row = StandingRow & { revoked_at: string | null }
const offersStanding = (rt: Runtime) => rt.tools.some(tool => tool.standing)
const kindTool = (rt: Runtime, surface: string) => rt.tools.find(item => item.standing && Object.hasOwn(item.standing.words, surface))
const columns = 'id,business,installation,owner,native_owner,surface,rule,classes,granted_at,granted_by_approval,revoked_at,revoked_by'

/** Whether the row would answer the next call of its kind under the policy adopted now. */
async function inForce(rt: Runtime, row: StandingRow, person: Person) {
  const state = await policyState(rt), { trust } = rt.options
  if (row.business !== state.business || row.installation !== trust?.installationId || state.paused || state.localPaused || !state.document) return false
  const member = await rt.options.people.businessMember?.(person)
  if (member?.role !== 'owner' || member.id !== row.owner) return false
  const classes = (JSON.parse(row.classes) as ClassId[]).map(cls => ({ class: cls, facts: { measure: 1 } }))
  const decision = decide({ document: state.document, revision: state.revision, call: { seed: rt.options.seed, specialist: null, agent: '', classes }, usageToday: () => 0 })
  // The row answers any of the owner's agents, so a rule scoped to one agent counts.
  return standingApplies(kindTool(rt, row.surface), row.surface, state.document, decision, { seed: rt.options.seed })
}

/** The native owner's own door: list, read and take back. Take-back is one statement on one row. */
export async function standingDoor(rt: Runtime, request: Request, person: Person, id?: string, action?: string): Promise<Response> {
  if (!offersStanding(rt)) return error('not_found', 404)
  if (!id) {
    if (request.method !== 'GET') return error('method_not_allowed', 405)
    const rows = (await rt.options.db.prepare(`SELECT ${columns} FROM agent_door_standing_approvals WHERE native_owner=? ORDER BY granted_at DESC LIMIT 50`)
      .bind(person.id).all<Row>()).results
    return json({ standing: await Promise.all(rows.map(row => view(rt, row, person))) })
  }
  const read = () => rt.options.db.prepare(`SELECT ${columns} FROM agent_door_standing_approvals WHERE id=?`).bind(id).first<Row>()
  const row = await read()
  if (!row || row.native_owner !== person.id) return error('not_found', 404)
  if (request.method === 'GET' && !action) return json({ standing: await view(rt, row, person) })
  if (request.method !== 'POST' || action !== 'take-back') return error('method_not_allowed', 405)
  if (row.revoked_at === null) {
    if (!await takeBack(rt, id, person)) return error('standing_conflict', 409)
    await appendEvents(rt, [{ type: 'approval.standing.revoked', uri: `${rt.options.origin}/agents/standing/${id}`,
      actor: { kind: 'person', person: { id: person.id, name: person.name } }, data: { standing_approval: id, surface: row.surface } }])
  }
  return json({ standing: await view(rt, (await read())!, person) })
}

async function view(rt: Runtime, row: Row, person: Person) {
  const tool = kindTool(rt, row.surface)
  return { id: row.id, surface: row.surface, tool: tool?.name ?? null, words: tool?.standing?.words[row.surface] ?? null,
    granted_at: row.granted_at, granted_by_approval: row.granted_by_approval, revoked_at: row.revoked_at,
    in_force: row.revoked_at === null && await inForce(rt, row, person) }
}
